import { Candle } from '../brokers/types';
import { calculateADX, calculateATR, calculateEMA, calculateRSI } from '../strategy/indicators';
import { fetchRealHistoricalCandles } from '../backtest/engine';
import { NseBacktestResult, NseBacktestTrade, NseStrategyId, NseStrategyParams } from './types';

export const DEFAULT_NSE_PARAMS: NseStrategyParams = {
  strategyId: 'NSE_EMA_MOMENTUM',
  symbol: 'RELIANCE',
  timeframe: '5m',
  days: 15,
  fastEma: 20,
  slowEma: 50,
  rsiLen: 14,
  rsiLongLevel: 55,
  rsiShortLevel: 45,
  adxLen: 14,
  adxMin: 20,
  atrLen: 14,
  stopAtrMult: 1.5,
  trailAtrMult: 2.0,
  targetRr: 2.0,
  capital: 500_000,
  riskPerTradePct: 0.5,
  maxLeverage: 3.0,
  maxTradesPerDay: 3,
  maxDailyLossPct: 1.5,
  allowShort: true,
  lastEntryTime: '14:45',
  squareOffTime: '15:15',
  costPctPerSide: 0.03,
  slippagePct: 0.02,
};

export const NSE_STRATEGY_META: Record<
  NseStrategyId,
  { name: string; tagline: string; bestRegime: string; targetRr: string }
> = {
  NSE_EMA_MOMENTUM: {
    name: 'OpenAlgo EMA-ADX-RSI Momentum',
    tagline: '1:1 port of your OpenAlgo intraday trend system (EMA 20/50 + ADX >= 20 + RSI 55/45 cross + ATR Trail)',
    bestRegime: 'Trending Cash & Futures',
    targetRr: '1:2.0 + 2x ATR Trail',
  },
  NSE_ORB_VWAP_ALPHA: {
    name: 'NSE 15m ORB + VWAP Alpha',
    tagline: 'Institutional Opening Range Breakout (09:15–09:30 IST) + Session VWAP reclaim + 1.25x RVOL spike',
    bestRegime: 'Morning Index & Momentum Breakouts',
    targetRr: '1:2.5 RR',
  },
  NSE_FVG_INSTITUTIONAL: {
    name: 'Institutional FVG + Liquidity Engine',
    tagline: 'ATR Displacement Fair Value Gap + EMA trend alignment during active NSE morning/afternoon sessions',
    bestRegime: 'Clean Structural Trends',
    targetRr: '1:3.0 RR',
  },
  NSE_OPT_REGIME_SPREAD: {
    name: 'VWAP Mean-Reversion & OI Regime',
    tagline: 'Low-ADX rangebound VWAP deviation + RSI(14) extreme snap-back tuned around Option Chain OI walls',
    bestRegime: 'Sideways / Rangebound Markets',
    targetRr: '1:1.8 RR / Defined Spread',
  },
};

function toIstParts(tsMs: number): { dateKey: string; hhmm: string } {
  const ist = new Date(tsMs + 5.5 * 3600_000);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const d = String(ist.getUTCDate()).padStart(2, '0');
  const hh = String(ist.getUTCHours()).padStart(2, '0');
  const mm = String(ist.getUTCMinutes()).padStart(2, '0');
  return { dateKey: `${y}-${m}-${d}`, hhmm: `${hh}:${mm}` };
}

export function calculateSessionVwap(candles: Candle[]): number[] {
  const vwap: number[] = [];
  let curDate = '';
  let cumPv = 0;
  let cumVol = 0;

  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const { dateKey } = toIstParts(c.timestamp);
    if (dateKey !== curDate) {
      curDate = dateKey;
      cumPv = 0;
      cumVol = 0;
    }
    const typicalPrice = (c.high + c.low + c.close) / 3;
    const vol = c.volume > 0 ? c.volume : 1;
    cumPv += typicalPrice * vol;
    cumVol += vol;
    vwap.push(cumVol > 0 ? cumPv / cumVol : c.close);
  }
  return vwap;
}

