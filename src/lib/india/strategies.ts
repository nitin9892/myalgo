import { Candle } from '../brokers/types';
import {
  calculateADX,
  calculateATR,
  calculateBollingerBands,
  calculateEMA,
  calculateMACD,
  calculateRSI,
} from './indicators';
import { fetchIndiaHistoricalCandles as fetchRealHistoricalCandles } from './marketFeed';
import {
  IndianStatutoryCostBreakdown,
  MonteCarloResult,
  NseBacktestResult,
  NseBacktestTrade,
  NseStrategyId,
  NseStrategyParams,
  WalkForwardValidation,
} from './types';

export const DEFAULT_NSE_PARAMS: NseStrategyParams = {
  strategyId: 'NSE_EMA_MOMENTUM',
  instrumentSegment: 'EQUITY_INTRADAY',
  symbol: 'RELIANCE',
  timeframe: '5m',
  days: 20,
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
    tagline: 'Institutional Opening Range Breakout (09:15–09:30 IST) + Session VWAP reclaim + RVOL expansion',
    bestRegime: 'Morning Index & Momentum Breakouts',
    targetRr: '1:2.5 RR',
  },
  NSE_FVG_INSTITUTIONAL: {
    name: 'Institutional FVG + Liquidity Engine',
    tagline: 'ATR Displacement Fair Value Gap + EMA/MACD trend confirmation during active NSE windows',
    bestRegime: 'Clean Structural Trends',
    targetRr: '1:3.0 RR',
  },
  NSE_OPT_REGIME_SPREAD: {
    name: 'Bollinger + VWAP Mean-Reversion Engine',
    tagline: 'Low-ADX rangebound Bollinger %B + VWAP deviation snap-back paired with defined-risk spreads',
    bestRegime: 'Sideways / Rangebound Markets',
    targetRr: '1:1.8 RR / Defined Spread',
  },
};

export function calculateIndianStatutoryCosts(
  buyValue: number,
  sellValue: number,
  segment: NseStrategyParams['instrumentSegment']
): IndianStatutoryCostBreakdown {
  const turnover = buyValue + sellValue;
  const brokLeg1 = Math.min(20, buyValue * 0.0003);
  const brokLeg2 = Math.min(20, sellValue * 0.0003);
  const brokerage = brokLeg1 + brokLeg2;

  const stt =
    segment === 'OPTIONS'
      ? sellValue * 0.001
      : segment === 'INDEX_FUTURES'
        ? sellValue * 0.0002
        : sellValue * 0.00025;

  const exchangeTxn =
    segment === 'OPTIONS'
      ? turnover * 0.00035
      : segment === 'INDEX_FUTURES'
        ? turnover * 0.000019
        : turnover * 0.0000325;

  const sebiFees = turnover * 0.000001; // ₹10 per Crore
  const stampDuty =
    segment === 'INDEX_FUTURES' ? buyValue * 0.00002 : buyValue * 0.00003;
  const gst = 0.18 * (brokerage + exchangeTxn + sebiFees);
  const totalCharges = brokerage + stt + exchangeTxn + gst + sebiFees + stampDuty;

  return {
    brokerage: Number(brokerage.toFixed(2)),
    stt: Number(stt.toFixed(2)),
    exchangeTxn: Number(exchangeTxn.toFixed(2)),
    gst: Number(gst.toFixed(2)),
    sebiFees: Number(sebiFees.toFixed(2)),
    stampDuty: Number(stampDuty.toFixed(2)),
    totalCharges: Number(totalCharges.toFixed(2)),
  };
}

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

