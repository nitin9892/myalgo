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
