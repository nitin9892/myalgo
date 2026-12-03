import { NextRequest, NextResponse } from 'next/server';
import { isBrokerAllowedForUser, isPlanTierAtLeast, requireAuthorizedUser } from '@/lib/auth/requestAuth';
import { getBrokerAdapter } from '@/lib/brokers';
import { BrokerType } from '@/lib/brokers/types';
import { loadUserBrokerCredsAsync, resolveUnmaskedCredentials } from '@/lib/brokers/store';
import { getRiskConfiguration } from '@/lib/risk/engine';
import { getAdminSupabase } from '@/lib/supabase';

const processedIdempotencyKeys = new Map<string, { timestamp: number; response: any }>();

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const auth = await requireAuthorizedUser(request, body);
    if (!auth.authorized) {
      return NextResponse.json(
        { success: false, error: auth.error || 'Unauthorized access code.' },
        { status: 401 }
      );
    }

    const {
      symbol,
      action,
      entryPrice,
      stopLoss,
      targetPrice,
      quantity,
      strategyName,
      brokerType = 'OPENALGO',
      executionMode = 'PAPER', // 'PAPER' | 'MANUAL_APPROVAL' | 'SEMI_AUTO' | 'AUTO_EXECUTION'
      workspaceMode = 'PERSONAL_PROP', // 'PERSONAL_PROP' | 'SAAS_TENANT'
      paperTrade = true,
      vetoedByRiskGuardian = false,
      auditId = '',
      idempotencyKey = '',
      credentials: requestCredentials,
    } = body;

    const allowedBrokers: BrokerType[] = ['OPENALGO', 'UPSTOX', 'ZERODHA', 'ANGELONE', 'DHAN'];
    const chosenBroker: BrokerType = allowedBrokers.includes(brokerType) ? brokerType : 'OPENALGO';

    if (!isBrokerAllowedForUser(auth, chosenBroker)) {
      return NextResponse.json(
        { success: false, error: `Indian NSE broker (${chosenBroker}) is not enabled on your license token.` },
        { status: 403 }
      );
    }

    if (idempotencyKey) {
      const scopedKey = `${auth.userId}:${idempotencyKey}`;
      const prev = processedIdempotencyKeys.get(scopedKey);
      if (prev && Date.now() - prev.timestamp < 120_000) {
        return NextResponse.json({ ...prev.response, deduplicated: true });
      }
    }

    if (vetoedByRiskGuardian || action === 'NO_TRADE' || action === 'WAIT') {
      return NextResponse.json(
        { success: false, error: 'Execution blocked: Risk Guardian veto active or CIO stance is WAIT/NO_TRADE.' },
        { status: 403 }
      );
    }

    const riskConfig = await getRiskConfiguration(auth.userId);
    if (riskConfig.killSwitchActive) {
      return NextResponse.json(
        { success: false, error: 'Kill Switch Active: All trading halted.' },
        { status: 403 }
      );
    }

    const wantLive = !Boolean(paperTrade) && executionMode !== 'PAPER';
    if (wantLive && !isPlanTierAtLeast(auth, 'PREMIUM')) {
      return NextResponse.json(
        { success: false, error: 'Automated Live Broker Routing requires PREMIUM or INSTITUTIONAL subscription tier.' },
        { status: 403 }
      );
    }

    const envLiveArmed = process.env.LIVE_TRADING_ENABLED === 'true';
    const isPaper = !wantLive || !envLiveArmed;
    const preFlightNotice =
      wantLive && !envLiveArmed
        ? 'LIVE_TRADING_ENABLED=false safety interlock active: routed safely in PAPER mode until compliance & broker activation.'
        : null;

    const side: 'BUY' | 'SELL' =
      action === 'SELL' || action === 'BEAR_CALL_SPREAD' || action === 'EXIT_POSITION' ? 'SELL' : 'BUY';
    const qty = Math.max(1, Math.round(Number(quantity || 1)));

    const userCreds = await loadUserBrokerCredsAsync(auth.userId);
    const effectiveCreds = resolveUnmaskedCredentials(requestCredentials, userCreds[chosenBroker]);
    const adapter = getBrokerAdapter(chosenBroker, effectiveCreds);

    const cleanWs = workspaceMode === 'SAAS_TENANT' ? 'SAAS_TENANT' : 'PERSONAL_PROP';
    const algoTag = `AQI_${auth.userId.slice(0, 8)}_${(auditId || Date.now().toString(36)).slice(0, 10)}`;

    const orderResult = await adapter.placeOrder({
      symbol: String(symbol || 'NIFTY'),
      side,
      quantity: qty,
      orderType: 'MARKET',
      price: Number(entryPrice || 0),
      stopLoss: Number(stopLoss || 0),
      takeProfit: Number(targetPrice || 0),
      paperTrade: isPaper,
    });

    if (!orderResult.success) {
      return NextResponse.json(
        { success: false, error: orderResult.message || 'Order rejected by adapter.' },
        { status: 400 }
      );
    }

    const supabase = getAdminSupabase();
    await supabase.from('trades').insert({
      symbol: String(symbol || 'NIFTY'),
      broker_name: chosenBroker,
      strategy_name: String(strategyName || '10-Agent Council'),
      side,
      quantity: qty,
      entry_price: orderResult.price || Number(entryPrice || 0),
      stop_loss: Number(stopLoss || 0),
      target_price: Number(targetPrice || 0),
      status: 'OPEN',
      is_paper: isPaper,
      notes: `[UID:${auth.userId}] [WORKSPACE:${cleanWs}] [ALGO:${algoTag}] [MODE:${executionMode}] [${isPaper ? 'PAPER' : 'LIVE'}] ${orderResult.message || ''}`,
    });

    await supabase.from('system_logs').insert({
      level: 'INFO',
      source: 'INDIA_EXECUTION',
      message: `[UID:${auth.userId}] [${cleanWs}] ${isPaper ? 'PAPER' : 'LIVE'} (${executionMode}) ${side} ${qty} ${symbol} via ${chosenBroker} [${algoTag}] @ ₹${orderResult.price}`,
      metadata: { orderId: orderResult.orderId, auditId, algoTag, workspaceMode: cleanWs, strategyName, idempotencyKey },
    });

    const payload = {
      success: true,
      message: orderResult.message || `${isPaper ? 'PAPER' : 'LIVE'} order placed via ${chosenBroker} [${algoTag}]`,
      isPaper,
      executionMode,
      workspaceMode: cleanWs,
      algoTag,
      preFlightNotice,
      broker: chosenBroker,
      order: orderResult,
    };
    if (idempotencyKey) {
      processedIdempotencyKeys.set(`${auth.userId}:${idempotencyKey}`, {
        timestamp: Date.now(),
        response: payload,
      });
    }

    return NextResponse.json(payload);
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Execution failed' },
      { status: 500 }
    );
  }
}
