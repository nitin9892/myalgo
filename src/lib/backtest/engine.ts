import { Candle } from '../brokers/types';
import { evaluatePhantomICTStrategy } from '../strategy/phantom_ict';
import { evaluateNyFvgTrendStrategy } from '../strategy/ny_fvg_trend';
import { calculateDynamicTrailingSL } from '../strategy/trailing';

export interface BacktestParams {
  strategy?: string;
  symbol: string;
  timeframe: '1m' | '3m' | '5m' | '10m' | '15m' | '1h';
  days: number;
  initialCapital: number;
  perTradeRiskPct: number;
  leverage: number;
  maxTradesPerDay: number;
  trailingEnabled?: boolean;
}

export interface BacktestTrade {
  id: string;
  entryTime: string;
  exitTime: string;
  symbol: string;
  setupName: string;
  side: 'BUY' | 'SELL';
  entryPrice: number;
  exitPrice: number;
  stopLoss: number;
  initialStopLoss?: number;
  takeProfit: number;
  quantity: number;
  pnl: number;
  pnlPct: number;
  result: 'WIN' | 'LOSS';
  exitReason: string;
  durationCandles: number;
}

export interface BacktestResult {
  strategy: string;
  symbol: string;
  timeframe: string;
  days: number;
  totalCandles: number;
  dataSource: string;
  initialCapital: number;
  finalCapital: number;
  netPnl: number;
  returnPct: number;
  totalTrades: number;
  winningTrades: number;
  losingTrades: number;
  winRatePct: number;
  profitFactor: number;
  maxDrawdownPct: number;
  avgTradePnl: number;
  trades: BacktestTrade[];
}

/**
 * Normalizes symbol to standard coin / FX / index representation across Delta, Binance, Coinbase & Yahoo Finance
 */
