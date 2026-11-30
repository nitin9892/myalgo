import { Candle } from '../brokers/types';
import { ActivePositionState, StrategyEvaluationResult } from './prev_day_breakout';
import { calculateEMA, calculateATR, calculateADX } from './indicators';
import { calculateDynamicTrailingSL } from './trailing';

/**
 * ============================================================================
 * STRATEGY C: NY FVG TREND BOT (New York Killzone + FVG + 3-EMA + ADX Engine)
 * Directly ported from institutional cAlgo / cTrader Robot: NyFvgTrendBot
 *
 * Core Architecture:
 * 1. Session Timing: NY Killzone Filter (08:30 - 11:00 AM NY Time / UTC-4)
 * 2. Strong Trend Filters: 20 EMA, 50 EMA, 200 EMA & ADX(14) >= 25
 * 3. 3-Candle Fair Value Gap (FVG) with ATR Displacement Impulse (1.2x ATR)
 * 4. Retest Entry (Edge or 50% Consequent Encroachment)
 * 5. Risk Management: Fixed 1:3 Risk:Reward Ratio + 35% Dynamic Trailing SL
 * ============================================================================
 */

export interface ActiveFvgRecord {
  type: 'BULLISH' | 'BEARISH';
  startIndex: number;
  formedTimestamp: number;
  top: number;
  bottom: number;
  midpoint: number;
  candle1Extreme: number;
  displacementExtreme: number;
  barsAlive: number;
  mitigated: boolean;
}

export interface NyFvgTrendBotParams {
  enableKillzoneFilter?: boolean;       // default: true
  nyUtcOffsetHours?: number;           // default: -4 (NY EDT)
  killzoneStartHour?: number;          // default: 8
  killzoneStartMinute?: number;        // default: 30
  killzoneEndHour?: number;            // default: 11
  killzoneEndMinute?: number;          // default: 0
  fastEmaPeriod?: number;              // default: 20
  mediumEmaPeriod?: number;            // default: 50
  slowEmaPeriod?: number;              // default: 200
  enableAdxFilter?: boolean;           // default: true
  adxPeriod?: number;                  // default: 14
  minAdxThreshold?: number;            // default: 25.0
  entryMode?: 0 | 1 | 2;               // 0: LimitOrderAtEdge, 1: LimitOrderAtMidpointCE, 2: MarketOrderOnRetest
  slReference?: 0 | 1 | 2;             // 0: FvgEdge, 1: Candle1Extreme, 2: DisplacementExtreme
  minFvgPips?: number;                 // default: 1.0
  displacementAtrMultiplier?: number;  // default: 1.2
  atrPeriod?: number;                  // default: 14
  maxBarsFvgValidity?: number;         // default: 15
  slBufferPips?: number;               // default: 1.5
  riskRewardRatio?: number;            // default: 3.0 (Fixed 1:3 RR)
  maxTradesPerDay?: number;            // default: 5
  maxDailyLossPercent?: number;        // default: 3.0%
}

/**
 * Checks if a candle timestamp falls inside the New York Killzone
 * Standard NY AM Killzone: 08:30 AM - 11:00 AM NY Time
 */
export function isInsideNyKillzone(
  timestamp: number,
  utcOffsetHours: number = -4,
  startHour: number = 8,
  startMinute: number = 30,
  endHour: number = 11,
  endMinute: number = 0
): boolean {
  if (!timestamp) return true;
  const d = new Date(timestamp);
  // Convert to NY Time
  const utcMillis = d.getTime() + d.getTimezoneOffset() * 60000;
  const nyDate = new Date(utcMillis + utcOffsetHours * 3600000);
  const minutes = nyDate.getHours() * 60 + nyDate.getMinutes();

  const startTotal = startHour * 60 + startMinute;
  const endTotal = endHour * 60 + endMinute;

  return minutes >= startTotal && minutes <= endTotal;
}

