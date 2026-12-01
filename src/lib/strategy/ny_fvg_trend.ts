import { Candle } from '../brokers/types';
import { ActivePositionState, StrategyEvaluationResult } from './prev_day_breakout';
import { calculateEMA, calculateATR, calculateADX } from './indicators';
import { calculateDynamicTrailingSL } from './trailing';

/**
 * ============================================================================
 * STRATEGY C: NY FVG TREND BOT (cAlgo.Robots.NyFvgTrendBot)
 * 1:1 TypeScript Port of the Official C# cTrader NyFvgTrendBot
 *
 * Core Architecture:
 * 1. Session & Timing (NY Killzone): 08:30 - 11:00 NY Time (UTC Offset = -4)
 * 2. Strong Trend Filters ("Trending Hard"):
 *    - 20 / 50 / 200 EMA Fan Alignment (Close > EMA20 > EMA50 > EMA200)
 *    - ADX(14) >= 25.0 with +DI > -DI (Bullish) or -DI > +DI (Bearish)
 *    - HTF Trend Filter (Minute5 / 5x Resampled: EMA20 vs EMA50)
 * 3. Fair Value Gap (FVG) Strategy:
 *    - 3-Candle FVG with Displacement Body >= 1.2 * EMA-ATR(14)
 *    - Valid unmitigated/unexpired FVG queue (MaxBarsFvgValidity = 15)
 *    - LimitOrderAtEdge / LimitOrderAtMidpointCE / MarketOrderOnRetest
 *    - SL Anchor: FvgEdge / Candle1Extreme / DisplacementExtreme + SlBuffer
 * 4. Risk & Trade Management:
 *    - Fixed 1:3 Risk:Reward Ratio (TakeProfit = Entry +/- 3 * SL Distance)
 *    - Max 5 Trades/Day, Max 3% Daily Loss Circuit Breaker
 *    - Universal Dynamic Trailing SL (+35% SL trail at every +100% 1R move)
 * ============================================================================
 */

export enum EntryTriggerType {
  LimitOrderAtEdge = 0,
  LimitOrderAtMidpointCE = 1,
  MarketOrderOnRetest = 2,
}

export enum StopLossReference {
  FvgEdge = 0,
  Candle1Extreme = 1,
  DisplacementExtreme = 2,
}

export interface ActiveFvgRecord {
  id: number;
  type: 'BULLISH' | 'BEARISH';
  creationBarIndex: number;
  creationTimestamp: number;
  topPrice: number;
  bottomPrice: number;
  consequentEncroachment: number;
  stopLossPrice: number;
  entryPrice: number;
  takeProfitPrice: number;
  candle1Extreme: number;
  displacementExtreme: number;
}

export interface NyFvgTrendBotParams {
  // 1. Session & Timing (NY Killzone)
  enableKillzoneFilter?: boolean;      // default: true
  nyUtcOffsetHours?: number;           // default: -4 (NY Summer EDT)
  killzoneStartHour?: number;          // default: 8
  killzoneStartMinute?: number;        // default: 30
  killzoneEndHour?: number;            // default: 11
  killzoneEndMinute?: number;          // default: 0
  cancelOrdersAtSessionEnd?: boolean;  // default: true

  // 2. Strong Trend Filters
  fastEmaPeriod?: number;              // default: 20
  mediumEmaPeriod?: number;            // default: 50
  slowEmaPeriod?: number;              // default: 200
  enableAdxFilter?: boolean;           // default: true
  adxPeriod?: number;                  // default: 14
  minAdxThreshold?: number;            // default: 25.0
  enableHtfTrendFilter?: boolean;      // default: true
  htfFastEmaPeriod?: number;           // default: 20
  htfSlowEmaPeriod?: number;           // default: 50
  htfCandles?: Candle[];               // optional pre-fetched HTF candles

  // 3. Fair Value Gap (FVG) Strategy
  entryMode?: EntryTriggerType | 0 | 1 | 2;       // default: LimitOrderAtEdge (0)
  slReference?: StopLossReference | 0 | 1 | 2;    // default: FvgEdge (0)
  minFvgPips?: number;                 // default: 1.0
  displacementAtrMultiplier?: number;  // default: 1.2
  atrPeriod?: number;                  // default: 14
  maxBarsFvgValidity?: number;         // default: 15
  slBufferPips?: number;               // default: 1.5