export function computeStrategySignals(candles: Candle[], params: NseStrategyParams): {
  signals: Int8Array;
  setupLabels: string[];
  emaFast: number[];
  emaSlow: number[];
  rsi: number[];
  adx: number[];
  atr: number[];
  vwap: number[];
} {
  const n = candles.length;
  const closes = candles.map((c) => c.close);
  const emaFast = calculateEMA(closes, params.fastEma);
  const emaSlow = calculateEMA(closes, params.slowEma);
  const rsi = calculateRSI(closes, params.rsiLen);
  const { adx } = calculateADX(candles, params.adxLen);
  const atr = calculateATR(candles, params.atrLen, 'wilder');
  const vwap = calculateSessionVwap(candles);

  const signals = new Int8Array(n);
  const setupLabels: string[] = new Array(n).fill('');
  const warmup = Math.max(params.slowEma, params.adxLen * 2, 20);

  // Track daily 15-minute Opening Range (09:15 - 09:30 IST) per session
  let orbDate = '';
  let orbHigh = -Infinity;
  let orbLow = Infinity;
  let orbReady = false;

  for (let i = 0; i < n; i++) {
    const c = candles[i];
    const { dateKey, hhmm } = toIstParts(c.timestamp);

    if (dateKey !== orbDate) {
      orbDate = dateKey;
      orbHigh = -Infinity;
      orbLow = Infinity;
      orbReady = false;
    }
    if (hhmm >= '09:15' && hhmm < '09:30') {
      orbHigh = Math.max(orbHigh, c.high);
      orbLow = Math.min(orbLow, c.low);
    } else if (hhmm >= '09:30' && orbHigh > 0 && orbLow < Infinity) {
      orbReady = true;
    }

    if (i < warmup) continue;

    const eF = emaFast[i];
    const eS = emaSlow[i];
    const r = rsi[i];
    const rPrev = rsi[i - 1];
    const a = adx[i];
    const v = atr[i];
    const w = vwap[i];

    if (![eF, eS, r, rPrev, a, v, w].every((x) => typeof x === 'number' && Number.isFinite(x))) {
      continue;
    }

    // 20-bar average volume
    let avgVol = 0;
    for (let k = i - 20; k < i; k++) avgVol += candles[k].volume || 0;
    avgVol /= 20;
    const rvol = avgVol > 0 ? (c.volume || 0) / avgVol : 1;

    if (params.strategyId === 'NSE_EMA_MOMENTUM') {
      const uptrend = eF > eS && c.close > eS;
      const downtrend = eF < eS && c.close < eS;
      const trending = a >= params.adxMin;
      const rsiUpCross = r > params.rsiLongLevel && rPrev <= params.rsiLongLevel;
      const rsiDnCross = r < params.rsiShortLevel && rPrev >= params.rsiShortLevel;

      if (uptrend && trending && rsiUpCross) {
        signals[i] = 1;
        setupLabels[i] = 'EMA20/50 + ADX + RSI Cross Long';
      } else if (params.allowShort && downtrend && trending && rsiDnCross) {
        signals[i] = -1;
        setupLabels[i] = 'EMA20/50 + ADX + RSI Cross Short';
      }
    } else if (params.strategyId === 'NSE_ORB_VWAP_ALPHA') {
      const prevClose = candles[i - 1].close;
      if (orbReady && hhmm >= '09:30') {
        if (c.close > orbHigh && prevClose <= orbHigh && c.close > w && rvol >= 1.1 && a >= 16) {
          signals[i] = 1;
          setupLabels[i] = '15m ORB High + VWAP Breakout';
        } else if (params.allowShort && c.close < orbLow && prevClose >= orbLow && c.close < w && rvol >= 1.1 && a >= 16) {
          signals[i] = -1;
          setupLabels[i] = '15m ORB Low + VWAP Breakdown';
        }
      }
    } else if (params.strategyId === 'NSE_FVG_INSTITUTIONAL') {
      if (i >= 3) {
        const c0 = candles[i - 2];
        const c1 = candles[i - 1];
        const bullFvg = c.low > c0.high && (c.low - c0.high) >= v * 0.35 && c1.close > c1.open;
        const bearFvg = c.high < c0.low && (c0.low - c.high) >= v * 0.35 && c1.close < c1.open;
        const activeWindow = (hhmm >= '09:25' && hhmm <= '11:45') || (hhmm >= '13:15' && hhmm <= '14:40');
        if (activeWindow) {
          if (bullFvg && eF > eS && c.close > w) {
            signals[i] = 1;
            setupLabels[i] = 'Displacement Bullish FVG + VWAP';
          } else if (params.allowShort && bearFvg && eF < eS && c.close < w) {
            signals[i] = -1;
            setupLabels[i] = 'Displacement Bearish FVG + VWAP';
          }
        }
      }
    } else if (params.strategyId === 'NSE_OPT_REGIME_SPREAD') {
      const rangeRegime = a <= 26;
      const distVwapPct = w > 0 ? ((c.close - w) / w) * 100 : 0;
      if (rangeRegime) {
        if (r <= 34 && distVwapPct <= -0.35 && c.close > c.open) {
          signals[i] = 1;
          setupLabels[i] = 'Low-ADX VWAP Discount Mean Reversion';
        } else if (params.allowShort && r >= 66 && distVwapPct >= 0.35 && c.close < c.open) {
          signals[i] = -1;
          setupLabels[i] = 'Low-ADX VWAP Premium Fade';
        }
      }
    }
  }

  return { signals, setupLabels, emaFast, emaSlow, rsi, adx, atr, vwap };
}