export function normalizeSymbol(raw: string): {
  deltaSym: string;
  binanceSym: string;
  coinbaseSym: string;
  yahooSym: string;
  isCrypto: boolean;
} {
  const s = raw.toUpperCase().trim().replace('/', '');
  if (s === 'BTC' || s === 'BTCUSDT' || s === 'BTCUSD') {
    return { deltaSym: 'BTCUSD', binanceSym: 'BTCUSDT', coinbaseSym: 'BTC-USD', yahooSym: 'BTC-USD', isCrypto: true };
  }
  if (s === 'ETH' || s === 'ETHUSDT' || s === 'ETHUSD') {
    return { deltaSym: 'ETHUSD', binanceSym: 'ETHUSDT', coinbaseSym: 'ETH-USD', yahooSym: 'ETH-USD', isCrypto: true };
  }
  if (s === 'SOL' || s === 'SOLUSDT' || s === 'SOLUSD' || s === 'SPL' || s === 'SPLUSD') {
    return { deltaSym: 'SOLUSD', binanceSym: 'SOLUSDT', coinbaseSym: 'SOL-USD', yahooSym: 'SOL-USD', isCrypto: true };
  }
  if (s === 'XRP' || s === 'XRPUSDT' || s === 'XRPUSD') {
    return { deltaSym: 'XRPUSD', binanceSym: 'XRPUSDT', coinbaseSym: 'XRP-USD', yahooSym: 'XRP-USD', isCrypto: true };
  }
  if (s === 'NAS100' || s === 'USTEC' || s === 'NDX' || s === 'NQ' || s === 'US100') {
    return { deltaSym: s, binanceSym: '', coinbaseSym: '', yahooSym: 'NQ=F', isCrypto: false };
  }
  if (s === 'US30' || s === 'DJ30' || s === 'YM' || s === 'DJI') {
    return { deltaSym: s, binanceSym: '', coinbaseSym: '', yahooSym: 'YM=F', isCrypto: false };
  }
  if (s === 'SPX500' || s === 'US500' || s === 'SP500' || s === 'ES') {
    return { deltaSym: s, binanceSym: '', coinbaseSym: '', yahooSym: 'ES=F', isCrypto: false };
  }
  if (s === 'XAUUSD' || s === 'GOLD') {
    return { deltaSym: s, binanceSym: 'PAXGUSDT', coinbaseSym: '', yahooSym: 'GC=F', isCrypto: false };
  }
  if (s === 'EURUSD') {
    return { deltaSym: s, binanceSym: 'EURUSDT', coinbaseSym: '', yahooSym: 'EURUSD=X', isCrypto: false };
  }
  if (s === 'GBPUSD') {
    return { deltaSym: s, binanceSym: 'GBPUSDT', coinbaseSym: '', yahooSym: 'GBPUSD=X', isCrypto: false };
  }
  if (s === 'NIFTY' || s === 'NIFTY50') {
    return { deltaSym: s, binanceSym: '', coinbaseSym: '', yahooSym: '^NSEI', isCrypto: false };
  }
  if (s === 'BANKNIFTY' || s === 'NIFTYBANK') {
    return { deltaSym: s, binanceSym: '', coinbaseSym: '', yahooSym: '^NSEBANK', isCrypto: false };
  }
  if (s === 'FINNIFTY' || s === 'NIFTYFIN') {
    return { deltaSym: s, binanceSym: '', coinbaseSym: '', yahooSym: 'NIFTY_FIN_SERVICE.NS', isCrypto: false };
  }
  if (s === 'MIDCPNIFTY' || s === 'NIFTYMIDCAP') {
    return { deltaSym: s, binanceSym: '', coinbaseSym: '', yahooSym: 'NIFTY_MID_SELECT.NS', isCrypto: false };
  }
  if (s === 'SENSEX' || s === 'BSESENSEX') {
    return { deltaSym: s, binanceSym: '', coinbaseSym: '', yahooSym: '^BSESN', isCrypto: false };
  }
  if (s === 'INDIAVIX' || s === 'VIX') {
    return { deltaSym: s, binanceSym: '', coinbaseSym: '', yahooSym: '^INDIAVIX', isCrypto: false };
  }
  const nseStocks = [
    'RELIANCE', 'TCS', 'HDFCBANK', 'INFY', 'ICICIBANK', 'SBIN', 'BHARTIARTL',
    'ITC', 'KOTAKBANK', 'LT', 'AXISBANK', 'TATAMOTORS', 'BAJFINANCE', 'MARUTI',
    'WIPRO', 'SUNPHARMA', 'HCLTECH', 'ADANIENT', 'TATASTEEL', 'NTPC',
  ];
  if (nseStocks.includes(s) || s.endsWith('.NS') || s.endsWith('.BO')) {
    return {
      deltaSym: s.replace('.NS', '').replace('.BO', ''),
      binanceSym: '',
      coinbaseSym: '',
      yahooSym: s.includes('.') ? s : `${s}.NS`,
      isCrypto: false,
    };
  }
  return {
    deltaSym: s,
    binanceSym: `${s.replace('USD', '')}USDT`,
    coinbaseSym: `${s.replace('USD', '')}-USD`,
    yahooSym: s,
    isCrypto: s.endsWith('USD') || s.endsWith('USDT'),
  };
}

/**
 * Fetches 100% REAL historical candles with multi-tier open provider failover:
 * 1. Delta Exchange India & Global (Crypto Futures)
 * 2. Binance Public Data Mirror & Main API (Chunked 1m/5m/15m/1h)
 * 3. Yahoo Finance Public Chart API (Open historical feed for NAS100, US30, EURUSD, XAUUSD, NIFTY)
 * 4. Coinbase Public API
 */