  // 4. Risk & Trade Management
  riskPercentage?: number;             // default: 1.0
  riskRewardRatio?: number;            // default: 3.0
  maxOpenPositions?: number;           // default: 1
  maxDailyLossPercent?: number;        // default: 3.0
  maxTradesPerDay?: number;            // default: 5
}

const DEFAULT_PARAMS: Required<Omit<NyFvgTrendBotParams, 'htfCandles'>> = {
  enableKillzoneFilter: true,
  nyUtcOffsetHours: -4,
  killzoneStartHour: 8,
  killzoneStartMinute: 30,
  killzoneEndHour: 11,
  killzoneEndMinute: 0,
  cancelOrdersAtSessionEnd: true,
  fastEmaPeriod: 20,
  mediumEmaPeriod: 50,
  slowEmaPeriod: 200,
  enableAdxFilter: true,
  adxPeriod: 14,
  minAdxThreshold: 25.0,
  enableHtfTrendFilter: true,
  htfFastEmaPeriod: 20,
  htfSlowEmaPeriod: 50,
  entryMode: EntryTriggerType.LimitOrderAtEdge,
  slReference: StopLossReference.FvgEdge,
  minFvgPips: 1.0,
  displacementAtrMultiplier: 1.2,
  atrPeriod: 14,
  maxBarsFvgValidity: 15,
  slBufferPips: 1.5,
  riskPercentage: 1.0,
  riskRewardRatio: 3.0,
  maxOpenPositions: 1,
  maxDailyLossPercent: 3.0,
  maxTradesPerDay: 5,
};

/**
 * Translates UTC timestamp to New York time (timezone-independent using UTC accessors)
 * and checks whether it falls inside the NY Killzone window (08:30 - 11:00).
 */
export function isInsideNyKillzone(
  serverTimeUtcMs: number,
  utcOffsetHours: number = -4,
  startHour: number = 8,
  startMinute: number = 30,
  endHour: number = 11,
  endMinute: number = 0
): boolean {
  if (!serverTimeUtcMs) return true;
  const nyDate = new Date(serverTimeUtcMs + utcOffsetHours * 3600 * 1000);
  const currentTotalMins = nyDate.getUTCHours() * 60 + nyDate.getUTCMinutes();
  const startTotalMins = startHour * 60 + startMinute;
  const endTotalMins = endHour * 60 + endMinute;

  if (startTotalMins <= endTotalMins) {
    return currentTotalMins >= startTotalMins && currentTotalMins <= endTotalMins;
  }
  return currentTotalMins >= startTotalMins || currentTotalMins <= endTotalMins;
}

/**
 * Infers instrument PipSize equivalent across Crypto, Indices, Gold, and Forex.
 */
export function getPipScale(price: number): number {
  if (price >= 1000) return 1.0;   // BTCUSD, NAS100, US30, NIFTY
  if (price >= 50) return 0.1;     // ETHUSD, SOLUSD, XAUUSD
  if (price >= 5) return 0.01;     // XRPUSD, USDJPY
  return 0.0001;                   // EURUSD, GBPUSD
}

/**
 * Resamples base candles into HTF candles (default 5x bar grouping, e.g., 1m -> 5m).
 */
export function resampleToHtfCandles(candles: Candle[], targetMultiplier: number = 5): Candle[] {
  if (candles.length < targetMultiplier) return [];

  // Infer base timeframe in ms from median gap of last 10 bars
  const sampleGaps: number[] = [];
  for (let i = Math.max(1, candles.length - 10); i < candles.length; i++) {
    const gap = candles[i].timestamp - candles[i - 1].timestamp;
    if (gap > 0) sampleGaps.push(gap);
  }
  sampleGaps.sort((a, b) => a - b);
  const baseTfMs = sampleGaps.length > 0 ? sampleGaps[Math.floor(sampleGaps.length / 2)] : 60_000;
  const htfMs = baseTfMs * targetMultiplier;

  const buckets = new Map<number, Candle>();
  for (const c of candles) {
    const bucketTs = Math.floor(c.timestamp / htfMs) * htfMs;
    const existing = buckets.get(bucketTs);
    if (!existing) {
      buckets.set(bucketTs, {
        timestamp: bucketTs,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume,
      });
    } else {
      if (c.high > existing.high) existing.high = c.high;
      if (c.low < existing.low) existing.low = c.low;
      existing.close = c.close;
      existing.volume += c.volume;
    }
  }

  return Array.from(buckets.values()).sort((a, b) => a.timestamp - b.timestamp);
}

