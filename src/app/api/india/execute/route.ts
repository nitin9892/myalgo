import { NextRequest, NextResponse } from 'next/server';
import { isBrokerAllowedForUser, requireAuthorizedUser } from '@/lib/auth/requestAuth';
import { getBrokerAdapter } from '@/lib/brokers';
import { loadUserBrokerCredsAsync } from '@/lib/brokers/store';
import { getRiskConfiguration } from '@/lib/risk/engine';
import { getAdminSupabase } from '@/lib/supabase';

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
      paperTrade = true,
      vetoedByRiskGuardian = false,
      auditId = '',
    } = body;

    if (vetoedByRiskGuardian) {
      return NextResponse.json(
        { success: false, error: 'Execution blocked: Risk Guardian deterministic veto is active.' },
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

    const side: 'BUY' | 'SELL' =
      action === 'SELL' || action === 'BEAR_CALL_SPREAD' ? 'SELL' : 'BUY';
    const qty = Math.max(1, Math.round(Number(quantity || 1)));
    const isPaper = Boolean(paperTrade) || process.env.LIVE_TRADING_ENABLED !== 'true';

    const userCreds = await loadUserBrokerCredsAsync(auth.userId);
    const chosenBroker = brokerType === 'UPSTOX' ? 'UPSTOX' : 'OPENALGO';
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
      notes: `[UID:${auth.userId}] [AUDIT:${auditId}] [COUNCIL_EXEC:${isPaper ? 'PAPER' : 'LIVE'}] ${orderResult.message || ''}`,
    });

    await supabase.from('system_logs').insert({
      level: 'INFO',
      source: 'INDIA_EXECUTION',
      message: `[UID:${auth.userId}] ${isPaper ? 'PAPER' : 'LIVE'} ${side} ${qty} ${symbol} via ${chosenBroker} @ ₹${orderResult.price}`,
      metadata: { orderId: orderResult.orderId, auditId, strategyName },
    });

    return NextResponse.json({
      success: true,
      isPaper,
      broker: chosenBroker,
      order: orderResult,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Execution failed' },
      { status: 500 }
    );
  }
}