export async function fetchRealHistoricalCandles(
  symbol: string,
  timeframe: string = '5m',
  days: number = 7
): Promise<{ candles: Candle[]; source: string }> {
  // Support 10m by fetching real 5m candles and resampling 2-for-1 into exact 10-minute bars
  if (timeframe === '10m') {
    const base = await fetchRealHistoricalCandles(symbol, '5m', days);
    const buckets = new Map<number, Candle>();
    const tfMs = 10 * 60 * 1000;
    for (const c of base.candles) {
      const bTs = Math.floor(c.timestamp / tfMs) * tfMs;
      const ex = buckets.get(bTs);
      if (!ex) {
        buckets.set(bTs, { ...c, timestamp: bTs });
      } else {
        if (c.high > ex.high) ex.high = c.high;
        if (c.low < ex.low) ex.low = c.low;
        ex.close = c.close;
        ex.volume += c.volume;
      }
    }
    return {
      candles: Array.from(buckets.values()).sort((a, b) => a.timestamp - b.timestamp),
      source: `${base.source} [10m Resampled]`,
    };
  }

  const { deltaSym, binanceSym, coinbaseSym, yahooSym, isCrypto } = normalizeSymbol(symbol);
  const now = Date.now();
  const startTime = now - days * 24 * 60 * 60 * 1000;
  const toSec = Math.floor(now / 1000);
  const fromSec = Math.floor(startTime / 1000);

  // Map resolution for Delta Exchange
  const deltaResolution =
    timeframe === '1m' ? '1' :
    timeframe === '3m' ? '3' :
    timeframe === '5m' ? '5' :
    timeframe === '15m' ? '15' :
    timeframe === '1h' ? '60' : '5';

  const minutesPerBar =
    timeframe === '1m' ? 1 :
    timeframe === '3m' ? 3 :
    timeframe === '5m' ? 5 :
    timeframe === '15m' ? 15 : 60;
  const expectedMinCandles = Math.floor(((days * 24 * 60) / minutesPerBar) * 0.7);

  // -------------------------------------------------------------------------
  // 1. PROVIDER 1: DELTA EXCHANGE INDIA (Primary Live Crypto Broker feed)
  // -------------------------------------------------------------------------
  if (isCrypto) {
    try {
      const deltaIndiaUrl = `https://api.india.delta.exchange/v2/chart/history?symbol=${deltaSym}&resolution=${deltaResolution}&from=${fromSec}&to=${toSec}`;
      const res = await fetch(deltaIndiaUrl, {
        cache: 'no-store',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) MyAlgo/1.0',
          'Accept': 'application/json',
        },
        signal: AbortSignal.timeout(9000),
      });

      if (res.ok) {
        const data = await res.json();
        if (data.success && data.result && data.result.t && data.result.t.length > 30) {
          const candles: Candle[] = [];
          for (let i = 0; i < data.result.t.length; i++) {
            candles.push({
              timestamp: Number(data.result.t[i]) * 1000,
              open: parseFloat(data.result.o[i]),
              high: parseFloat(data.result.h[i]),
              low: parseFloat(data.result.l[i]),
              close: parseFloat(data.result.c[i]),
              volume: parseFloat(data.result.v?.[i] || 0),
            });
          }
          candles.sort((a, b) => a.timestamp - b.timestamp);
          // Only return immediately if Delta wasn't capped at 4000 bars below requested span
          if (candles.length >= expectedMinCandles || candles.length < 3900) {
            return {
              candles,
              source: `Delta Exchange India Live Feed (${deltaSym})`,
            };
          }
        }
      }
    } catch (err: any) {
      console.warn('Delta India chart history fallback:', err.message);
    }

    // -------------------------------------------------------------------------
    // 2. PROVIDER 2: DELTA EXCHANGE GLOBAL
    // -------------------------------------------------------------------------
    try {
      const deltaGlobalUrl = `https://api.delta.exchange/v2/chart/history?symbol=${deltaSym}&resolution=${deltaResolution}&from=${fromSec}&to=${toSec}`;
      const res = await fetch(deltaGlobalUrl, {
        cache: 'no-store',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) MyAlgo/1.0',
          'Accept': 'application/json',
        },
        signal: AbortSignal.timeout(9000),
      });

      if (res.ok) {
        const data = await res.json();
        if (data.success && data.result && data.result.t && data.result.t.length > 30) {
          const candles: Candle[] = [];
          for (let i = 0; i < data.result.t.length; i++) {
            candles.push({
              timestamp: Number(data.result.t[i]) * 1000,
              open: parseFloat(data.result.o[i]),
              high: parseFloat(data.result.h[i]),
              low: parseFloat(data.result.l[i]),
              close: parseFloat(data.result.c[i]),
              volume: parseFloat(data.result.v?.[i] || 0),
            });
          }
          candles.sort((a, b) => a.timestamp - b.timestamp);
          if (candles.length >= expectedMinCandles || candles.length < 3900) {
            return {
              candles,
              source: `Delta Exchange Global Feed (${deltaSym})`,
            };
          }
        }
      }
    } catch (err: any) {
      console.warn('Delta Global chart history fallback:', err.message);
    }
  }

  // -------------------------------------------------------------------------
  // 3. PROVIDER 3: BINANCE PUBLIC DATA (Vision Mirror & Main API)
  // -------------------------------------------------------------------------
  if (binanceSym) {
    const binanceBases = [
      'https://data-api.binance.vision/api/v3/klines',
      'https://api.binance.com/api/v3/klines',
      'https://api1.binance.com/api/v3/klines',
    ];

    for (const baseUrl of binanceBases) {
      try {
        const minutesPerCandle =
          timeframe === '1m' ? 1 :
          timeframe === '3m' ? 3 :
          timeframe === '5m' ? 5 :
          timeframe === '15m' ? 15 : 60;
        const totalExpectedCandles = Math.floor((days * 24 * 60) / minutesPerCandle);
        const chunksCount = Math.min(20, Math.max(1, Math.ceil(totalExpectedCandles / 900)));
        const chunkDurationMs = Math.floor((now - startTime) / chunksCount);
        const allCandlesMap = new Map<number, Candle>();

        for (let c = 0; c < chunksCount; c++) {
          const chunkStart = startTime + c * chunkDurationMs;
          const chunkEnd = c === chunksCount - 1 ? now : startTime + (c + 1) * chunkDurationMs;
          const url = `${baseUrl}?symbol=${binanceSym}&interval=${timeframe}&limit=1000&startTime=${chunkStart}&endTime=${chunkEnd}`;

          const res = await fetch(url, {
            cache: 'no-store',
            headers: { 'User-Agent': 'Mozilla/5.0' },
            signal: AbortSignal.timeout(8000),
          });

          if (res.ok) {
            const rawKlines = await res.json();
            if (Array.isArray(rawKlines)) {
              for (const k of rawKlines) {
                const ts = Number(k[0]);
                if (!allCandlesMap.has(ts)) {
                  allCandlesMap.set(ts, {
                    timestamp: ts,
                    open: parseFloat(k[1]),
                    high: parseFloat(k[2]),
                    low: parseFloat(k[3]),
                    close: parseFloat(k[4]),
                    volume: parseFloat(k[5]),
                  });
                }
              }
            }
          }
        }

        const candles = Array.from(allCandlesMap.values()).sort((a, b) => a.timestamp - b.timestamp);
        if (candles.length > 50) {
          return {
            candles,
            source: `Binance Public Vision Feed (${binanceSym})`,
          };
        }
      } catch (err: any) {
        console.warn(`Binance (${baseUrl}) fallback:`, err.message);
      }
    }
  }

  // -------------------------------------------------------------------------
  // 4. PROVIDER 4: YAHOO FINANCE OPEN PUBLIC OHLCV (Indices, Forex, Gold, Nifty/BSE)
  // -------------------------------------------------------------------------
  if (yahooSym) {
    try {
      const yInterval =
        timeframe === '1m' || timeframe === '3m' ? '1m' :
        timeframe === '5m' ? '5m' :
        timeframe === '15m' ? '15m' :
        timeframe === '30m' ? '30m' :
        timeframe === '1h' ? '60m' :
        timeframe === '1d' ? '1d' :
        timeframe === '1wk' ? '1wk' : '5m';
      const yRange =
        timeframe === '1m' || timeframe === '3m' ? `${Math.min(7, days)}d` :
        timeframe === '1d' ? '2y' :
        timeframe === '1wk' ? '5y' : `${Math.min(59, days)}d`;
      const yUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSym)}?interval=${yInterval}&range=${yRange}`;
      const res = await fetch(yUrl, {
        cache: 'no-store',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          'Accept': 'application/json',
        },
        signal: AbortSignal.timeout(10000),
      });

      if (res.ok) {
        const json = await res.json();
        const result = json?.chart?.result?.[0];
        const timestamps = result?.timestamp;
        const quote = result?.indicators?.quote?.[0];
        if (Array.isArray(timestamps) && quote) {
          const seenTs = new Set<number>();
          let candles: Candle[] = [];
          for (let i = 0; i < timestamps.length; i++) {
            const tsMs = Number(timestamps[i]) * 1000;
            const o = quote.open?.[i];
            const h = quote.high?.[i];
            const l = quote.low?.[i];
            const c = quote.close?.[i];
            if (o != null && h != null && l != null && c != null && o > 0 && c > 0 && !seenTs.has(tsMs)) {
              seenTs.add(tsMs);
              candles.push({
                timestamp: tsMs,
                open: Number(o),
                high: Number(h),
                low: Number(l),
                close: Number(c),
                volume: Number(quote.volume?.[i] || 0),
              });
            }
          }
          candles.sort((a, b) => a.timestamp - b.timestamp);

          if (timeframe === '3m' && candles.length > 10) {
            const buckets = new Map<number, Candle>();
            const tfMs = 3 * 60 * 1000;
            for (const c of candles) {
              const bTs = Math.floor(c.timestamp / tfMs) * tfMs;
              const ex = buckets.get(bTs);
              if (!ex) buckets.set(bTs, { ...c, timestamp: bTs });
              else {
                if (c.high > ex.high) ex.high = c.high;
                if (c.low < ex.low) ex.low = c.low;
                ex.close = c.close;
                ex.volume += c.volume;
              }
            }
            candles = Array.from(buckets.values()).sort((a, b) => a.timestamp - b.timestamp);
          }

          if (candles.length > 0) {
            return {
              candles,
              source: `Yahoo Finance Real Market Feed (${yahooSym})`,
            };
          }
        }
      }
    } catch (err: any) {
      console.warn('Yahoo Finance fallback failed:', err.message);
    }
  }

  // -------------------------------------------------------------------------
  // 5. PROVIDER 5: COINBASE PUBLIC CANDLES API
  // -------------------------------------------------------------------------
  if (coinbaseSym) {
    try {
      const granularity =
        timeframe === '1m' ? 60 :
        timeframe === '5m' ? 300 :
        timeframe === '15m' ? 900 : 3600;
      const cbUrl = `https://api.exchange.coinbase.com/products/${coinbaseSym}/candles?granularity=${granularity}`;
      const res = await fetch(cbUrl, {
        cache: 'no-store',
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(8000),
      });

      if (res.ok) {
        const raw = await res.json();
        if (Array.isArray(raw) && raw.length > 30) {
          const candles: Candle[] = raw.map((c: any) => ({
            timestamp: Number(c[0]) * 1000,
            low: parseFloat(c[1]),
            high: parseFloat(c[2]),
            open: parseFloat(c[3]),
            close: parseFloat(c[4]),
            volume: parseFloat(c[5] || 0),
          })).sort((a, b) => a.timestamp - b.timestamp);

          return {
            candles,
            source: `Coinbase Public Feed (${coinbaseSym})`,
          };
        }
      }
    } catch (err: any) {
      console.warn('Coinbase candles fallback:', err.message);
    }
  }

  throw new Error(`Could not fetch real market data for ${symbol}. Checked Delta Exchange, Binance Vision, Yahoo Finance, and Coinbase.`);
}