export function computeStrategySignals(candles: Candle[], params: NseStrategyParams) {
  const n = candles.length;
  const closes = candles.map((c) => c.close);
  const emaFast = calculateEMA(closes, params.fastEma);
  const emaSlow = calculateEMA(closes, params.slowEma);
  const rsi = calculateRSI(closes, params.rsiLen);
  const { adx } = calculateADX(candles, params.adxLen);
  const atr = calculateATR(candles, params.atrLen, 'wilder');
  const macd = calculateMACD(closes, 12, 26, 9);
  const bb = calculateBollingerBands(closes, 20, 2.0);
  const vwap = calculateSessionVwap(candles);

  const signals = new Int8Array(n);
  const setupLabels: string[] = new Array(n).fill('');
  const warmup = Math.max(params.slowEma, params.adxLen * 2, 26);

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
    const hist = macd.histogram[i];
    const pb = bb.percentB[i];

    if (![eF, eS, r, rPrev, a, v, w].every((x) => typeof x === 'number' && Number.isFinite(x))) {
      continue;
    }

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
        const bullFvg = c.low > c0.high && c.low - c0.high >= v * 0.35 && c1.close > c1.open;
        const bearFvg = c.high < c0.low && c0.low - c.high >= v * 0.35 && c1.close < c1.open;
        const activeWindow =
          params.timeframe === '1d' ||
          params.timeframe === '1wk' ||
          (hhmm >= '09:25' && hhmm <= '11:45') ||
          (hhmm >= '13:15' && hhmm <= '14:40');
        const macdOkBull = !Number.isFinite(hist) || hist >= 0;
        const macdOkBear = !Number.isFinite(hist) || hist <= 0;
        if (activeWindow) {
          if (bullFvg && eF > eS && c.close > w && macdOkBull) {
            signals[i] = 1;
            setupLabels[i] = 'Displacement Bullish FVG + MACD/VWAP';
          } else if (params.allowShort && bearFvg && eF < eS && c.close < w && macdOkBear) {
            signals[i] = -1;
            setupLabels[i] = 'Displacement Bearish FVG + MACD/VWAP';
          }
        }
      }
    } else if (params.strategyId === 'NSE_OPT_REGIME_SPREAD') {
      const rangeRegime = a <= 26;
      const distVwapPct = w > 0 ? ((c.close - w) / w) * 100 : 0;
      const oversoldBb = Number.isFinite(pb) ? pb <= 0.15 : true;
      const overboughtBb = Number.isFinite(pb) ? pb >= 0.85 : true;
      if (rangeRegime) {
        if (r <= 36 && distVwapPct <= -0.3 && oversoldBb && c.close > c.open) {
          signals[i] = 1;
          setupLabels[i] = 'Low-ADX BB/VWAP Discount Reversion';
        } else if (params.allowShort && r >= 64 && distVwapPct >= 0.3 && overboughtBb && c.close < c.open) {
          signals[i] = -1;
          setupLabels[i] = 'Low-ADX BB/VWAP Premium Fade';
        }
      }
    }
  }

  return { signals, setupLabels, emaFast, emaSlow, rsi, adx, atr, macd, bb, vwap };
}

