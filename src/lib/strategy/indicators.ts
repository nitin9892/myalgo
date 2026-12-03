import { Candle } from '../brokers/types';

// Simple Moving Average
export function calculateSMA(data: number[], period: number): number[] {
  const sma: number[] = [];
  for (let i = 0; i < data.length; i++) {
    if (i < period - 1) {
      sma.push(NaN);
    } else {
      const sum = data.slice(i - period + 1, i + 1).reduce((a, b) => a + b, 0);
      sma.push(sum / period);
    }
  }
  return sma;
}

// Exponential Moving Average
export function calculateEMA(data: number[], period: number): number[] {
  const ema: number[] = [];
  const multiplier = 2 / (period + 1);

  let initialSMA = 0;
  for (let i = 0; i < period && i < data.length; i++) {
    initialSMA += data[i];
  }
  initialSMA /= period;

  for (let i = 0; i < data.length; i++) {
    if (i < period - 1) {
      ema.push(NaN);
    } else if (i === period - 1) {
      ema.push(initialSMA);
    } else {
      const prevEMA = ema[i - 1];
      const currentEMA = (data[i] - prevEMA) * multiplier + prevEMA;
      ema.push(currentEMA);
    }
  }
  return ema;
}

// Relative Strength Index (RSI)
export function calculateRSI(closes: number[], period: number = 14): number[] {
  const rsi: number[] = [];
  const gains: number[] = [];
  const losses: number[] = [];

  for (let i = 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    gains.push(diff >= 0 ? diff : 0);
    losses.push(diff < 0 ? -diff : 0);
  }

  let avgGain = gains.slice(0, period).reduce((a, b) => a + b, 0) / period;
  let avgLoss = losses.slice(0, period).reduce((a, b) => a + b, 0) / period;

  for (let i = 0; i < period; i++) {
    rsi.push(NaN);
  }

  let rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
  rsi.push(100 - (100 / (1 + rs)));

  for (let i = period; i < gains.length; i++) {
    avgGain = (avgGain * (period - 1) + gains[i]) / period;
    avgLoss = (avgLoss * (period - 1) + losses[i]) / period;
    rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
    rsi.push(100 - (100 / (1 + rs)));
  }

  return rsi;
}

// Supertrend Indicator
export interface SupertrendResult {
  trend: 'BULLISH' | 'BEARISH';
  upperBand: number;
  lowerBand: number;
  value: number;
}

export function calculateSupertrend(candles: Candle[], period: number = 10, multiplier: number = 3): SupertrendResult {
  if (candles.length < period) {
    return { trend: 'BULLISH', upperBand: 0, lowerBand: 0, value: candles[candles.length - 1]?.close || 0 };
  }

  // Simplified calculation for the latest state
  const lastCandle = candles[candles.length - 1];
  const tr = lastCandle.high - lastCandle.low;
  const hl2 = (lastCandle.high + lastCandle.low) / 2;
  const upperBand = hl2 + multiplier * tr;
  const lowerBand = hl2 - multiplier * tr;

  const trend = lastCandle.close > hl2 ? 'BULLISH' : 'BEARISH';
  return {
    trend,
    upperBand,
    lowerBand,
    value: trend === 'BULLISH' ? lowerBand : upperBand,
  };
}

// Average True Range (ATR) - supports Wilder (default) or Exponential (cTrader EMA ATR)
export function calculateATR(
  candles: Candle[],
  period: number = 14,
  type: 'wilder' | 'ema' = 'wilder'
): number[] {
  if (candles.length < 2) return candles.map(() => 0);

  const tr: number[] = [candles[0].high - candles[0].low];
  for (let i = 1; i < candles.length; i++) {
    const high = candles[i].high;
    const low = candles[i].low;
    const prevClose = candles[i - 1].close;
    const currentTR = Math.max(
      high - low,
      Math.abs(high - prevClose),
      Math.abs(low - prevClose)
    );
    tr.push(currentTR);
  }

  if (type === 'ema') {
    return calculateEMA(tr, period);
  }

  const atr: number[] = [];
  let sum = 0;
  for (let i = 0; i < tr.length; i++) {
    if (i < period - 1) {
      sum += tr[i];
      atr.push(NaN);
    } else if (i === period - 1) {
      sum += tr[i];
      atr.push(sum / period);
    } else {
      const prevATR = atr[i - 1];
      const currentATR = (prevATR * (period - 1) + tr[i]) / period;
      atr.push(currentATR);
    }
  }
  return atr;
}

