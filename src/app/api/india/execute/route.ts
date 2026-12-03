import { NextRequest, NextResponse } from 'next/server';
import { isBrokerAllowedForUser, isPlanTierAtLeast, requireAuthorizedUser } from '@/lib/auth/requestAuth';
import { getBrokerAdapter } from '@/lib/brokers';
import { BrokerType } from '@/lib/brokers/types';
import { loadUserBrokerCredsAsync } from '@/lib/brokers/store';
import { getRiskConfiguration } from '@/lib/risk/engine';
import { getAdminSupabase } from '@/lib/supabase';

// In-memory idempotency guard against duplicate simultaneous order clicks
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

    if (!isBrokerAllowedForUser(auth, 'DHAN')) {
      return NextResponse.json(
        { success: false, error: 'Indian NSE broker access is not enabled on your license token.' },
        { status: 403 }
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
      executionMode = 'PAPER', // 'PAPER' | 'MANUAL_APPROVAL' | 'SEMI_AUTO'
      paperTrade = true,
      vetoedByRiskGuardian = false,
      auditId = '',
      idempotencyKey = '',
    } = body;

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
        { success: false, error: 'Broker Live/Semi-Auto Routing requires PREMIUM or INSTITUTIONAL subscription tier.' },
        { status: 403 }
      );
    }

    const isPaper = !wantLive || process.env.LIVE_TRADING_ENABLED !== 'true';
    const side: 'BUY' | 'SELL' =
      action === 'SELL' || action === 'BEAR_CALL_SPREAD' || action === 'EXIT_POSITION' ? 'SELL' : 'BUY';
    const qty = Math.max(1, Math.round(Number(quantity || 1)));

    const allowedBrokers: BrokerType[] = ['OPENALGO', 'UPSTOX', 'ZERODHA', 'ANGELONE', 'DHAN'];
    const chosenBroker: BrokerType = allowedBrokers.includes(brokerType) ? brokerType : 'OPENALGO';

    const userCreds = await loadUserBrokerCredsAsync(auth.userId);
    const adapter = getBrokerAdapter(chosenBroker, userCreds[chosenBroker]);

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
      notes: `[UID:${auth.userId}] [AUDIT:${auditId}] [MODE:${executionMode}] [${isPaper ? 'PAPER' : 'LIVE'}] ${orderResult.message || ''}`,
    });

    await supabase.from('system_logs').insert({
      level: 'INFO',
      source: 'INDIA_EXECUTION',
      message: `[UID:${auth.userId}] ${isPaper ? 'PAPER' : 'LIVE'} (${executionMode}) ${side} ${qty} ${symbol} via ${chosenBroker} @ ₹${orderResult.price}`,
      metadata: { orderId: orderResult.orderId, auditId, strategyName, idempotencyKey },
    });

    const payload = {
      success: true,
      isPaper,
      executionMode,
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