/**
 * Runs 6 Core Setups Strategy Simulation over historical candles
 */
export async function runRealMarketBacktest(params: BacktestParams): Promise<BacktestResult> {
  const { candles, source } = await fetchRealHistoricalCandles(params.symbol, params.timeframe, params.days);

  // Helper to get IST calendar day anchored at 01:00 AM IST (UTC+5:30 offset - 1 hour)
  const getDayKey = (ts: number): string => {
    const ist = new Date(ts + 5.5 * 3600 * 1000 - 3600 * 1000);
    return ist.toISOString().slice(0, 10);
  };

  // Group historical candles by day to establish TRUE Yesterday High (PDH), Low (PDL), Close (PDC)
  const daysData: Record<string, { highs: number[]; lows: number[]; closes: number[] }> = {};
  for (const c of candles) {
    const dk = getDayKey(c.timestamp);
    if (!daysData[dk]) {
      daysData[dk] = { highs: [], lows: [], closes: [] };
    }
    daysData[dk].highs.push(c.high);
    daysData[dk].lows.push(c.low);
    daysData[dk].closes.push(c.close);
  }

  // Pre-calculate true PDH, PDL, PDC for every day
  const daysList = Object.keys(daysData).sort();
  const prevDayMap: Record<string, { pdh: number; pdl: number; pdc: number }> = {};
  for (let d = 1; d < daysList.length; d++) {
    const currentDay = daysList[d];
    const prevDay = daysList[d - 1];
    const prevDayStats = daysData[prevDay];
    prevDayMap[currentDay] = {
      pdh: Math.max(...prevDayStats.highs),
      pdl: Math.min(...prevDayStats.lows),
      pdc: prevDayStats.closes[prevDayStats.closes.length - 1],
    };
  }

  let currentCapital = params.initialCapital;
  let peakCapital = params.initialCapital;
  let maxDrawdownPct = 0;
  const trades: BacktestTrade[] = [];

  let inTrade = false;
  let activeTrade: Partial<BacktestTrade> | null = null;
  let entryCandleIndex = 0;
  const dailyTradeCounts: Record<string, number> = {};
  const dailyStartCapital: Record<string, number> = {};

  // Walk through candles and evaluate setups
  for (let i = 1; i < candles.length; i++) {
    const candle = candles[i];
    const prevCandle = candles[i - 1];
    const dayKey = getDayKey(candle.timestamp);
    const levels = prevDayMap[dayKey];

    if (dailyStartCapital[dayKey] === undefined) {
      dailyStartCapital[dayKey] = currentCapital;
    }

    // Only Strategy A (PDH/PDL Breakout) requires previous day levels
    if ((!params.strategy || params.strategy === 'Strategy A') && !levels) continue;

    if (!dailyTradeCounts[dayKey]) dailyTradeCounts[dayKey] = 0;

    // -------------------------------------------------------------
    // 1. POSITION MANAGEMENT IF IN TRADE
    // -------------------------------------------------------------
    if (inTrade && activeTrade) {
      const isBuy = activeTrade.side === 'BUY';
      let exitPrice: number | null = null;
      let exitReason = '';

      if (isBuy) {
        if (candle.low <= (activeTrade.stopLoss || 0)) {
          exitPrice = activeTrade.stopLoss || 0;
          exitReason = 'STOP LOSS HIT';
        } else if (candle.high >= (activeTrade.takeProfit || 0)) {
          exitPrice = activeTrade.takeProfit || 0;
          exitReason = '1:3 TARGET HIT';
        }
      } else {
        if (candle.high >= (activeTrade.stopLoss || 0)) {
          exitPrice = activeTrade.stopLoss || 0;
          exitReason = 'STOP LOSS HIT';
        } else if (candle.low <= (activeTrade.takeProfit || 0)) {
          exitPrice = activeTrade.takeProfit || 0;
          exitReason = '1:3 TARGET HIT';
        }
      }

      // Universal Dynamic Trailing: Every +100% market move (1R) trails SL by +35% (0.35R)
      if (exitPrice === null && params.trailingEnabled) {
        const initSl = activeTrade.initialStopLoss || activeTrade.stopLoss || 0;
        const favorablePrice = isBuy ? candle.high : candle.low;
        const trailingRes = calculateDynamicTrailingSL(
          isBuy,
          activeTrade.entryPrice || 0,
          initSl,
          activeTrade.stopLoss || 0,
          favorablePrice
        );

        if (trailingRes.shouldTrail) {
          activeTrade.stopLoss = trailingRes.newSl;
        }
      }

      // Time Exit safety for intraday Strategy A/B (Strategy C rides to SL / Trailing / 1:3 TP like cTrader)
      if (exitPrice === null && params.strategy !== 'Strategy C' && (i - entryCandleIndex) >= 48) {
        exitPrice = candle.close;
        exitReason = 'TIME EXIT (Max Holding)';
      }

      if (exitPrice !== null) {
        const entryPrice = activeTrade.entryPrice || 0;
        const qty = activeTrade.quantity || 1;
        const rawPnl = isBuy ? (exitPrice - entryPrice) * qty : (entryPrice - exitPrice) * qty;
        const pnl = Number(rawPnl.toFixed(2));
        const pnlPct = Number(((pnl / currentCapital) * 100).toFixed(2));
        if (exitReason === 'STOP LOSS HIT' && pnl > 0) {
          exitReason = 'TRAILING SL LOCKED (PROFIT)';
        }

        currentCapital += pnl;
        if (currentCapital > peakCapital) peakCapital = currentCapital;
        const dd = ((peakCapital - currentCapital) / peakCapital) * 100;
        if (dd > maxDrawdownPct) maxDrawdownPct = dd;

        trades.push({
          id: `BT-${trades.length + 1}`,
          entryTime: activeTrade.entryTime || '',
          exitTime: new Date(candle.timestamp).toLocaleString(),
          symbol: params.symbol,
          setupName: activeTrade.setupName || 'Strategy C',
          side: activeTrade.side || 'BUY',
          entryPrice,
          exitPrice,
          stopLoss: activeTrade.stopLoss || 0,
          takeProfit: activeTrade.takeProfit || 0,
          quantity: qty,
          pnl,
          pnlPct,
          result: pnl > 0 ? 'WIN' : 'LOSS',
          exitReason,
          durationCandles: i - entryCandleIndex,
        });

        inTrade = false;
        activeTrade = null;
      }

      continue;
    }

    // -------------------------------------------------------------
    // 2. CHECK DAILY MAX TRADES & DAILY LOSS CIRCUIT BREAKER
    // -------------------------------------------------------------
    if (dailyTradeCounts[dayKey] >= params.maxTradesPerDay) {
      continue;
    }
    if (params.strategy === 'Strategy C') {
      const dayBase = dailyStartCapital[dayKey] || currentCapital;
      if (dayBase - currentCapital >= dayBase * 0.03) {
        continue; // C# MaxDailyLossPercent = 3.0%
      }
    }

    // -------------------------------------------------------------
    // 3. EVALUATE STRATEGY SETUP
    // -------------------------------------------------------------
    if (params.strategy === 'Strategy B') {
      const windowCandles = candles.slice(Math.max(0, i - 60), i + 1);
      const evalRes = evaluatePhantomICTStrategy(windowCandles, null, candle.close, { riskRewardRatio: 3.5 });

      if (evalRes.canEnterNewTrade && evalRes.signal && evalRes.entryPrice && evalRes.stopLoss && evalRes.target) {
        const triggerSide = evalRes.signal;
        const setupName = evalRes.setupName || 'Phantom SMC/ICT';
        const triggerPrice = evalRes.entryPrice;
        const slPrice = evalRes.stopLoss;
        const tpPrice = evalRes.target;
        const slDist = Math.abs(triggerPrice - slPrice);

        if (slDist > 0) {
          const riskAmount = currentCapital * (params.perTradeRiskPct / 100);
          const quantity = Math.max(0.0001, Number((riskAmount / slDist).toFixed(4)));

          inTrade = true;
          entryCandleIndex = i;
          activeTrade = {
            entryTime: new Date(candle.timestamp).toLocaleString(),
            setupName,
            side: triggerSide,
            entryPrice: triggerPrice,
            stopLoss: slPrice,
            initialStopLoss: slPrice,
            takeProfit: tpPrice,
            quantity,
          };
          dailyTradeCounts[dayKey] = (dailyTradeCounts[dayKey] || 0) + 1;
        }
      }
      continue;
    }

    if (params.strategy === 'Strategy C') {
      // Pass 300-bar window so 200 EMA & 5x HTF 50 EMA are 100% warmed up
      const windowCandles = candles.slice(Math.max(0, i - 300), i + 1);
      const evalRes = evaluateNyFvgTrendStrategy(windowCandles, null, candle.close, {
        riskRewardRatio: 3.0,
        maxTradesPerDay: params.maxTradesPerDay || 5,
      });

      if (evalRes.canEnterNewTrade && evalRes.signal && evalRes.entryPrice && evalRes.stopLoss && evalRes.target) {
        const triggerSide = evalRes.signal;
        const setupName = evalRes.setupName || 'Strategy C: NY FVG Trend Bot';
        const triggerPrice = evalRes.entryPrice;
        const slPrice = evalRes.stopLoss;
        const tpPrice = evalRes.target;
        const slDist = Math.abs(triggerPrice - slPrice);

        if (slDist > 0) {
          const riskAmount = currentCapital * (params.perTradeRiskPct / 100);
          const quantity = Math.max(0.0001, Number((riskAmount / slDist).toFixed(4)));

          inTrade = true;
          entryCandleIndex = i;
          activeTrade = {
            entryTime: new Date(candle.timestamp).toLocaleString(),
            setupName,
            side: triggerSide,
            entryPrice: triggerPrice,
            stopLoss: slPrice,
            initialStopLoss: slPrice,
            takeProfit: tpPrice,
            quantity,
          };
          dailyTradeCounts[dayKey] = (dailyTradeCounts[dayKey] || 0) + 1;
        }
      }
      continue;
    }

    const { pdh, pdl, pdc } = levels;
    const isBullish = prevCandle.close > prevCandle.open;
    const isBearish = prevCandle.close < prevCandle.open;

    let triggerSide: 'BUY' | 'SELL' | null = null;
    let setupName = '';
    let triggerPrice = 0;
    let slPrice = 0;

    // 1. PDH Breakout (BUY)
    if (isBullish && prevCandle.close > pdh && prevCandle.open <= pdh && candle.high > prevCandle.high) {
      triggerSide = 'BUY';
      setupName = '1. Yesterday High (PDH) Breakout';
      triggerPrice = prevCandle.high;
      slPrice = prevCandle.low;
    }
    // 2. PDH Breakdown (SELL)
    else if (isBearish && prevCandle.close < pdh && prevCandle.high >= pdh && candle.low < prevCandle.low) {
      triggerSide = 'SELL';
      setupName = '2. Yesterday High (PDH) Breakdown';
      triggerPrice = prevCandle.low;
      slPrice = prevCandle.high;
    }
    // 3. PDL Breakout (BUY)
    else if (isBullish && prevCandle.close > pdl && prevCandle.low <= pdl && candle.high > prevCandle.high) {
      triggerSide = 'BUY';
      setupName = '3. Yesterday Low (PDL) Breakout';
      triggerPrice = prevCandle.high;
      slPrice = prevCandle.low;
    }
    // 4. PDL Breakdown (SELL)
    else if (isBearish && prevCandle.close < pdl && prevCandle.open >= pdl && candle.low < prevCandle.low) {
      triggerSide = 'SELL';
      setupName = '4. Yesterday Low (PDL) Breakdown';
      triggerPrice = prevCandle.low;
      slPrice = prevCandle.high;
    }
    // 5. PDC Breakout (BUY)
    else if (isBullish && prevCandle.close > pdc && prevCandle.open <= pdc && candle.high > prevCandle.high) {
      triggerSide = 'BUY';
      setupName = '5. Yesterday Close (PDC) Breakout';
      triggerPrice = prevCandle.high;
      slPrice = prevCandle.low;
    }
    // 6. PDC Breakdown (SELL)
    else if (isBearish && prevCandle.close < pdc && prevCandle.open >= pdc && candle.low < prevCandle.low) {
      triggerSide = 'SELL';
      setupName = '6. Yesterday Close (PDC) Breakdown';
      triggerPrice = prevCandle.low;
      slPrice = prevCandle.high;
    }

    if (triggerSide && triggerPrice > 0 && slPrice > 0) {
      const slDist = Math.abs(triggerPrice - slPrice);
      if (slDist >= 2) {
        // Target is strictly 1:3 RR
        const tpPrice = triggerSide === 'BUY' ? triggerPrice + 3 * slDist : triggerPrice - 3 * slDist;

        // Position sizing based on risk % and SL distance
        const riskAmount = currentCapital * (params.perTradeRiskPct / 100);
        const rawQty = Math.max(1, Math.floor(riskAmount / slDist));
        const quantity = Math.min(100, rawQty);

        inTrade = true;
        entryCandleIndex = i;
        activeTrade = {
          entryTime: new Date(candle.timestamp).toLocaleString(),
          setupName,
          side: triggerSide,
          entryPrice: triggerPrice,
          stopLoss: slPrice,
          initialStopLoss: slPrice,
          takeProfit: tpPrice,
          quantity,
        };

        dailyTradeCounts[dayKey] = (dailyTradeCounts[dayKey] || 0) + 1;
      }
    }
  }

  // Aggregate stats
  const winningTrades = trades.filter((t) => t.result === 'WIN').length;
  const losingTrades = trades.filter((t) => t.result === 'LOSS').length;
  const totalTrades = trades.length;
  const winRatePct = totalTrades > 0 ? Number(((winningTrades / totalTrades) * 100).toFixed(1)) : 0;
  const netPnl = Number((currentCapital - params.initialCapital).toFixed(2));
  const returnPct = Number(((netPnl / params.initialCapital) * 100).toFixed(2));

  const grossProfit = trades.filter((t) => t.pnl > 0).reduce((acc, t) => acc + t.pnl, 0);
  const grossLoss = Math.abs(trades.filter((t) => t.pnl < 0).reduce((acc, t) => acc + t.pnl, 0));
  const profitFactor = grossLoss > 0 ? Number((grossProfit / grossLoss).toFixed(2)) : (grossProfit > 0 ? 99 : 0);
  const avgTradePnl = totalTrades > 0 ? Number((netPnl / totalTrades).toFixed(2)) : 0;

  return {
    strategy: params.strategy || 'Strategy C',
    symbol: params.symbol,
    timeframe: params.timeframe,
    days: params.days,
    totalCandles: candles.length,
    dataSource: source,
    initialCapital: params.initialCapital,
    finalCapital: Number(currentCapital.toFixed(2)),
    netPnl,
    returnPct,
    totalTrades,
    winningTrades,
    losingTrades,
    winRatePct,
    profitFactor,
    maxDrawdownPct: Number(maxDrawdownPct.toFixed(2)),
    avgTradePnl,
    trades: trades.reverse(), // most recent first
  };
}