// Average Directional Index (ADX) & Directional Movement (+DI, -DI)
export function calculateADX(candles: Candle[], period: number = 14): {
  adx: number[];
  plusDI: number[];
  minusDI: number[];
} {
  const n = candles.length;
  if (n < period * 2) {
    const empty = candles.map(() => NaN);
    return { adx: empty, plusDI: empty, minusDI: empty };
  }

  const tr: number[] = [0];
  const plusDM: number[] = [0];
  const minusDM: number[] = [0];

  for (let i = 1; i < n; i++) {
    const high = candles[i].high;
    const low = candles[i].low;
    const prevHigh = candles[i - 1].high;
    const prevLow = candles[i - 1].low;
    const prevClose = candles[i - 1].close;

    const currentTR = Math.max(
      high - low,
      Math.abs(high - prevClose),
      Math.abs(low - prevClose)
    );
    tr.push(currentTR);

    const upMove = high - prevHigh;
    const downMove = prevLow - low;

    if (upMove > downMove && upMove > 0) {
      plusDM.push(upMove);
    } else {
      plusDM.push(0);
    }

    if (downMove > upMove && downMove > 0) {
      minusDM.push(downMove);
    } else {
      minusDM.push(0);
    }
  }

  // Smooth TR, +DM, -DM using Wilder's smoothing
  let smoothTR = tr.slice(1, period + 1).reduce((a, b) => a + b, 0);
  let smoothPlusDM = plusDM.slice(1, period + 1).reduce((a, b) => a + b, 0);
  let smoothMinusDM = minusDM.slice(1, period + 1).reduce((a, b) => a + b, 0);

  const plusDI: number[] = new Array(period).fill(NaN);
  const minusDI: number[] = new Array(period).fill(NaN);
  const dx: number[] = new Array(period).fill(NaN);

  plusDI.push((smoothPlusDM / smoothTR) * 100);
  minusDI.push((smoothMinusDM / smoothTR) * 100);
  let diSum = plusDI[period] + minusDI[period];
  let diDiff = Math.abs(plusDI[period] - minusDI[period]);
  dx.push(diSum === 0 ? 0 : (diDiff / diSum) * 100);

  for (let i = period + 1; i < n; i++) {
    smoothTR = smoothTR - (smoothTR / period) + tr[i];
    smoothPlusDM = smoothPlusDM - (smoothPlusDM / period) + plusDM[i];
    smoothMinusDM = smoothMinusDM - (smoothMinusDM / period) + minusDM[i];

    const currentPDI = smoothTR === 0 ? 0 : (smoothPlusDM / smoothTR) * 100;
    const currentMDI = smoothTR === 0 ? 0 : (smoothMinusDM / smoothTR) * 100;
    plusDI.push(currentPDI);
    minusDI.push(currentMDI);

    const sumDI = currentPDI + currentMDI;
    const diffDI = Math.abs(currentPDI - currentMDI);
    dx.push(sumDI === 0 ? 0 : (diffDI / sumDI) * 100);
  }

  // Calculate ADX from DX
  const adx: number[] = new Array(period * 2 - 1).fill(NaN);
  let sumDX = dx.slice(period, period * 2).reduce((a, b) => a + b, 0);
  adx.push(sumDX / period);

  for (let i = period * 2; i < n; i++) {
    const prevADX = adx[adx.length - 1];
    const currentADX = (prevADX * (period - 1) + dx[i]) / period;
    adx.push(currentADX);
  }

  return { adx, plusDI, minusDI };
}

