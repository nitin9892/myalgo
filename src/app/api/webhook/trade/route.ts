import { NextResponse } from 'next/server';
import { getAdminSupabase } from '@/lib/supabase';
import { getBrokerAdapter } from '@/lib/brokers';
import { BrokerType, OrderRequest } from '@/lib/brokers/types';
import { requireAuthorizedUser, isBrokerAllowedForUser } from '@/lib/auth/requestAuth';
import { getRiskConfiguration } from '@/lib/risk/engine';
import { loadUserBrokerCredsAsync } from '@/lib/brokers/store';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { broker = 'DHAN', symbol, side, quantity, price, stopLoss, takeProfit, paperTrade = false, secret } = body;

    const expectedSecret = process.env.MT_BRIDGE_SECRET || process.env.CRON_SECRET;
    const secretValid = Boolean(expectedSecret && secret === expectedSecret);

    const userAuth = !secretValid ? await requireAuthorizedUser(request, body) : null;
    if (!secretValid && !userAuth?.authorized) {
      return NextResponse.json({ success: false, error: 'Unauthorized webhook secret or access code' }, { status: 401 });
    }

    if (userAuth?.authorized && !isBrokerAllowedForUser(userAuth, broker)) {
      return NextResponse.json({ success: false, error: `Forbidden: Broker ${broker} not allowed` }, { status: 403 });
    }

    const userId = userAuth?.userId || 'ADMIN';
    const riskConfig = await getRiskConfiguration(userId);
    if (riskConfig.killSwitchActive) {
      return NextResponse.json({
        success: false,
        error: `ORDER REJECTED: Kill Switch active (${riskConfig.killSwitchReason || 'Emergency halt'})`,
      }, { status: 403 });
    }

    if (!symbol || !side || !quantity) {
      return NextResponse.json({ success: false, error: 'Missing required fields: symbol, side, quantity' }, { status: 400 });
    }

    const userCreds = userId !== 'ADMIN' ? await loadUserBrokerCredsAsync(userId) : {};
    const adapter = getBrokerAdapter(broker as BrokerType, userCreds[broker]);
    const orderRequest: OrderRequest = {
      symbol,
      side: side.toUpperCase() as 'BUY' | 'SELL',
      quantity: Number(quantity),
      orderType: price ? 'LIMIT' : 'MARKET',
      price: price ? Number(price) : undefined,
      stopLoss: stopLoss ? Number(stopLoss) : undefined,
      takeProfit: takeProfit ? Number(takeProfit) : undefined,
      paperTrade: Boolean(paperTrade),
    };

    const orderResult = await adapter.placeOrder(orderRequest);
    const supabase = getAdminSupabase();

    if (orderResult.success) {
      await supabase.from('trades').insert({
        broker_name: broker,
        symbol,
        side: orderRequest.side,
        quantity: orderResult.quantity || orderRequest.quantity,
        entry_price: orderResult.price || 0,
        stop_loss: stopLoss,
        take_profit: takeProfit,
        status: 'OPEN',
        paper_trade: Boolean(paperTrade),
        broker_order_id: orderResult.orderId,
        notes: `[UID:${userId}] Executed via Webhook`,
      });

      await supabase.from('system_logs').insert({
        level: 'TRADE_SIGNAL',
        source: 'WEBHOOK_ENDPOINT',
        message: `[${userId}] Webhook placed ${side} ${quantity} ${symbol} on ${broker}`,
        metadata: { userId, orderResult },
      });

      return NextResponse.json({ success: true, orderResult });
    }

    return NextResponse.json({ success: false, error: orderResult.message || 'Order rejected', orderResult }, { status: 400 });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
