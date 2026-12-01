import { NextResponse } from 'next/server';
import { getAdminSupabase } from '@/lib/supabase';
import { getBrokerAdapter } from '@/lib/brokers';
import { BrokerType, OrderRequest } from '@/lib/brokers/types';
import { getISTCycleStartTime } from '@/lib/risk/engine';
import { requireAuthorizedUser } from '@/lib/auth/requestAuth';
import { loadUserBrokerCredsAsync, resolveUnmaskedCredentials } from '@/lib/brokers/store';

export const dynamic = 'force-dynamic';

function belongsToUser(trade: any, userId: string, isAdmin: boolean): boolean {
  if (isAdmin) return true;
  const notes = String(trade?.notes || '');
  return notes.includes(`[UID:${userId}]`);
}

export async function GET(request: Request) {
  try {
    const auth = await requireAuthorizedUser(request);
    if (!auth.authorized) {
      return NextResponse.json({ success: false, message: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const supabase = getAdminSupabase();

    const { data: openTradesRaw, error: openErr } = await supabase
      .from('trades')
      .select('*')
      .eq('status', 'OPEN')
      .order('entry_time', { ascending: false })
      .limit(100);

    if (openErr) {
      console.error('Error fetching open trades:', openErr);
    }

    const { data: closedTradesRaw, error: closedErr } = await supabase
      .from('trades')
      .select('*')
      .eq('status', 'CLOSED')
      .order('entry_time', { ascending: false })
      .limit(100);

    if (closedErr) {
      console.error('Error fetching closed trades:', closedErr);
    }

    const openTrades = (openTradesRaw || []).filter((t) => belongsToUser(t, auth.userId, auth.isAdmin));
    const closedTrades = (closedTradesRaw || []).filter((t) => belongsToUser(t, auth.userId, auth.isAdmin)).slice(0, 20);

    const cycleStart = getISTCycleStartTime(1);
    const { data: todayTradesRaw } = await supabase
      .from('trades')
      .select('pnl, status, notes, exit_time, entry_time')
      .or(`entry_time.gte.${cycleStart.toISOString()},exit_time.gte.${cycleStart.toISOString()}`)
      .eq('status', 'CLOSED');

    const todayTrades = (todayTradesRaw || []).filter((t) => belongsToUser(t, auth.userId, auth.isAdmin));

    let todayPnl = 0;
    let winningTrades = 0;
    const totalClosed = todayTrades.length;

    todayTrades.forEach((t: any) => {
      const pnl = Number(t.pnl || 0);
      todayPnl += pnl;
      if (pnl > 0) winningTrades++;
    });

    const winRate = totalClosed > 0 ? Number(((winningTrades / totalClosed) * 100).toFixed(1)) : 0;

    return NextResponse.json({
      success: true,
      userId: auth.userId,
      openPositions: openTrades,
      recentTrades: closedTrades,
      stats: {
        todayPnl: Number(todayPnl.toFixed(2)),
        winRate,
        totalClosedToday: totalClosed,
        openCount: openTrades.length,
        cycleStartTime: cycleStart.toISOString(),
        cycleResetTime: '01:00 AM IST',
      },
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const auth = await requireAuthorizedUser(request, body);
    if (!auth.authorized) {
      return NextResponse.json({ success: false, message: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const { action, tradeId, broker, symbol, side, quantity, exitPrice, credentials } = body;

    if (action === 'SQUARE_OFF') {
      const supabase = getAdminSupabase();

      let existingTrade: any = null;
      if (tradeId) {
        const { data } = await supabase.from('trades').select('*').eq('id', tradeId).maybeSingle();
        existingTrade = data;
        if (existingTrade && !belongsToUser(existingTrade, auth.userId, auth.isAdmin)) {
          return NextResponse.json({ success: false, message: 'Forbidden: Trade does not belong to your account.' }, { status: 403 });
        }
      }

      const targetBroker = existingTrade?.broker_name || broker;
      const targetSymbol = existingTrade?.symbol || symbol || 'UNKNOWN';
      const targetSide = existingTrade?.side || side || 'BUY';
      const targetQty = Number(existingTrade?.quantity || quantity || 1);
      const isPaper = Boolean(existingTrade?.paper_trade);
      const reverseSide = targetSide.toUpperCase() === 'BUY' ? 'SELL' : 'BUY';

      const savedCreds = await loadUserBrokerCredsAsync(auth.userId);
      const effectiveCreds = resolveUnmaskedCredentials(credentials, targetBroker ? savedCreds[targetBroker] : undefined);

      let brokerOrderResult: any = { success: true, status: 'FILLED', price: exitPrice || 0, message: 'Square-off executed' };
      if (targetBroker && !isPaper) {
        try {
          const adapter = getBrokerAdapter(targetBroker as BrokerType, effectiveCreds);
          const orderReq: OrderRequest = {
            symbol: targetSymbol,
            side: reverseSide as 'BUY' | 'SELL',
            quantity: targetQty,
            orderType: 'MARKET',
            paperTrade: false,
          };
          brokerOrderResult = await adapter.placeOrder(orderReq);
          if (!brokerOrderResult.success) {
            return NextResponse.json({
              success: false,
              message: brokerOrderResult.message || 'Broker rejected square-off order',
              result: brokerOrderResult,
            }, { status: 502 });
          }
        } catch (brokerErr: any) {
          return NextResponse.json({
            success: false,
            message: `Broker square-off failed: ${brokerErr.message}`,
          }, { status: 502 });
        }
      }

      const entryPx = Number(existingTrade?.entry_price || 0);
      const finalExitPrice = Number(exitPrice || brokerOrderResult.price || entryPx || 0);
      const isBuy = targetSide.toUpperCase() === 'BUY';
      const pnl = entryPx > 0 && finalExitPrice > 0
        ? (isBuy ? (finalExitPrice - entryPx) * targetQty : (entryPx - finalExitPrice) * targetQty)
        : 0;
      const pnlPct = entryPx > 0 && targetQty > 0 ? (pnl / (entryPx * targetQty)) * 100 : 0;

      if (tradeId) {
        await supabase
          .from('trades')
          .update({
            status: 'CLOSED',
            exit_price: finalExitPrice,
            exit_time: new Date().toISOString(),
            pnl: Number(pnl.toFixed(2)),
            pnl_percentage: Number(pnlPct.toFixed(2)),
            notes: `${existingTrade?.notes || `[UID:${auth.userId}]`} | Manual Square-Off (${brokerOrderResult.status || 'CLOSED'})`,
          })
          .eq('id', tradeId);
      }

      await supabase.from('system_logs').insert({
        level: 'TRADE_SIGNAL',
        source: `MANUAL_SQUARE_OFF_${targetBroker || 'UNKNOWN'}`,
        message: `[${auth.userId}] Square-Off: Closed ${targetSide} ${targetQty} ${targetSymbol} @ ${finalExitPrice} | P&L: ${pnl >= 0 ? '+' : ''}${pnl.toFixed(2)}`,
        metadata: { userId: auth.userId, tradeId, pnl, brokerOrderResult },
      });

      return NextResponse.json({
        success: true,
        message: `Position for ${targetSymbol} successfully squared off!`,
        pnl: Number(pnl.toFixed(2)),
        result: brokerOrderResult,
      });
    }

    return NextResponse.json({ success: false, message: 'Invalid action' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}