// MACD (12, 26, 9)
export function calculateMACD(
  closes: number[],
  fastPeriod: number = 12,
  slowPeriod: number = 26,
  signalPeriod: number = 9
): { macdLine: number[]; signalLine: number[]; histogram: number[] } {
  const fast = calculateEMA(closes, fastPeriod);
  const slow = calculateEMA(closes, slowPeriod);
  const macdLine = closes.map((_, i) =>
    Number.isFinite(fast[i]) && Number.isFinite(slow[i]) ? fast[i] - slow[i] : NaN
  );

  const validStart = macdLine.findIndex((v) => Number.isFinite(v));
  const signalLine: number[] = new Array(closes.length).fill(NaN);
  if (validStart !== -1 && closes.length - validStart >= signalPeriod) {
    const validSlice = macdLine.slice(validStart);
    const sigEma = calculateEMA(validSlice, signalPeriod);
    for (let i = 0; i < sigEma.length; i++) {
      signalLine[validStart + i] = sigEma[i];
    }
  }

  const histogram = macdLine.map((m, i) =>
    Number.isFinite(m) && Number.isFinite(signalLine[i]) ? m - signalLine[i] : NaN
  );
  return { macdLine, signalLine, histogram };
}

// Bollinger Bands (20, 2.0)
export function calculateBollingerBands(
  closes: number[],
  period: number = 20,
  stdDevMult: number = 2.0
): { upper: number[]; middle: number[]; lower: number[]; widthPct: number[]; percentB: number[] } {
  const middle = calculateSMA(closes, period);
  const upper: number[] = new Array(closes.length).fill(NaN);
  const lower: number[] = new Array(closes.length).fill(NaN);
  const widthPct: number[] = new Array(closes.length).fill(NaN);
  const percentB: number[] = new Array(closes.length).fill(NaN);

  for (let i = period - 1; i < closes.length; i++) {
    const win = closes.slice(i - period + 1, i + 1);
    const mean = middle[i];
    const variance = win.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / period;
    const sd = Math.sqrt(variance);
    upper[i] = mean + stdDevMult * sd;
    lower[i] = mean - stdDevMult * sd;
    widthPct[i] = mean > 0 ? ((upper[i] - lower[i]) / mean) * 100 : 0;
    const bandSpan = upper[i] - lower[i];
    percentB[i] = bandSpan > 0 ? (closes[i] - lower[i]) / bandSpan : 0.5;
  }

  return { upper, middle, lower, widthPct, percentB };
}

// Rolling ATR Supertrend Series
export function calculateSupertrendSeries(
  candles: Candle[],
  period: number = 10,
  multiplier: number = 3.0
): { trend: ('BULLISH' | 'BEARISH')[]; supertrend: number[] } {
  const n = candles.length;
  const atrSeries = calculateATR(candles, period, 'wilder');
  const trend: ('BULLISH' | 'BEARISH')[] = new Array(n).fill('BULLISH');
  const supertrend: number[] = new Array(n).fill(NaN);
  const upperBand: number[] = new Array(n).fill(NaN);
  const lowerBand: number[] = new Array(n).fill(NaN);

  for (let i = 0; i < n; i++) {
    const a = atrSeries[i];
    if (!Number.isFinite(a) || a <= 0) continue;
    const hl2 = (candles[i].high + candles[i].low) / 2;
    const basicUpper = hl2 + multiplier * a;
    const basicLower = hl2 - multiplier * a;

    if (i === 0 || !Number.isFinite(upperBand[i - 1])) {
      upperBand[i] = basicUpper;
      lowerBand[i] = basicLower;
      trend[i] = candles[i].close >= hl2 ? 'BULLISH' : 'BEARISH';
      supertrend[i] = trend[i] === 'BULLISH' ? lowerBand[i] : upperBand[i];
      continue;
    }

    upperBand[i] =
      basicUpper < upperBand[i - 1] || candles[i - 1].close > upperBand[i - 1]
        ? basicUpper
        : upperBand[i - 1];
    lowerBand[i] =
      basicLower > lowerBand[i - 1] || candles[i - 1].close < lowerBand[i - 1]
        ? basicLower
        : lowerBand[i - 1];

    const prevTrend = trend[i - 1];
    if (prevTrend === 'BULLISH') {
      trend[i] = candles[i].close < lowerBand[i] ? 'BEARISH' : 'BULLISH';
    } else {
      trend[i] = candles[i].close > upperBand[i] ? 'BULLISH' : 'BEARISH';
    }
    supertrend[i] = trend[i] === 'BULLISH' ? lowerBand[i] : upperBand[i];
  }

  return { trend, supertrend };
}