/**
 * Evaluates C# IsTrendingHardBullish & IsTrendingHardBearish against precomputed indicator arrays.
 */
function checkStrongTrendAtIndex(
  candles: Candle[],
  idx: number,
  emaFastArr: number[],
  emaMedArr: number[],
  emaSlowArr: number[],
  adxArr: number[],
  plusDiArr: number[],
  minusDiArr: number[],
  htfBullish: boolean,
  htfBearish: boolean,
  p: Required<Omit<NyFvgTrendBotParams, 'htfCandles'>>
): { bullish: boolean; bearish: boolean; adx: number } {
  const close = candles[idx].close;
  const fastEma = emaFastArr[idx];
  const medEma = emaMedArr[idx];
  const slowEma = emaSlowArr[idx];
  const adx = adxArr[idx];
  const pDI = plusDiArr[idx];
  const mDI = minusDiArr[idx];

  const hasSlowEma = !isNaN(slowEma);
  if (isNaN(fastEma) || isNaN(medEma)) {
    return { bullish: false, bearish: false, adx: isNaN(adx) ? 0 : adx };
  }

  // 1. EMA Fan Alignment: Price > 20 EMA > 50 EMA > 200 EMA
  const emaBullAligned = close > fastEma && fastEma > medEma && (!hasSlowEma || medEma > slowEma);
  const emaBearAligned = close < fastEma && fastEma < medEma && (!hasSlowEma || medEma < slowEma);

  // 2. ADX Strength Filter: ADX >= 25 & DI+/DI- directional dominance
  const adxReady = !isNaN(adx) && !isNaN(pDI) && !isNaN(mDI);
  const adxBull = !p.enableAdxFilter || (adxReady && adx >= p.minAdxThreshold && pDI > mDI);
  const adxBear = !p.enableAdxFilter || (adxReady && adx >= p.minAdxThreshold && mDI > pDI);

  // 3. HTF Filter
  const htfBullOk = !p.enableHtfTrendFilter || htfBullish;
  const htfBearOk = !p.enableHtfTrendFilter || htfBearish;

  return {
    bullish: emaBullAligned && adxBull && htfBullOk,
    bearish: emaBearAligned && adxBear && htfBearOk,
    adx: isNaN(adx) ? 0 : adx,
  };
}

/**
 * Main Evaluation Engine for Strategy C: NyFvgTrendBot (1:1 C# Logic)
 */