function simulateSlice(candles: Candle[], params: NseStrategyParams) {
  const isSwingTf = params.timeframe === '1d' || params.timeframe === '1wk';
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
    const buyVal = (p.side === 1 ? p.entryPrice : exitPx) * p.qty;
    const sellVal = (p.side === 1 ? exitPx : p.entryPrice) * p.qty;
    const costBreakdown = calculateIndianStatutoryCosts(buyVal, sellVal, params.instrumentSegment);
    const gross = p.side * (exitPx - p.entryPrice) * p.qty;
    const net = gross - costBreakdown.totalCharges;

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
      costs: costBreakdown.totalCharges,
      costBreakdown,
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

    if (!isSwingTf && curIst.dateKey !== curDay) {
      if (pos) closeTrade(i - 1, prev.close, 'EOD');
      curDay = curIst.dateKey;
      dayTrades = 0;
      dayPnl = 0;
    }

    const prevSig = signals[i - 1];
    const prevAtr = atr[i - 1];
    const sameSessionOk = isSwingTf ? true : prevIst.dateKey === curIst.dateKey && curIst.hhmm <= params.lastEntryTime;

    if (
      pos === null &&
      prevSig !== 0 &&
      sameSessionOk &&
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

    if (pos) {
      if (!isSwingTf && curIst.hhmm >= params.squareOffTime) {
        closeTrade(i, c.open, 'SQUARE_OFF');
        continue;
      }
      const stopHit = pos.side === 1 ? c.low <= pos.stop : c.high >= pos.stop;
      const tgtHit = pos.side === 1 ? c.high >= pos.target : c.low <= pos.target;

      if (stopHit) {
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

  const pnls = trades.map((t) => t.netPnl);
  const netPnl = pnls.reduce((a, b) => a + b, 0);
  const wins = pnls.filter((p) => p > 0);
  const losses = pnls.filter((p) => p <= 0);
  const sumWins = wins.reduce((a, b) => a + b, 0);
  const sumLossesAbs = Math.abs(losses.reduce((a, b) => a + b, 0));
  const profitFactor = sumLossesAbs > 0 ? sumWins / sumLossesAbs : sumWins > 0 ? 99 : 0;

  return { trades, equityCurve, netPnl, returnPct: (netPnl / params.capital) * 100, profitFactor };
}

function runMonteCarloSimulation(trades: NseBacktestTrade[], initialCapital: number, runs: number = 250): MonteCarloResult {
  if (trades.length < 2) {
    const singleRet = trades.length === 1 ? (trades[0].netPnl / initialCapital) * 100 : 0;
    return {
      runs: 1,
      medianReturnPct: Number(singleRet.toFixed(2)),
      p5WorstReturnPct: Number(singleRet.toFixed(2)),
      p95BestReturnPct: Number(singleRet.toFixed(2)),
      medianMaxDrawdownPct: Number((singleRet < 0 ? singleRet : 0).toFixed(2)),
      probDrawdownOver10Pct: singleRet < -10 ? 100 : 0,
    };
  }

  // Deterministic PRNG for reproducible institutional audit
  let seed = 42197;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  const finalReturns: number[] = [];
  const maxDrawdowns: number[] = [];
  let over10DdCount = 0;
  const pnls = trades.map((t) => t.netPnl);

  for (let r = 0; r < runs; r++) {
    const sample = [...pnls];
    // Bootstrap with replacement to capture path + streak variance
    for (let i = 0; i < pnls.length; i++) {
      sample[i] = pnls[Math.floor(nextRand() * pnls.length)];
    }

    let eq = initialCapital;
    let peak = initialCapital;
    let maxDd = 0;
    for (const p of sample) {
      eq += p;
      if (eq > peak) peak = eq;
      const dd = peak > 0 ? ((eq - peak) / peak) * 100 : 0;
      if (dd < maxDd) maxDd = dd;
    }

    finalReturns.push(((eq - initialCapital) / initialCapital) * 100);
    maxDrawdowns.push(maxDd);
    if (maxDd <= -10) over10DdCount += 1;
  }

  finalReturns.sort((a, b) => a - b);
  maxDrawdowns.sort((a, b) => a - b);

  return {
    runs,
    medianReturnPct: Number(finalReturns[Math.floor(runs * 0.5)].toFixed(2)),
    p5WorstReturnPct: Number(finalReturns[Math.floor(runs * 0.05)].toFixed(2)),
    p95BestReturnPct: Number(finalReturns[Math.floor(runs * 0.95)].toFixed(2)),
    medianMaxDrawdownPct: Number(maxDrawdowns[Math.floor(runs * 0.5)].toFixed(2)),
    probDrawdownOver10Pct: Number(((over10DdCount / runs) * 100).toFixed(1)),
  };
}

/**
 * Full Institutional NSE Backtester with Statutory Taxes, Walk-Forward OOS Split, Monte Carlo & Overfit Rejection.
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
      instrumentSegment: params.instrumentSegment,
      dataSource: feed.source || 'NONE',
      candleCount: candles?.length || 0,
      tradesCount: 0,
      netPnl: 0,
      grossPnlTotal: 0,
      totalStatutoryCosts: 0,
      returnPct: 0,
      winRatePct: 0,
      avgWin: 0,
      avgLoss: 0,
      avgRiskRewardRealized: 0,
      profitFactor: 0,
      expectancyPerTrade: 0,
      maxDrawdownPct: 0,
      recoveryFactor: 0,
      sharpeDailyAnnualised: 0,
      sortinoAnnualised: 0,
      strategyRejected: true,
      rejectionReason: 'Insufficient real market bars (< 60 candles) for valid statistical verification.',
      walkForward: {
        inSampleTrades: 0,
        inSampleReturnPct: 0,
        inSampleProfitFactor: 0,
        outOfSampleTrades: 0,
        outOfSampleReturnPct: 0,
        outOfSampleProfitFactor: 0,
        overfittingRisk: 'HIGH',
        passedWalkForward: false,
        notes: 'Insufficient history for In-Sample / Out-of-Sample split.',
      },
      monteCarlo: {
        runs: 0,
        medianReturnPct: 0,
        p5WorstReturnPct: 0,
        p95BestReturnPct: 0,
        medianMaxDrawdownPct: 0,
        probDrawdownOver10Pct: 0,
      },
      exitReasons: {},
      equityCurve: [],
      trades: [],
    };
  }

  const fullSim = simulateSlice(candles, params);
  const { trades, equityCurve, netPnl, profitFactor } = fullSim;

  // Walk-Forward Validation (70% In-Sample / 30% Out-Of-Sample)
  const splitIdx = Math.floor(candles.length * 0.65);
  const inSampleSim = splitIdx >= 55 ? simulateSlice(candles.slice(0, splitIdx), params) : fullSim;
  const oosSlice = candles.slice(Math.max(0, splitIdx - 50)); // provide warmup candles before OOS start
  const oosSim = oosSlice.length >= 60 ? simulateSlice(oosSlice, params) : { trades: [], returnPct: 0, profitFactor: 0 };

  let overfittingRisk: WalkForwardValidation['overfittingRisk'] = 'LOW';
  let passedWalkForward = true;
  let wfNote = 'Out-of-sample profitability & Profit Factor consistent with In-Sample slice.';

  if (oosSim.trades.length === 0 && trades.length > 0) {
    overfittingRisk = 'MODERATE';
    passedWalkForward = true;
    wfNote = 'Few signals during shorter Out-of-Sample window; extend Lookback Days to 30+ for deeper OOS validation.';
  } else if (inSampleSim.profitFactor >= 1.2 && oosSim.profitFactor < 0.85) {
    overfittingRisk = 'HIGH';
    passedWalkForward = false;
    wfNote = `IS PF (${inSampleSim.profitFactor.toFixed(2)}) collapsed in Out-of-Sample (${oosSim.profitFactor.toFixed(2)}) — overfit risk flagged.`;
  } else if (oosSim.profitFactor < 1.0) {
    overfittingRisk = 'MODERATE';
    passedWalkForward = false;
    wfNote = `Out-of-Sample PF (${oosSim.profitFactor.toFixed(2)}) below 1.0 breakeven threshold.`;
  }

  const pnls = trades.map((t) => t.netPnl);
  const grossPnlTotal = trades.reduce((acc, t) => acc + t.grossPnl, 0);
  const totalStatutoryCosts = trades.reduce((acc, t) => acc + t.costs, 0);
  const wins = pnls.filter((p) => p > 0);
  const losses = pnls.filter((p) => p <= 0);
  const winRatePct = trades.length > 0 ? (wins.length / trades.length) * 100 : 0;
  const avgWin = wins.length > 0 ? wins.reduce((a, b) => a + b, 0) / wins.length : 0;
  const avgLoss = losses.length > 0 ? losses.reduce((a, b) => a + b, 0) / losses.length : 0;
  const avgRiskRewardRealized = avgLoss !== 0 ? Math.abs(avgWin / avgLoss) : avgWin > 0 ? 3.0 : 0;
  const expectancyPerTrade = trades.length > 0 ? netPnl / trades.length : 0;

  let peak = params.capital;
  let maxDdPct = 0;
  let maxDdInr = 0;
  for (const pt of equityCurve) {
    if (pt.equity > peak) peak = pt.equity;
    const ddInr = pt.equity - peak;
    const ddPct = peak > 0 ? (ddInr / peak) * 100 : 0;
    if (ddPct < maxDdPct) maxDdPct = ddPct;
    if (ddInr < maxDdInr) maxDdInr = ddInr;
  }

  const recoveryFactor = maxDdInr < 0 ? netPnl / Math.abs(maxDdInr) : netPnl > 0 ? 10 : 0;

  // Daily Sharpe & Sortino
  const dailyMap = new Map<string, number>();
  for (const t of trades) {
    const dk = t.exitTime.slice(0, 10);
    dailyMap.set(dk, (dailyMap.get(dk) || 0) + t.netPnl);
  }
  const dailyPnls = Array.from(dailyMap.values());
  let sharpeDailyAnnualised = 0;
  let sortinoAnnualised = 0;
  if (dailyPnls.length >= 2) {
    const mean = dailyPnls.reduce((a, b) => a + b, 0) / dailyPnls.length;
    const variance =
      dailyPnls.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / (dailyPnls.length - 1);
    const std = Math.sqrt(variance);
    if (std > 0) sharpeDailyAnnualised = (mean / std) * Math.sqrt(250);

    const downsideSquares = dailyPnls.filter((d) => d < 0).map((d) => d * d);
    if (downsideSquares.length > 0) {
      const downsideDev = Math.sqrt(downsideSquares.reduce((a, b) => a + b, 0) / dailyPnls.length);
      if (downsideDev > 0) sortinoAnnualised = (mean / downsideDev) * Math.sqrt(250);
    } else if (mean > 0) {
      sortinoAnnualised = 5.0;
    }
  }

  const exitReasons: Record<string, number> = {};
  for (const t of trades) exitReasons[t.reason] = (exitReasons[t.reason] || 0) + 1;

  const monteCarlo = runMonteCarloSimulation(trades, params.capital, 250);

  let strategyRejected = false;
  let rejectionReason: string | undefined;
  if (trades.length >= 4 && profitFactor < 1.0) {
    strategyRejected = true;
    rejectionReason = `Negative Edge Rejected: Profit Factor ${profitFactor.toFixed(2)} < 1.00 after Indian statutory taxes & slippage.`;
  } else if (overfittingRisk === 'HIGH') {
    strategyRejected = true;
    rejectionReason = `Overfitting Rejected: Out-of-Sample Profit Factor (${oosSim.profitFactor.toFixed(2)}) failed walk-forward stability check.`;
  }

  return {
    success: true,
    symbol: params.symbol,
    strategyId: params.strategyId,
    instrumentSegment: params.instrumentSegment,
    dataSource: feed.source,
    candleCount: candles.length,
    tradesCount: trades.length,
    netPnl: Number(netPnl.toFixed(2)),
    grossPnlTotal: Number(grossPnlTotal.toFixed(2)),
    totalStatutoryCosts: Number(totalStatutoryCosts.toFixed(2)),
    returnPct: Number(((netPnl / params.capital) * 100).toFixed(2)),
    winRatePct: Number(winRatePct.toFixed(1)),
    avgWin: Number(avgWin.toFixed(2)),
    avgLoss: Number(avgLoss.toFixed(2)),
    avgRiskRewardRealized: Number(avgRiskRewardRealized.toFixed(2)),
    profitFactor: Number(profitFactor.toFixed(2)),
    expectancyPerTrade: Number(expectancyPerTrade.toFixed(2)),
    maxDrawdownPct: Number(maxDdPct.toFixed(2)),
    recoveryFactor: Number(recoveryFactor.toFixed(2)),
    sharpeDailyAnnualised: Number(sharpeDailyAnnualised.toFixed(2)),
    sortinoAnnualised: Number(sortinoAnnualised.toFixed(2)),
    strategyRejected,
    rejectionReason,
    walkForward: {
      inSampleTrades: inSampleSim.trades.length,
      inSampleReturnPct: Number(inSampleSim.returnPct.toFixed(2)),
      inSampleProfitFactor: Number(inSampleSim.profitFactor.toFixed(2)),
      outOfSampleTrades: oosSim.trades.length,
      outOfSampleReturnPct: Number(oosSim.returnPct.toFixed(2)),
      outOfSampleProfitFactor: Number(oosSim.profitFactor.toFixed(2)),
      overfittingRisk,
      passedWalkForward,
      notes: wfNote,
    },
    monteCarlo,
    exitReasons,
    equityCurve,
    trades,
  };
}
