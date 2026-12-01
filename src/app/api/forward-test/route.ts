import { NextResponse } from 'next/server';
import {
  loadForwardTestStateAsync,
  saveForwardTestState,
  resetVirtualWallet,
} from '@/lib/forward_test/store';
import {
  runForwardTestCycle,
  runMultiDayRealtimeReplay,
  squareOffForwardPosition,
} from '@/lib/forward_test/engine';
import {
  requireAuthorizedUser,
  isStrategyAllowedForUser,
  isTimeframeAllowedForUser,
} from '@/lib/auth/requestAuth';

export const dynamic = 'force-dynamic';

function computeStats(state: any) {
  const closed = state.closedTrades || [];
  const wins = closed.filter((t: any) => t.result === 'WIN').length;
  const losses = closed.filter((t: any) => t.result === 'LOSS').length;
  const total = closed.length;
  const winRate = total > 0 ? Number(((wins / total) * 100).toFixed(1)) : 0;
  const netRealized = closed.reduce((acc: number, t: any) => acc + (t.realizedPnl || 0), 0);
  const netUnrealized = (state.positions || []).reduce((acc: number, p: any) => acc + (p.unrealizedPnl || 0), 0);

  return {
    totalTrades: total,
    winningTrades: wins,
    losingTrades: losses,
    winRatePct: winRate,
    netRealizedPnl: Number(netRealized.toFixed(2)),
    netUnrealizedPnl: Number(netUnrealized.toFixed(2)),
    totalPnl: Number((netRealized + netUnrealized).toFixed(2)),
    returnPct: state.wallet.startingBalance > 0
      ? Number((((netRealized + netUnrealized) / state.wallet.startingBalance) * 100).toFixed(2))
      : 0,
  };
}

export async function GET(request: Request) {
  try {
    const auth = await requireAuthorizedUser(request);
    if (!auth.authorized) {
      return NextResponse.json({ success: false, error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const state = await loadForwardTestStateAsync(auth.userId);
    const stats = computeStats(state);
    return NextResponse.json({ success: true, userId: auth.userId, state, stats });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const auth = await requireAuthorizedUser(request, body);
    if (!auth.authorized) {
      return NextResponse.json({ success: false, error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const action = body.action || 'SYNC_CYCLE';
    const userId = auth.userId;
    let state = await loadForwardTestStateAsync(userId);

    switch (action) {
      case 'SYNC_CYCLE': {
        state = await runForwardTestCycle(userId);
        break;
      }

      case 'RUN_REPLAY':
      case 'RUN_1DAY_REPLAY': {
        const strategy = body.strategy || state.config.strategy || 'Strategy B';
        if (!isStrategyAllowedForUser(auth, strategy)) {
          return NextResponse.json({ success: false, error: `Forbidden: ${strategy} is not enabled for your access code.` }, { status: 403 });
        }
        const timeframe = body.timeframe || state.config.timeframe || '5m';
        if (!isTimeframeAllowedForUser(auth, timeframe)) {
          return NextResponse.json({ success: false, error: `Forbidden: Timeframe ${timeframe} is not enabled for your access code.` }, { status: 403 });
        }

        const symbols = body.symbols && Array.isArray(body.symbols) && body.symbols.length > 0
          ? body.symbols
          : state.config.symbols;
        const capital = Math.max(100, Number(body.startingCapital || state.wallet.startingBalance || 10000));
        const riskPct = Math.min(10, Math.max(0.25, Number(body.perTradeRiskPct || state.config.perTradeRiskPct || 2)));
        const overallRiskPct = Math.min(50, Math.max(1, Number(body.overallRiskPct || state.config.overallRiskPct || 10)));
        const days = Math.min(30, Math.max(1, Number(body.days || (action === 'RUN_1DAY_REPLAY' ? 1 : 7))));
        const maxTradesPerDay = body.maxTradesPerDay ? Number(body.maxTradesPerDay) : (state.config.maxTradesPerDay || 5);
        const leverageOverride = body.autoLeverage === false && body.leverage ? Number(body.leverage) : undefined;

        state.config.timeframe = timeframe;
        state.config.maxTradesPerDay = maxTradesPerDay;

        state = await runMultiDayRealtimeReplay(
          strategy,
          symbols,
          capital,
          riskPct,
          userId,
          overallRiskPct,
          days,
          timeframe,
          leverageOverride,
          maxTradesPerDay
        );
        break;
      }

      case 'START': {
        state.config.isRunning = true;
        state.config.riskPausedReason = null;
        saveForwardTestState(state, userId);
        state = await runForwardTestCycle(userId);
        break;
      }

      case 'PAUSE': {
        state.config.isRunning = false;
        saveForwardTestState(state, userId);
        break;
      }

      case 'UPDATE_CONFIG': {
        if (body.strategy) {
          if (!isStrategyAllowedForUser(auth, body.strategy)) {
            return NextResponse.json({ success: false, error: `Forbidden: ${body.strategy} is not allowed.` }, { status: 403 });
          }
          state.config.strategy = body.strategy;
        }
        if (body.symbols && Array.isArray(body.symbols) && body.symbols.length > 0) {
          state.config.symbols = body.symbols;
        }
        if (body.timeframe) {
          if (!isTimeframeAllowedForUser(auth, body.timeframe)) {
            return NextResponse.json({ success: false, error: `Forbidden: ${body.timeframe} is not allowed.` }, { status: 403 });
          }
          state.config.timeframe = body.timeframe;
        }
        if (body.perTradeRiskPct) state.config.perTradeRiskPct = Number(body.perTradeRiskPct);
        if (body.overallRiskPct) state.config.overallRiskPct = Number(body.overallRiskPct);
        if (body.maxTradesPerDay) state.config.maxTradesPerDay = Number(body.maxTradesPerDay);

        if (body.autoLeverage === false && body.leverage) {
          state.config.leverage = Math.min(50, Math.max(1, Number(body.leverage)));
          state.config.autoLeverage = false;
        } else if (body.autoLeverage === true || !body.leverage) {
          state.config.autoLeverage = true;
        } else {
          state.config.leverage = Math.min(50, Math.max(1, Number(body.leverage)));
          state.config.autoLeverage = false;
        }

        state.config.riskPausedReason = null;
        saveForwardTestState(state, userId);
        break;
      }

      case 'RESET_WALLET': {
        const newBalance = Math.max(100, Number(body.startingBalance || 10000));
        state = resetVirtualWallet(userId, newBalance);
        break;
      }

      case 'SQUARE_OFF': {
        if (body.positionId) {
          state = squareOffForwardPosition(body.positionId, userId);
        }
        break;
      }

      default: {
        return NextResponse.json({ success: false, error: `Unknown action: ${action}` }, { status: 400 });
      }
    }

    const stats = computeStats(state);
    return NextResponse.json({ success: true, userId, state, stats });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