export function evaluateNyFvgTrendStrategy(
  candles: Candle[],
  activePosition: ActivePositionState | null,
  currentPrice: number,
  customParams: Partial<NyFvgTrendBotParams> = {}
): StrategyEvaluationResult {
  const p: Required<Omit<NyFvgTrendBotParams, 'htfCandles'>> = {
    enableKillzoneFilter: customParams.enableKillzoneFilter ?? DEFAULT_PARAMS.enableKillzoneFilter,
    nyUtcOffsetHours: customParams.nyUtcOffsetHours ?? DEFAULT_PARAMS.nyUtcOffsetHours,
    killzoneStartHour: customParams.killzoneStartHour ?? DEFAULT_PARAMS.killzoneStartHour,
    killzoneStartMinute: customParams.killzoneStartMinute ?? DEFAULT_PARAMS.killzoneStartMinute,
    killzoneEndHour: customParams.killzoneEndHour ?? DEFAULT_PARAMS.killzoneEndHour,
    killzoneEndMinute: customParams.killzoneEndMinute ?? DEFAULT_PARAMS.killzoneEndMinute,
    cancelOrdersAtSessionEnd: customParams.cancelOrdersAtSessionEnd ?? DEFAULT_PARAMS.cancelOrdersAtSessionEnd,
    fastEmaPeriod: customParams.fastEmaPeriod ?? DEFAULT_PARAMS.fastEmaPeriod,
    mediumEmaPeriod: customParams.mediumEmaPeriod ?? DEFAULT_PARAMS.mediumEmaPeriod,
    slowEmaPeriod: customParams.slowEmaPeriod ?? DEFAULT_PARAMS.slowEmaPeriod,
    enableAdxFilter: customParams.enableAdxFilter ?? DEFAULT_PARAMS.enableAdxFilter,
    adxPeriod: customParams.adxPeriod ?? DEFAULT_PARAMS.adxPeriod,
    minAdxThreshold: customParams.minAdxThreshold ?? DEFAULT_PARAMS.minAdxThreshold,
    enableHtfTrendFilter: customParams.enableHtfTrendFilter ?? DEFAULT_PARAMS.enableHtfTrendFilter,
    htfFastEmaPeriod: customParams.htfFastEmaPeriod ?? DEFAULT_PARAMS.htfFastEmaPeriod,
    htfSlowEmaPeriod: customParams.htfSlowEmaPeriod ?? DEFAULT_PARAMS.htfSlowEmaPeriod,
    entryMode: customParams.entryMode ?? DEFAULT_PARAMS.entryMode,
    slReference: customParams.slReference ?? DEFAULT_PARAMS.slReference,
    minFvgPips: customParams.minFvgPips ?? DEFAULT_PARAMS.minFvgPips,
    displacementAtrMultiplier: customParams.displacementAtrMultiplier ?? DEFAULT_PARAMS.displacementAtrMultiplier,
    atrPeriod: customParams.atrPeriod ?? DEFAULT_PARAMS.atrPeriod,
    maxBarsFvgValidity: customParams.maxBarsFvgValidity ?? DEFAULT_PARAMS.maxBarsFvgValidity,
    slBufferPips: customParams.slBufferPips ?? DEFAULT_PARAMS.slBufferPips,
    riskPercentage: customParams.riskPercentage ?? DEFAULT_PARAMS.riskPercentage,
    riskRewardRatio: customParams.riskRewardRatio ?? DEFAULT_PARAMS.riskRewardRatio,
    maxOpenPositions: customParams.maxOpenPositions ?? DEFAULT_PARAMS.maxOpenPositions,
    maxDailyLossPercent: customParams.maxDailyLossPercent ?? DEFAULT_PARAMS.maxDailyLossPercent,
    maxTradesPerDay: customParams.maxTradesPerDay ?? DEFAULT_PARAMS.maxTradesPerDay,
  };

  // Need enough candles for at least EMA50 + ADX14 (ideally 200+ for SlowEMA & HTF EMA50)
  const minRequired = Math.max(p.mediumEmaPeriod + 5, p.adxPeriod * 2 + 2);
  if (candles.length < minRequired) {
    return {
      canEnterNewTrade: false,
      blockReason: `Warmup in progress (${candles.length}/${minRequired} candles required for Strategy C)`,
      isForceSquareOff: false,
      signal: null,
    };
  }

  const lastIdx = candles.length - 1;
  const lastCandle = candles[lastIdx];

  // --------------------------------------------------------------------------
  // 1. MANAGE ACTIVE POSITION & TRAILING STOP
  // --------------------------------------------------------------------------
  if (activePosition) {
    const isBuy = activePosition.side === 'BUY';
    const entry = activePosition.entryPrice;
    const currentSl = activePosition.currentSlPrice;
    const target = activePosition.currentTargetPrice;

    if ((isBuy && currentPrice <= currentSl) || (!isBuy && currentPrice >= currentSl)) {
      return {
        canEnterNewTrade: false,
        isForceSquareOff: false,
        signal: null,
        exitSignal: { shouldExit: true, reason: 'SL_HIT', exitPrice: currentSl },
      };
    }

    if ((isBuy && currentPrice >= target) || (!isBuy && currentPrice <= target)) {
      return {
        canEnterNewTrade: false,
        isForceSquareOff: false,
        signal: null,
        exitSignal: { shouldExit: true, reason: 'TARGET_HIT', exitPrice: target },
      };
    }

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
  // 2. SESSION TIMING (NY KILLZONE: 08:30 - 11:00 NY Time, UTC-4)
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
        blockReason: 'Outside NY AM Killzone (08:30 - 11:00 NY / 18:00 - 20:30 IST)',
        isForceSquareOff: false,
        signal: null,
      };
    }
  }

  // --------------------------------------------------------------------------
  // 3. INDICATORS: 20/50/200 EMA, Exponential ATR(14), ADX(14), HTF 20/50 EMA
  // --------------------------------------------------------------------------
  const closes = candles.map((c) => c.close);
  const emaFastArr = calculateEMA(closes, p.fastEmaPeriod);
  const emaMedArr = calculateEMA(closes, p.mediumEmaPeriod);
  const emaSlowArr = calculateEMA(closes, p.slowEmaPeriod);
  const atrArr = calculateATR(candles, p.atrPeriod, 'ema');
  const adxData = p.enableAdxFilter
    ? calculateADX(candles, p.adxPeriod)
    : { adx: candles.map(() => 30), plusDI: candles.map(() => 25), minusDI: candles.map(() => 25) };

  // HTF Trend Filter (Minute5 when on 1m, or 5x resampled timeframe)
  let htfBullish = true;
  let htfBearish = true;
  if (p.enableHtfTrendFilter) {
    const htfBars = customParams.htfCandles && customParams.htfCandles.length > p.htfSlowEmaPeriod
      ? customParams.htfCandles
      : resampleToHtfCandles(candles, 5);

    if (htfBars.length > p.htfSlowEmaPeriod) {
      const htfCloses = htfBars.map((b) => b.close);
      const htfFastArr = calculateEMA(htfCloses, p.htfFastEmaPeriod);
      const htfSlowArr = calculateEMA(htfCloses, p.htfSlowEmaPeriod);
      const hLast = htfBars.length - 1;
      const hClose = htfCloses[hLast];
      const hFast = htfFastArr[hLast];
      const hSlow = htfSlowArr[hLast];

      htfBullish = !isNaN(hFast) && !isNaN(hSlow) && hClose > hFast && hFast > hSlow;
      htfBearish = !isNaN(hFast) && !isNaN(hSlow) && hClose < hFast && hFast < hSlow;
    } else if (htfBars.length > p.htfFastEmaPeriod) {
      // Partial warmup fallback when fewer than 50 HTF bars exist
      const htfCloses = htfBars.map((b) => b.close);
      const htfFastArr = calculateEMA(htfCloses, p.htfFastEmaPeriod);
      const hLast = htfBars.length - 1;
      htfBullish = htfCloses[hLast] > htfFastArr[hLast];
      htfBearish = htfCloses[hLast] < htfFastArr[hLast];
    }
  }

  const currentTrend = checkStrongTrendAtIndex(
    candles,
    lastIdx,
    emaFastArr,
    emaMedArr,
    emaSlowArr,
    adxData.adx,
    adxData.plusDI,
    adxData.minusDI,
    htfBullish,
    htfBearish,
    p
  );

  if (!currentTrend.bullish && !currentTrend.bearish) {
    const e20 = emaFastArr[lastIdx];
    const e50 = emaMedArr[lastIdx];
    return {
      canEnterNewTrade: false,
      blockReason: `Trend filter inactive (EMA20: ${isNaN(e20) ? 'N/A' : e20.toFixed(2)}, EMA50: ${isNaN(e50) ? 'N/A' : e50.toFixed(2)}, ADX: ${currentTrend.adx.toFixed(1)}, HTF: ${htfBullish ? 'BULL' : htfBearish ? 'BEAR' : 'NEUTRAL'})`,
      isForceSquareOff: false,
      signal: null,
    };
  }

  // --------------------------------------------------------------------------
  // 4. DETECT & VALIDATE ACTIVE FVGs IN LOOKBACK WINDOW (MaxBarsFvgValidity = 15)
  // --------------------------------------------------------------------------
  const pipScale = getPipScale(currentPrice);
  const minGapPrice = p.minFvgPips * pipScale;
  const slBuffer = p.slBufferPips * pipScale;
  const startScanIdx = Math.max(2, lastIdx - p.maxBarsFvgValidity);

  const activeFvgs: ActiveFvgRecord[] = [];
  let fvgIdCounter = 0;

  // Scan completed FVG formations (c1 = candles[i-2], c2 = candles[i-1], c3 = candles[i])
  // Note: FVG must already be formed BEFORE the current bar (i < lastIdx) so limit/retest triggers on subsequent bar!
  for (let i = startScanIdx; i < lastIdx; i++) {
    const c1 = candles[i - 2];
    const c2 = candles[i - 1];
    const c3 = candles[i];

    // C# exact check: c2Body = Math.Abs(close2 - open2) >= ATR * DisplacementAtrMultiplier
    const c2Body = Math.abs(c2.close - c2.open);
    const currentAtr = atrArr[i] || atrArr[lastIdx] || (c2.high - c2.low);
    if (c2Body < currentAtr * p.displacementAtrMultiplier) continue;

    // --- BULLISH FVG: c3.low > c1.high ---
    if (c3.low > c1.high && (c3.low - c1.high) >= minGapPrice && currentTrend.bullish) {
      const gapTop = c3.low;
      const gapBottom = c1.high;
      const entryTarget = p.entryMode === EntryTriggerType.LimitOrderAtMidpointCE
        ? (gapTop + gapBottom) / 2.0
        : gapTop;

      let slPrice = gapBottom - slBuffer;
      if (p.slReference === StopLossReference.Candle1Extreme) slPrice = c1.low - slBuffer;
      if (p.slReference === StopLossReference.DisplacementExtreme) slPrice = c2.low - slBuffer;

      const slDistance = entryTarget - slPrice;
      if (slDistance > 0) {
        // Lifecycle check on intermediate completed bars k in [i+1 .. lastIdx-1]
        let isValid = true;
        for (let k = i + 1; k < lastIdx; k++) {
          // Invalidated if closed below FVG bottom, or already filled by prior retest
          if (candles[k].close < gapBottom || candles[k].low <= entryTarget) {
            isValid = false;
            break;
          }
        }

        if (isValid) {
          fvgIdCounter++;
          activeFvgs.push({
            id: fvgIdCounter,
            type: 'BULLISH',
            creationBarIndex: i,
            creationTimestamp: c3.timestamp,
            topPrice: gapTop,
            bottomPrice: gapBottom,
            consequentEncroachment: (gapTop + gapBottom) / 2.0,
            stopLossPrice: slPrice,
            entryPrice: entryTarget,
            takeProfitPrice: entryTarget + slDistance * p.riskRewardRatio,
            candle1Extreme: c1.low,
            displacementExtreme: c2.low,
          });
        }
      }
    }

    // --- BEARISH FVG: c3.high < c1.low ---
    if (c3.high < c1.low && (c1.low - c3.high) >= minGapPrice && currentTrend.bearish) {
      const gapTop = c1.low;
      const gapBottom = c3.high;
      const entryTarget = p.entryMode === EntryTriggerType.LimitOrderAtMidpointCE
        ? (gapTop + gapBottom) / 2.0
        : gapBottom;

      let slPrice = gapTop + slBuffer;
      if (p.slReference === StopLossReference.Candle1Extreme) slPrice = c1.high + slBuffer;
      if (p.slReference === StopLossReference.DisplacementExtreme) slPrice = c2.high + slBuffer;

      const slDistance = slPrice - entryTarget;
      if (slDistance > 0) {
        let isValid = true;
        for (let k = i + 1; k < lastIdx; k++) {
          if (candles[k].close > gapTop || candles[k].high >= entryTarget) {
            isValid = false;
            break;
          }
        }

        if (isValid) {
          fvgIdCounter++;
          activeFvgs.push({
            id: fvgIdCounter,
            type: 'BEARISH',
            creationBarIndex: i,
            creationTimestamp: c3.timestamp,
            topPrice: gapTop,
            bottomPrice: gapBottom,
            consequentEncroachment: (gapTop + gapBottom) / 2.0,
            stopLossPrice: slPrice,
            entryPrice: entryTarget,
            takeProfitPrice: entryTarget - slDistance * p.riskRewardRatio,
            candle1Extreme: c1.high,
            displacementExtreme: c2.high,
          });
        }
      }
    }
  }

  // --------------------------------------------------------------------------
  // 5. EVALUATE ENTRY EXECUTION ON MOST RECENT ACTIVE FVG
  // --------------------------------------------------------------------------
  const matchingFvgs = activeFvgs.filter(
    (f) => (currentTrend.bullish && f.type === 'BULLISH') || (currentTrend.bearish && f.type === 'BEARISH')
  );

  if (matchingFvgs.length === 0) {
    return {
      canEnterNewTrade: false,
      blockReason: `Trending Hard (${currentTrend.bullish ? 'BULLISH' : 'BEARISH'} | ADX ${currentTrend.adx.toFixed(1)}), scanning for 1.2x ATR FVG`,
      isForceSquareOff: false,
      signal: null,
    };
  }

  // OrderByDescending(f => f.Id) per C# EvaluateEntries()
  const fvg = matchingFvgs[matchingFvgs.length - 1];

  if (fvg.type === 'BULLISH') {
    const hitLimit =
      p.entryMode === EntryTriggerType.MarketOrderOnRetest
        ? lastCandle.low <= fvg.topPrice && lastCandle.high >= fvg.bottomPrice && currentPrice >= fvg.bottomPrice
        : lastCandle.low <= fvg.entryPrice && lastCandle.close >= fvg.bottomPrice;

    if (hitLimit) {
      const execEntry =
        p.entryMode === EntryTriggerType.MarketOrderOnRetest ? currentPrice : fvg.entryPrice;
      const riskPoints = execEntry - fvg.stopLossPrice;
      if (riskPoints > 0) {
        const tpPrice = execEntry + riskPoints * p.riskRewardRatio;
        return {
          canEnterNewTrade: true,
          isForceSquareOff: false,
          signal: 'BUY',
          setupNumber: 3,
          setupName: 'Strategy C: NY FVG Trend Bot (BUY)',
          riskReward: `1:${p.riskRewardRatio}`,
          entryPrice: Number(execEntry.toFixed(4)),
          stopLoss: Number(fvg.stopLossPrice.toFixed(4)),
          target: Number(tpPrice.toFixed(4)),
          slPoints: Number(riskPoints.toFixed(4)),
          targetPoints: Number((riskPoints * p.riskRewardRatio).toFixed(4)),
          signalReason: `NY FVG Bullish Retest [${fvg.bottomPrice.toFixed(2)}-${fvg.topPrice.toFixed(2)}] | 20/50/200 EMA Stacked | ADX ${currentTrend.adx.toFixed(1)}`,
        };
      }
    }
  }

  if (fvg.type === 'BEARISH') {
    const hitLimit =
      p.entryMode === EntryTriggerType.MarketOrderOnRetest
        ? lastCandle.high >= fvg.bottomPrice && lastCandle.low <= fvg.topPrice && currentPrice <= fvg.topPrice
        : lastCandle.high >= fvg.entryPrice && lastCandle.close <= fvg.topPrice;

    if (hitLimit) {
      const execEntry =
        p.entryMode === EntryTriggerType.MarketOrderOnRetest ? currentPrice : fvg.entryPrice;
      const riskPoints = fvg.stopLossPrice - execEntry;
      if (riskPoints > 0) {
        const tpPrice = execEntry - riskPoints * p.riskRewardRatio;
        return {
          canEnterNewTrade: true,
          isForceSquareOff: false,
          signal: 'SELL',
          setupNumber: 3,
          setupName: 'Strategy C: NY FVG Trend Bot (SELL)',
          riskReward: `1:${p.riskRewardRatio}`,
          entryPrice: Number(execEntry.toFixed(4)),
          stopLoss: Number(fvg.stopLossPrice.toFixed(4)),
          target: Number(tpPrice.toFixed(4)),
          slPoints: Number(riskPoints.toFixed(4)),
          targetPoints: Number((riskPoints * p.riskRewardRatio).toFixed(4)),
          signalReason: `NY FVG Bearish Retest [${fvg.bottomPrice.toFixed(2)}-${fvg.topPrice.toFixed(2)}] | 20/50/200 EMA Stacked | ADX ${currentTrend.adx.toFixed(1)}`,
        };
      }
    }
  }

  return {
    canEnterNewTrade: false,
    blockReason: `Active ${fvg.type} FVG @ [${fvg.bottomPrice.toFixed(2)} - ${fvg.topPrice.toFixed(2)}] | Resting Limit @ ${fvg.entryPrice.toFixed(2)}`,
    isForceSquareOff: false,
    signal: null,
  };
}