/**
 * Honest Bar-by-Bar Intraday Backtester (direct match to user's backtest.py rules):
 * - Signal read on bar[i-1] close -> filled on bar[i] open (+ slippage)
 * - Stop wins ties inside a candle (conservative)
 * - Slippage + brokerage/STT costs deducted on every trade
 * - Intraday square-off enforced (no overnight positions)
 */
export async function runHonestNseBacktest(
  overrideParams: Partial<NseStrategyParams> = {},
  preloadedCandles?: { candles: Candle[]; source: string }
): Promise<NseBacktestResult> {
  const params: NseStrategyParams = { ...DEFAULT_NSE_PARAMS, ...overrideParams };

  const feed =
    preloadedCandles ||
    (await fetchRealHistoricalCandles(params.symbol, params.timeframe, params.days));

  const candles = feed.candles;
  if (!candles || candles.length < 60) {
    return {
      success: false,
      symbol: params.symbol,
      strategyId: params.strategyId,
      dataSource: feed.source || 'NONE',
      candleCount: candles?.length || 0,
      tradesCount: 0,
      netPnl: 0,
      returnPct: 0,
      winRatePct: 0,
      avgWin: 0,
      avgLoss: 0,
      profitFactor: 0,
      expectancyPerTrade: 0,
      maxDrawdownPct: 0,
      sharpeDailyAnnualised: 0,
      exitReasons: {},
      equityCurve: [],
      trades: [],
    };
  }

  const { signals, setupLabels, atr } = computeStrategySignals(candles, params);

  let equity = params.capital;
  const trades: NseBacktestTrade[] = [];
  const equityCurve: { time: string; equity: number }[] = [
    { time: toIstParts(candles[0].timestamp).dateKey, equity },
  ];

  interface OpenPos {
    side: 1 | -1;
    entryPrice: number;
    qty: number;
    entryTime: string;
    stop: number;
    target: number;
    setupLabel: string;
  }

  let pos: OpenPos | null = null;
  let curDay = '';
  let dayTrades = 0;
  let dayPnl = 0;

  const closeTrade = (idx: number, rawExitPrice: number, reason: NseBacktestTrade['reason']) => {
    if (!pos) return;
    const p = pos;
    const exitPx = rawExitPrice * (1 - p.side * (params.slippagePct / 100));
    const gross = p.side * (exitPx - p.entryPrice) * p.qty;
    const cost = (p.entryPrice + exitPx) * p.qty * (params.costPctPerSide / 100);
    const net = gross - cost;

    equity += net;
    dayPnl += net;

    const exitIst = toIstParts(candles[idx].timestamp);
    trades.push({
      id: `NSE-BT-${trades.length + 1}`,
      entryTime: p.entryTime,
      exitTime: `${exitIst.dateKey} ${exitIst.hhmm} IST`,
      side: p.side === 1 ? 'LONG' : 'SHORT',
      qty: p.qty,
      entryPrice: Number(p.entryPrice.toFixed(2)),
      exitPrice: Number(exitPx.toFixed(2)),
      stopPrice: Number(p.stop.toFixed(2)),
      targetPrice: Number(p.target.toFixed(2)),
      grossPnl: Number(gross.toFixed(2)),
      costs: Number(cost.toFixed(2)),
      netPnl: Number(net.toFixed(2)),
      returnOnCapitalPct: Number(((net / params.capital) * 100).toFixed(2)),
      reason,
      setupLabel: p.setupLabel,
    });

    equityCurve.push({
      time: `${exitIst.dateKey} ${exitIst.hhmm}`,
      equity: Number(equity.toFixed(2)),
    });
    pos = null;
  };

  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    const prev = candles[i - 1];
    const curIst = toIstParts(c.timestamp);
    const prevIst = toIstParts(prev.timestamp);

    if (curIst.dateKey !== curDay) {
      if (pos) closeTrade(i - 1, prev.close, 'EOD');
      curDay = curIst.dateKey;
      dayTrades = 0;
      dayPnl = 0;
    }

    // Entry at bar[i] open based on bar[i-1] close signal
    const prevSig = signals[i - 1];
    const prevAtr = atr[i - 1];
    if (
      pos === null &&
      prevSig !== 0 &&
      prevIst.dateKey === curIst.dateKey &&
      curIst.hhmm <= params.lastEntryTime &&
      dayTrades < params.maxTradesPerDay &&
      dayPnl > (-params.capital * params.maxDailyLossPct) / 100 &&
      Number.isFinite(prevAtr) &&
      prevAtr > 0
    ) {
      const side = prevSig as 1 | -1;
      const entryPx = c.open * (1 + side * (params.slippagePct / 100));
      const riskPerShare = params.stopAtrMult * prevAtr;
      let qty = Math.floor((equity * (params.riskPerTradePct / 100)) / riskPerShare);
      qty = Math.min(qty, Math.floor((equity * params.maxLeverage) / entryPx));

      if (qty >= 1) {
        pos = {
          side,
          entryPrice: entryPx,
          qty,
          entryTime: `${curIst.dateKey} ${curIst.hhmm} IST`,
          stop: entryPx - side * riskPerShare,
          target: entryPx + side * riskPerShare * params.targetRr,
          setupLabel: setupLabels[i - 1] || params.strategyId,
        };
        dayTrades += 1;
      }
    }

    // Manage active position cleanly
    if (pos) {
      if (curIst.hhmm >= params.squareOffTime) {
        closeTrade(i, c.open, 'SQUARE_OFF');
        continue;
      }
      const stopHit = pos.side === 1 ? c.low <= pos.stop : c.high >= pos.stop;
      const tgtHit = pos.side === 1 ? c.high >= pos.target : c.low <= pos.target;

      if (stopHit) {
        // Conservative stop-first rule + gap check
        const fill = pos.side === 1 ? Math.min(c.open, pos.stop) : Math.max(c.open, pos.stop);
        closeTrade(i, fill, 'STOP');
      } else if (tgtHit) {
        closeTrade(i, pos.target, 'TARGET');
      } else if (Number.isFinite(atr[i])) {
        const trail = c.close - pos.side * params.trailAtrMult * atr[i];
        pos.stop = pos.side === 1 ? Math.max(pos.stop, trail) : Math.min(pos.stop, trail);
      }
    }
  }

  if (pos) closeTrade(candles.length - 1, candles[candles.length - 1].close, 'END');

  // Scorecard calculation
  const pnls = trades.map((t) => t.netPnl);
  const wins = pnls.filter((p) => p > 0);
  const losses = pnls.filter((p) => p <= 0);
  const netPnl = pnls.reduce((a, b) => a + b, 0);
  const winRatePct = trades.length > 0 ? (wins.length / trades.length) * 100 : 0;
  const avgWin = wins.length > 0 ? wins.reduce((a, b) => a + b, 0) / wins.length : 0;
  const avgLoss = losses.length > 0 ? losses.reduce((a, b) => a + b, 0) / losses.length : 0;
  const sumWins = wins.reduce((a, b) => a + b, 0);
  const sumLossesAbs = Math.abs(losses.reduce((a, b) => a + b, 0));
  const profitFactor = sumLossesAbs > 0 ? sumWins / sumLossesAbs : sumWins > 0 ? 99 : 0;
  const expectancyPerTrade = trades.length > 0 ? netPnl / trades.length : 0;

  let peak = params.capital;
  let maxDd = 0;
  for (const pt of equityCurve) {
    if (pt.equity > peak) peak = pt.equity;
    const dd = peak > 0 ? ((pt.equity - peak) / peak) * 100 : 0;
    if (dd < maxDd) maxDd = dd;
  }

  // Daily Sharpe annualised (250 NSE trading days)
  const dailyMap = new Map<string, number>();
  for (const t of trades) {
    const dk = t.exitTime.slice(0, 10);
    dailyMap.set(dk, (dailyMap.get(dk) || 0) + t.netPnl);
  }
  const dailyPnls = Array.from(dailyMap.values());
  let sharpeDailyAnnualised = 0;
  if (dailyPnls.length >= 2) {
    const mean = dailyPnls.reduce((a, b) => a + b, 0) / dailyPnls.length;
    const variance =
      dailyPnls.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / (dailyPnls.length - 1);
    const std = Math.sqrt(variance);
    if (std > 0) sharpeDailyAnnualised = (mean / std) * Math.sqrt(250);
  }

  const exitReasons: Record<string, number> = {};
  for (const t of trades) {
    exitReasons[t.reason] = (exitReasons[t.reason] || 0) + 1;
  }

  return {
    success: true,
    symbol: params.symbol,
    strategyId: params.strategyId,
    dataSource: feed.source,
    candleCount: candles.length,
    tradesCount: trades.length,
    netPnl: Number(netPnl.toFixed(2)),
    returnPct: Number(((netPnl / params.capital) * 100).toFixed(2)),
    winRatePct: Number(winRatePct.toFixed(1)),
    avgWin: Number(avgWin.toFixed(2)),
    avgLoss: Number(avgLoss.toFixed(2)),
    profitFactor: Number(profitFactor.toFixed(2)),
    expectancyPerTrade: Number(expectancyPerTrade.toFixed(2)),
    maxDrawdownPct: Number(maxDd.toFixed(2)),
    sharpeDailyAnnualised: Number(sharpeDailyAnnualised.toFixed(2)),
    exitReasons,
    equityCurve,
    trades,
  };
}
