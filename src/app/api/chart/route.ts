import { NextRequest, NextResponse } from 'next/server';
import { fetchRealHistoricalCandles } from '@/lib/backtest/engine';
import {
  detectFairValueGaps,
  detectOrderBlocks,
  detectLiquiditySweeps,
  detectSwingPoints,
  evaluatePhantomICTStrategy,
} from '@/lib/strategy/phantom_ict';
import { evaluateNyFvgTrendStrategy, isInsideNyKillzone } from '@/lib/strategy/ny_fvg_trend';
import { evaluatePrevDayBreakout } from '@/lib/strategy/prev_day_breakout';
import { calculateEMA } from '@/lib/strategy/indicators';
import { loadForwardTestStateAsync } from '@/lib/forward_test/store';
import { getAdminSupabase } from '@/lib/supabase';
import { isTimeframeAllowedForUser, requireAuthorizedUser } from '@/lib/auth/requestAuth';

const SUPPORTED_TIMEFRAMES = ['1m', '3m', '5m', '10m', '15m', '1h'] as const;
type ChartTimeframe = (typeof SUPPORTED_TIMEFRAMES)[number];

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuthorizedUser(request);
    if (!auth.authorized) {
      return NextResponse.json(
        { success: false, error: auth.error || 'Unauthorized access. Please verify your license token.' },
        { status: 401 }
      );
    }

    const searchParams = request.nextUrl.searchParams;
    const rawSymbol = (searchParams.get('symbol') || 'BTCUSD').trim();
    const symbol = rawSymbol.toUpperCase().replace('/', '');
    const reqTf = (searchParams.get('timeframe') || '5m').trim();
    const timeframe: ChartTimeframe = (SUPPORTED_TIMEFRAMES as readonly string[]).includes(reqTf)
      ? (reqTf as ChartTimeframe)
      : '5m';
    const strategy = (searchParams.get('strategy') || 'Strategy B').trim();

    if (!isTimeframeAllowedForUser(auth, timeframe)) {
      return NextResponse.json(
        { success: false, error: `Timeframe ${timeframe} is not permitted on your access license.` },
        { status: 403 }
      );
    }

    // Fetch enough real historical candles so Strategy C (EMA200/EMA50/ADX14) and PDH/PDL work accurately
    const daysMap: Record<ChartTimeframe, number> = {
      '1m': 1,
      '3m': 2,
      '5m': 5,
      '10m': 5,
      '15m': 10,
      '1h': 20,
    };
    const days = daysMap[timeframe];

    const { candles, source } = await fetchRealHistoricalCandles(symbol, timeframe, days);
    if (!candles || candles.length === 0) {
      return NextResponse.json(
        { success: false, error: `No real market candles returned for ${symbol} (${timeframe})` },
        { status: 404 }
      );
    }

    // Use last 120 candles for crisp interactive canvas rendering
    const chartCandles = candles.slice(-120);
    const latestCandle = chartCandles[chartCandles.length - 1];
    const currentPrice = latestCandle.close;

    // 1. Automated Smart Money & Technical Markings
    const swingPoints = detectSwingPoints(chartCandles, 3);
    const fvgs = detectFairValueGaps(chartCandles, 0.05);
    const orderBlocks = detectOrderBlocks(chartCandles, fvgs);
    const sweeps = detectLiquiditySweeps(chartCandles, swingPoints);

    // 2. EMA 20 & EMA 50 computed over full history, aligned to chartCandles
    const closes = candles.map((c) => c.close);
    const fullEma20 = calculateEMA(closes, 20);
    const fullEma50 = calculateEMA(closes, 50);
    const ema20 = fullEma20
      .slice(-chartCandles.length)
      .map((v) => (Number.isFinite(v) ? v : null));
    const ema50 = fullEma50
      .slice(-chartCandles.length)
      .map((v) => (Number.isFinite(v) ? v : null));

    const killzoneActive = isInsideNyKillzone(latestCandle.timestamp);

    // 3. Key Institutional Levels (Previous Day / Prior Session Window)
    const prevCandles = candles.slice(0, Math.max(1, candles.length - 24));
    const pdh = Math.max(...prevCandles.map((c) => c.high));
    const pdl = Math.min(...prevCandles.map((c) => c.low));
    const pdc = prevCandles[prevCandles.length - 1]?.close || currentPrice;

    // 4. Live Strategy Signal & Telemetry Evaluation
    let targetRR = '1:3.5 RR';
    let aiContext = '';

    if (strategy.includes('Strategy C')) {
      targetRR = '1:3 RR';
      const stratC = evaluateNyFvgTrendStrategy(candles.slice(-300), null, currentPrice, {});
      aiContext = stratC.signal
        ? `⚡ ${stratC.signal} Signal (${stratC.setupName || 'NY FVG Trend'}) • Target ${targetRR} with 35% Trailing SL`
        : `${killzoneActive ? '🟢 NY Killzone ACTIVE (08:30–11:00 EST)' : '⏸ Outside NY Killzone'} • ${stratC.blockReason || 'Scanning 20/50/200 EMA + ADX(14) + 1.2x ATR FVG'}`;
    } else if (strategy.includes('Strategy A')) {
      targetRR = '1:3 RR';
      const stratA = evaluatePrevDayBreakout(
        chartCandles,
        { prevHigh: pdh, prevLow: pdl, prevClose: pdc },
        {},
        null,
        currentPrice,
        0
      );
      aiContext = stratA.signal
        ? `⚡ ${stratA.signal} Breakout Signal • Target ${targetRR}`
        : stratA.blockReason || 'Monitoring PDH / PDL Institutional Breakout Levels (1:3 RR)';
    } else {
      targetRR = '1:3.5 RR';
      const stratB = evaluatePhantomICTStrategy(chartCandles.slice(-60), null, currentPrice, { riskRewardRatio: 3.5 });
      aiContext = stratB.signal
        ? `⚡ ${stratB.signal} Phantom SMC Setup (${stratB.setupName || 'Phantom ICT'}) • ${targetRR}`
        : stratB.blockReason || 'Scanning SMC Liquidity Sweeps, Fair Value Gaps & Order Blocks (1:3.5 RR)';
    }

    // 5. Load Active Open Trade for this User (Real DB Open Trades first, then Forward Test Wallet)
    let activeTrade: any = null;
    const cleanUid = auth.userId.replace(/[^a-zA-Z0-9_-]/g, '').toUpperCase();

    try {
      const supabase = getAdminSupabase();
      const { data: openLiveTrades } = await supabase
        .from('trades')
        .select('*')
        .eq('status', 'OPEN')
        .order('entry_time', { ascending: false })
        .limit(20);

      const matchingLive = (openLiveTrades || []).find((t: any) => {
        const notes = String(t.notes || '');
        const belongsToUser = auth.isAdmin
          ? !notes.includes('[UID:') || notes.includes(`[UID:${auth.userId}]`) || notes.includes(`[UID:${cleanUid}]`)
          : notes.includes(`[UID:${auth.userId}]`) || notes.includes(`[UID:${cleanUid}]`);
        const normTradeSym = String(t.symbol || '').toUpperCase().replace('/', '');
        return belongsToUser && (normTradeSym === symbol || normTradeSym.includes(symbol));
      });

      if (matchingLive) {
        const entryPx = Number(matchingLive.entry_price || currentPrice);
        const side = (String(matchingLive.side || 'BUY').toUpperCase() === 'SELL' ? 'SELL' : 'BUY') as 'BUY' | 'SELL';
        const isBuy = side === 'BUY';
        const diffPct = entryPx > 0 ? ((isBuy ? currentPrice - entryPx : entryPx - currentPrice) / entryPx) * 100 : 0;
        activeTrade = {
          id: matchingLive.id,
          symbol: matchingLive.symbol,
          side,
          entryPrice: entryPx,
          stopLoss: Number(matchingLive.stop_loss || entryPx),
          takeProfit: Number(matchingLive.target_price || entryPx),
          unrealizedPnl: Number(matchingLive.pnl || 0),
          unrealizedPnlPct: Number(diffPct.toFixed(2)),
          setupName: matchingLive.strategy_name || strategy,
          source: 'LIVE',
        };
      }
    } catch {
      // Fallback safely to virtual forward-test position
    }

    if (!activeTrade) {
      const ftState = await loadForwardTestStateAsync(auth.userId);
      const matchingVirtual = (ftState.positions || []).find((p) => {
        const normSym = p.symbol.toUpperCase().replace('/', '');
        return normSym === symbol || normSym.includes(symbol);
      });

      if (matchingVirtual) {
        activeTrade = {
          id: matchingVirtual.id,
          symbol: matchingVirtual.symbol,
          side: matchingVirtual.side,
          entryPrice: matchingVirtual.entryPrice,
          stopLoss: matchingVirtual.stopLoss,
          takeProfit: matchingVirtual.takeProfit,
          unrealizedPnl: matchingVirtual.unrealizedPnl,
          unrealizedPnlPct: matchingVirtual.unrealizedPnlPct,
          setupName: matchingVirtual.setupName || strategy,
          source: 'FORWARD_TEST',
        };
      }
    }

    return NextResponse.json({
      success: true,
      symbol,
      timeframe,
      strategy,
      targetRR,
      killzoneActive,
      currentPrice,
      dataSource: source,
      candles: chartCandles,
      orderBlocks: orderBlocks.slice(-8),
      fvgs: fvgs.slice(-10),
      sweeps: sweeps.slice(-8),
      ema20,
      ema50,
      keyLevels: {
        pdh,
        pdl,
        pdc,
      },
      activeTrade,
      aiContext: activeTrade
        ? `🎯 ${activeTrade.source === 'LIVE' ? 'LIVE' : 'VIRTUAL'} ${activeTrade.side} trade active (${activeTrade.unrealizedPnlPct >= 0 ? '+' : ''}${activeTrade.unrealizedPnlPct}%) • ${targetRR}`
        : aiContext,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to compute chart overlays' },
      { status: 500 }
    );
  }
}