// Classic Floor Pivot Points
export function calculatePivotPoints(prevHigh: number, prevLow: number, prevClose: number) {
  const pivot = (prevHigh + prevLow + prevClose) / 3;
  const r1 = 2 * pivot - prevLow;
  const s1 = 2 * pivot - prevHigh;
  const r2 = pivot + (prevHigh - prevLow);
  const s2 = pivot - (prevHigh - prevLow);
  return {
    pivot: Number(pivot.toFixed(2)),
    r1: Number(r1.toFixed(2)),
    r2: Number(r2.toFixed(2)),
    s1: Number(s1.toFixed(2)),
    s2: Number(s2.toFixed(2)),
  };
}

// Fibonacci Swing Retracements
export function calculateFibonacciLevels(candles: Candle[]) {
  if (candles.length === 0) {
    return { swingHigh: 0, swingLow: 0, level382: 0, level500: 0, level618: 0 };
  }
  const swingHigh = Math.max(...candles.map((c) => c.high));
  const swingLow = Math.min(...candles.map((c) => c.low));
  const span = swingHigh - swingLow;
  return {
    swingHigh: Number(swingHigh.toFixed(2)),
    swingLow: Number(swingLow.toFixed(2)),
    level382: Number((swingHigh - 0.382 * span).toFixed(2)),
    level500: Number((swingHigh - 0.5 * span).toFixed(2)),
    level618: Number((swingHigh - 0.618 * span).toFixed(2)),
  };
}

// Price-by-Volume Profile (POC & Value Area)
export function calculateVolumeProfile(candles: Candle[], bins: number = 12) {
  if (candles.length === 0) {
    return { pocPrice: 0, valueAreaHigh: 0, valueAreaLow: 0 };
  }
  const minPx = Math.min(...candles.map((c) => c.low));
  const maxPx = Math.max(...candles.map((c) => c.high));
  const range = maxPx - minPx || 1;
  const binSize = range / bins;
  const volBins = new Array(bins).fill(0);

  for (const c of candles) {
    const mid = (c.high + c.low + c.close) / 3;
    const bIdx = Math.min(bins - 1, Math.max(0, Math.floor((mid - minPx) / binSize)));
    volBins[bIdx] += c.volume > 0 ? c.volume : 1;
  }

  let pocIdx = 0;
  let maxVol = -1;
  for (let i = 0; i < bins; i++) {
    if (volBins[i] > maxVol) {
      maxVol = volBins[i];
      pocIdx = i;
    }
  }
  const pocPrice = Number((minPx + (pocIdx + 0.5) * binSize).toFixed(2));
  const valueAreaLow = Number((minPx + Math.max(0, pocIdx - 2) * binSize).toFixed(2));
  const valueAreaHigh = Number((minPx + Math.min(bins, pocIdx + 3) * binSize).toFixed(2));
  return { pocPrice, valueAreaHigh, valueAreaLow };
}
