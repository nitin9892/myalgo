import { NextResponse } from 'next/server';
import { getBrokerAdapter } from '@/lib/brokers';
import { BrokerType, OrderRequest } from '@/lib/brokers/types';
import { getAdminSupabase } from '@/lib/supabase';
import { getRiskConfiguration } from '@/lib/risk/engine';
import { requireAuthorizedUser, isBrokerAllowedForUser } from '@/lib/auth/requestAuth';
import { loadUserBrokerCredsAsync, resolveUnmaskedCredentials } from '@/lib/brokers/store';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const auth = await requireAuthorizedUser(request, body);
    if (!auth.authorized) {
      return NextResponse.json({ success: false, message: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const { broker, symbol, side, quantity, isPaper = false, leverage = 10, credentials } = body;

    if (!broker || !symbol || !side || !quantity) {
      return NextResponse.json({ success: false, message: 'Missing order parameters' }, { status: 400 });
    }

    if (!isBrokerAllowedForUser(auth, broker)) {
      return NextResponse.json({
        success: false,
        message: `Forbidden: Your access code does not permit placing orders on ${broker}.`,
      }, { status: 403 });
    }

    // Scoped Kill Switch Check
    const riskConfig = await getRiskConfiguration(auth.userId);
    if (riskConfig.killSwitchActive) {
      return NextResponse.json({
        success: false,
        message: `🚨 ORDER REJECTED: Kill Switch is ACTIVE (${riskConfig.killSwitchReason || 'Emergency circuit breaker tripped'}). Disarm Kill Switch in the sidebar before trading.`,
      }, { status: 403 });
    }

    const appliedLeverage = Math.min(100, Math.max(1, Number(leverage || 10)));
    const paperTrade = Boolean(isPaper);

    let cleanSymbol = String(symbol || 'BTCUSD').toUpperCase().trim();
    if (cleanSymbol === 'ETH' || cleanSymbol === 'ETHUSDT') cleanSymbol = 'ETHUSD';
    else if (cleanSymbol === 'SOL' || cleanSymbol === 'SOLUSDT' || cleanSymbol === 'SPL' || cleanSymbol === 'SPLUSD') cleanSymbol = 'SOLUSD';
    else if (cleanSymbol === 'XRP' || cleanSymbol === 'XRPUSDT') cleanSymbol = 'XRPUSD';
    else if (cleanSymbol === 'BTC' || cleanSymbol === 'BTCUSDT') cleanSymbol = 'BTCUSD';

    const savedCreds = await loadUserBrokerCredsAsync(auth.userId);
    const effectiveCreds = resolveUnmaskedCredentials(credentials, savedCreds[broker]);

    const adapter = getBrokerAdapter(broker as BrokerType, effectiveCreds);
    const orderRequest: OrderRequest = {
      symbol: cleanSymbol,
      side: side.toUpperCase() as 'BUY' | 'SELL',
      quantity: Number(quantity),
      orderType: 'MARKET',
      paperTrade,
      leverage: appliedLeverage,
    };

    const result = await adapter.placeOrder(orderRequest);
    const supabase = getAdminSupabase();

    if (result.success) {
      await supabase.from('trades').insert({
        broker_name: broker,
        symbol: orderRequest.symbol,
        side: orderRequest.side,
        quantity: result.quantity || orderRequest.quantity,
        entry_price: result.price || 0,
        status: 'OPEN',
        paper_trade: paperTrade,
        broker_order_id: result.orderId,
        notes: `[UID:${auth.userId}] ${paperTrade ? 'PAPER' : 'LIVE'} Execution | Direct Order (${appliedLeverage}x Leverage)`,
      });

      await supabase.from('system_logs').insert({
        level: 'TRADE_SIGNAL',
        source: `DIRECT_${broker}`,
        message: `[${auth.userId}] Direct Order (${paperTrade ? 'PAPER' : 'LIVE'}): ${side} ${orderRequest.quantity} ${orderRequest.symbol} (${appliedLeverage}x)`,
        metadata: { userId: auth.userId, result, leverage: appliedLeverage, paperTrade },
      });

      return NextResponse.json(result);
    }

    return NextResponse.json(result, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}