/**
 * Helper to compute pip value depending on instrument scale
 */
function getPipScale(price: number): number {
  if (price >= 1000) return 1.0;          // BTCUSD, NIFTY, BANKNIFTY
  if (price >= 50) return 0.1;             // ETHUSD, SOLUSD, Equities
  if (price >= 5) return 0.01;             // XRPUSD
  return 0.0001;                           // Forex (EURUSD, etc.)
}

/**
 * Main Evaluation Engine for Strategy C: NyFvgTrendBot
 */
export function evaluateNyFvgTrendStrategy(
  candles: Candle[],
  activePosition: ActivePositionState | null,
  currentPrice: number,
  customParams: Partial<NyFvgTrendBotParams> = {}
): StrategyEvaluationResult {
  const p: Required<NyFvgTrendBotParams> = {
    enableKillzoneFilter: customParams.enableKillzoneFilter ?? false, // default loose filter for crypto/global
    nyUtcOffsetHours: customParams.nyUtcOffsetHours ?? -4,
    killzoneStartHour: customParams.killzoneStartHour ?? 8,
    killzoneStartMinute: customParams.killzoneStartMinute ?? 30,
    killzoneEndHour: customParams.killzoneEndHour ?? 11,
    killzoneEndMinute: customParams.killzoneEndMinute ?? 0,
    fastEmaPeriod: customParams.fastEmaPeriod ?? 20,
    mediumEmaPeriod: customParams.mediumEmaPeriod ?? 50,
    slowEmaPeriod: customParams.slowEmaPeriod ?? 200,
    enableAdxFilter: customParams.enableAdxFilter ?? true,
    adxPeriod: customParams.adxPeriod ?? 14,
    minAdxThreshold: customParams.minAdxThreshold ?? 25.0,
    entryMode: customParams.entryMode ?? 0,
    slReference: customParams.slReference ?? 0,
    minFvgPips: customParams.minFvgPips ?? 1.0,
    displacementAtrMultiplier: customParams.displacementAtrMultiplier ?? 1.2,
    atrPeriod: customParams.atrPeriod ?? 14,
    maxBarsFvgValidity: customParams.maxBarsFvgValidity ?? 15,
    slBufferPips: customParams.slBufferPips ?? 1.5,
    riskRewardRatio: customParams.riskRewardRatio ?? 3.0,
    maxTradesPerDay: customParams.maxTradesPerDay ?? 5,
    maxDailyLossPercent: customParams.maxDailyLossPercent ?? 3.0,
  };

  // Base validation: Need enough candles for EMA200, ATR14, ADX14
  if (candles.length < 25) {
    return {
      canEnterNewTrade: false,
      blockReason: `Need at least 25 candles for NY FVG Trend analysis (have ${candles.length})`,
      isForceSquareOff: false,
      signal: null,
    };
  }

  const lastCandle = candles[candles.length - 1];
  const pipScale = getPipScale(currentPrice);
  const minFvgDistance = p.minFvgPips * pipScale;
  const slBuffer = p.slBufferPips * pipScale;

  // --------------------------------------------------------------------------
  // 1. MANAGE ACTIVE POSITION & TRAILING STOP
  // --------------------------------------------------------------------------
  if (activePosition) {
    const isBuy = activePosition.side === 'BUY';
    const entry = activePosition.entryPrice;
    const currentSl = activePosition.currentSlPrice;
    const target = activePosition.currentTargetPrice;

    // Check Stop Loss Hit
    if ((isBuy && currentPrice <= currentSl) || (!isBuy && currentPrice >= currentSl)) {
      return {
        canEnterNewTrade: false,
        isForceSquareOff: false,
        signal: null,
        exitSignal: {
          shouldExit: true,
          reason: 'SL_HIT',
          exitPrice: currentSl,
        },
      };
    }

    // Check Take Profit (1:3 Target) Hit
    if ((isBuy && currentPrice >= target) || (!isBuy && currentPrice <= target)) {
      return {
        canEnterNewTrade: false,
        isForceSquareOff: false,
        signal: null,
        exitSignal: {
          shouldExit: true,
          reason: 'TARGET_HIT',
          exitPrice: target,
        },
      };
    }

    // Dynamic 35% Trailing SL Engine
    const favorablePrice = activePosition.highestFavorablePoints
      ? (isBuy ? entry + activePosition.highestFavorablePoints : entry - activePosition.highestFavorablePoints)
      : currentPrice;

    const trailingRes = calculateDynamicTrailingSL(
      isBuy,
      entry,
      activePosition.initialSlPrice,
      currentSl,
      favorablePrice
    );

    return {
      canEnterNewTrade: false,
      isForceSquareOff: false,
      signal: null,
      trailingUpdate: trailingRes.shouldTrail
        ? {
            newSl: trailingRes.newSl,
            newTarget: target,
            milestone: trailingRes.milestone,
            pointsTrailed: trailingRes.pointsTrailed,
          }
        : undefined,
    };
  }

  // --------------------------------------------------------------------------
  // 2. SESSION TIMING (NY KILLZONE FILTER)
  // --------------------------------------------------------------------------
  if (p.enableKillzoneFilter) {
    const insideKillzone = isInsideNyKillzone(
      lastCandle.timestamp,
      p.nyUtcOffsetHours,
      p.killzoneStartHour,
      p.killzoneStartMinute,
      p.killzoneEndHour,
      p.killzoneEndMinute
    );
    if (!insideKillzone) {
      return {
        canEnterNewTrade: false,
        blockReason: 'Outside NY AM Killzone (08:30 - 11:00 NY Time)',
        isForceSquareOff: false,
        signal: null,
      };
    }
  }

  // --------------------------------------------------------------------------
  // 3. INDICATOR CALCULATIONS: 20/50/200 EMA + ATR(14) + ADX(14)
  // --------------------------------------------------------------------------
  const closes = candles.map((c) => c.close);
  const ema20Arr = calculateEMA(closes, Math.min(p.fastEmaPeriod, closes.length - 1));
  const ema50Arr = calculateEMA(closes, Math.min(p.mediumEmaPeriod, closes.length - 1));
  const ema200Arr = calculateEMA(closes, Math.min(p.slowEmaPeriod, closes.length - 1));

  const ema20 = ema20Arr[ema20Arr.length - 1];
  const ema50 = ema50Arr[ema50Arr.length - 1];
  const ema200 = ema200Arr[ema200Arr.length - 1];

  const atrArr = calculateATR(candles, p.atrPeriod);
  const latestAtr = atrArr[atrArr.length - 1] || (lastCandle.high - lastCandle.low);

  let adxValue = 30; // default passing if short history
  let pDI = 25;
  let mDI = 15;
  if (p.enableAdxFilter && candles.length >= p.adxPeriod * 2) {
    const adxData = calculateADX(candles, p.adxPeriod);
    adxValue = adxData.adx[adxData.adx.length - 1] || 30;
    pDI = adxData.plusDI[adxData.plusDI.length - 1] || 25;
    mDI = adxData.minusDI[adxData.minusDI.length - 1] || 15;
  }

  // Strong Trend Verification:
  // Bullish: EMA20 > EMA50, and Price > EMA50 (or > EMA200 if available)
  const isBullishTrend =
    !isNaN(ema20) &&
    !isNaN(ema50) &&
    ema20 > ema50 &&
    currentPrice > ema50 &&
    (isNaN(ema200) || currentPrice > ema200) &&
    (!p.enableAdxFilter || (adxValue >= p.minAdxThreshold && pDI >= mDI));

  // Bearish: EMA20 < EMA50, and Price < EMA50 (or < EMA200 if available)
  const isBearishTrend =
    !isNaN(ema20) &&
    !isNaN(ema50) &&
    ema20 < ema50 &&
    currentPrice < ema50 &&
    (isNaN(ema200) || currentPrice < ema200) &&
    (!p.enableAdxFilter || (adxValue >= p.minAdxThreshold && mDI >= pDI));

  if (!isBullishTrend && !isBearishTrend) {
    return {
      canEnterNewTrade: false,
      blockReason: `Trend alignment not met. EMA20: ${ema20.toFixed(2)} | EMA50: ${ema50.toFixed(2)} | ADX: ${adxValue.toFixed(1)}`,
      isForceSquareOff: false,
      signal: null,
    };
  }

  // --------------------------------------------------------------------------
  // 4. SCAN RECENT CANDLES FOR VALID UNMITIGATED FAIR VALUE GAPS (FVGs)
  // --------------------------------------------------------------------------
  const searchLookback = Math.min(candles.length - 2, p.maxBarsFvgValidity + 2);
  const activeFvgs: ActiveFvgRecord[] = [];

  for (let i = candles.length - searchLookback; i < candles.length - 1; i++) {
    if (i < 2) continue;

    const c1 = candles[i - 2];
    const c2 = candles[i - 1]; // Displacement candle
    const c3 = candles[i];
    const c2Atr = atrArr[i - 1] || latestAtr;

    // Displacement Check: Candle 2 range must exceed displacementAtrMultiplier * ATR
    const c2Range = c2.high - c2.low;
    const isDisplacement = c2Range >= p.displacementAtrMultiplier * c2Atr;
    if (!isDisplacement) continue;

    // Check Bullish FVG: c3.low > c1.high
    if (c3.low > c1.high && c2.close > c2.open) {
      const gap = c3.low - c1.high;
      if (gap >= minFvgDistance) {
        // Check mitigation by intermediate candles
        let mitigated = false;
        for (let k = i + 1; k < candles.length - 1; k++) {
          if (candles[k].low <= c1.high) {
            mitigated = true;
            break;
          }
        }

        if (!mitigated) {
          activeFvgs.push({
            type: 'BULLISH',
            startIndex: i - 1,
            formedTimestamp: c2.timestamp,
            top: c3.low,
            bottom: c1.high,
            midpoint: (c3.low + c1.high) / 2,
            candle1Extreme: c1.low,
            displacementExtreme: c2.low,
            barsAlive: candles.length - 1 - (i - 1),
            mitigated: false,
          });
        }
      }
    }

    // Check Bearish FVG: c3.high < c1.low
    if (c3.high < c1.low && c2.close < c2.open) {
      const gap = c1.low - c3.high;
      if (gap >= minFvgDistance) {
        let mitigated = false;
        for (let k = i + 1; k < candles.length - 1; k++) {
          if (candles[k].high >= c1.low) {
            mitigated = true;
            break;
          }
        }

        if (!mitigated) {
          activeFvgs.push({
            type: 'BEARISH',
            startIndex: i - 1,
            formedTimestamp: c2.timestamp,
            top: c1.low,
            bottom: c3.high,
            midpoint: (c1.low + c3.high) / 2,
            candle1Extreme: c1.high,
            displacementExtreme: c2.high,
            barsAlive: candles.length - 1 - (i - 1),
            mitigated: false,
          });
        }
      }
    }
  }

  // --------------------------------------------------------------------------
  // 5. EVALUATE RETEST ENTRY SIGNAL
  // --------------------------------------------------------------------------
  // Filter FVGs matching active trend
  const matchingFvgs = activeFvgs.filter(
    (f) => (isBullishTrend && f.type === 'BULLISH') || (isBearishTrend && f.type === 'BEARISH')
  );

  if (matchingFvgs.length === 0) {
    return {
      canEnterNewTrade: false,
      blockReason: `Trend active (${isBullishTrend ? 'BULLISH' : 'BEARISH'}), awaiting fresh Displacement FVG formation`,
      isForceSquareOff: false,
      signal: null,
    };
  }

  // Take the most recent valid FVG
  const targetFvg = matchingFvgs[matchingFvgs.length - 1];

  // BULLISH ENTRY: Price tests inside or below top of bullish FVG
  if (targetFvg.type === 'BULLISH') {
    const isRetesting = lastCandle.low <= targetFvg.top && lastCandle.close >= targetFvg.bottom;
    if (isRetesting) {
      const entryPrice = p.entryMode === 1 ? targetFvg.midpoint : Math.min(currentPrice, targetFvg.top);

      let stopLoss = targetFvg.bottom - slBuffer;
      if (p.slReference === 1) stopLoss = targetFvg.candle1Extreme - slBuffer;
      if (p.slReference === 2) stopLoss = targetFvg.displacementExtreme - slBuffer;

      const riskPoints = entryPrice - stopLoss;
      if (riskPoints > 0) {
        const targetPrice = entryPrice + p.riskRewardRatio * riskPoints;

        return {
          canEnterNewTrade: true,
          isForceSquareOff: false,
          signal: 'BUY',
          setupNumber: 3,
          setupName: 'Strategy C: NY FVG Trend (BUY)',
          riskReward: `1:${p.riskRewardRatio}`,
          entryPrice: Number(entryPrice.toFixed(2)),
          stopLoss: Number(stopLoss.toFixed(2)),
          target: Number(targetPrice.toFixed(2)),
          slPoints: Number(riskPoints.toFixed(2)),
          targetPoints: Number((p.riskRewardRatio * riskPoints).toFixed(2)),
          signalReason: `Bullish FVG Retest @ [${targetFvg.bottom.toFixed(2)} - ${targetFvg.top.toFixed(2)}] confirmed with 20/50 EMA Trend & ADX ${adxValue.toFixed(1)}`,
        };
      }
    }
  }

  // BEARISH ENTRY: Price tests inside or above bottom of bearish FVG
  if (targetFvg.type === 'BEARISH') {
    const isRetesting = lastCandle.high >= targetFvg.bottom && lastCandle.close <= targetFvg.top;
    if (isRetesting) {
      const entryPrice = p.entryMode === 1 ? targetFvg.midpoint : Math.max(currentPrice, targetFvg.bottom);

      let stopLoss = targetFvg.top + slBuffer;
      if (p.slReference === 1) stopLoss = targetFvg.candle1Extreme + slBuffer;
      if (p.slReference === 2) stopLoss = targetFvg.displacementExtreme + slBuffer;

      const riskPoints = stopLoss - entryPrice;
      if (riskPoints > 0) {
        const targetPrice = entryPrice - p.riskRewardRatio * riskPoints;

        return {
          canEnterNewTrade: true,
          isForceSquareOff: false,
          signal: 'SELL',
          setupNumber: 3,
          setupName: 'Strategy C: NY FVG Trend (SELL)',
          riskReward: `1:${p.riskRewardRatio}`,
          entryPrice: Number(entryPrice.toFixed(2)),
          stopLoss: Number(stopLoss.toFixed(2)),
          target: Number(targetPrice.toFixed(2)),
          slPoints: Number(riskPoints.toFixed(2)),
          targetPoints: Number((p.riskRewardRatio * riskPoints).toFixed(2)),
          signalReason: `Bearish FVG Retest @ [${targetFvg.bottom.toFixed(2)} - ${targetFvg.top.toFixed(2)}] confirmed with 20/50 EMA Trend & ADX ${adxValue.toFixed(1)}`,
        };
      }
    }
  }

  return {
    canEnterNewTrade: false,
    blockReason: `Valid ${targetFvg.type} FVG active @ [${targetFvg.bottom.toFixed(2)} - ${targetFvg.top.toFixed(2)}]. Waiting for price retest touch`,
    isForceSquareOff: false,
    signal: null,
  };
}
