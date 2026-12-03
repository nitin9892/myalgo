import { Candle } from '../brokers/types';

const NSE_BLUECHIPS = new Set([
  'RELIANCE', 'TCS', 'HDFCBANK', 'INFY', 'ICICIBANK', 'SBIN', 'BHARTIARTL',
  'ITC', 'KOTAKBANK', 'LT', 'AXISBANK', 'TATAMOTORS', 'BAJFINANCE', 'MARUTI',
  'WIPRO', 'SUNPHARMA', 'HCLTECH', 'ADANIENT', 'TATASTEEL', 'NTPC',
]);

export function normalizeIndianSymbol(raw: string): { symbol: string; yahooSym: string } {
  const s = raw.toUpperCase().trim().replace('/', '');
  if (s === 'NIFTY' || s === 'NIFTY50' || s === '^NSEI') {
    return { symbol: 'NIFTY', yahooSym: '^NSEI' };
  }
  if (s === 'BANKNIFTY' || s === 'NIFTYBANK' || s === '^NSEBANK') {
    return { symbol: 'BANKNIFTY', yahooSym: '^NSEBANK' };
  }
  if (s === 'FINNIFTY' || s === 'NIFTYFIN') {
    return { symbol: 'FINNIFTY', yahooSym: 'NIFTY_FIN_SERVICE.NS' };
  }
  if (s === 'MIDCPNIFTY' || s === 'NIFTYMIDCAP') {
    return { symbol: 'MIDCPNIFTY', yahooSym: 'NIFTY_MID_SELECT.NS' };
  }
  if (s === 'SENSEX' || s === 'BSESENSEX' || s === '^BSESN') {
    return { symbol: 'SENSEX', yahooSym: '^BSESN' };
  }
  if (s === 'INDIAVIX' || s === 'VIX' || s === '^INDIAVIX') {
    return { symbol: 'INDIAVIX', yahooSym: '^INDIAVIX' };
  }
  if (s.endsWith('.NS') || s.endsWith('.BO') || NSE_BLUECHIPS.has(s)) {
    return {
      symbol: s.replace('.NS', '').replace('.BO', ''),
      yahooSym: s.includes('.') ? s : `${s}.NS`,
    };
  }
  // Default Indian NSE Cash ticker suffix
  return { symbol: s, yahooSym: `${s}.NS` };
}

/**
 * Fetches verified historical NSE/BSE OHLCV candles cleanly across 1m..1wk timeframes
 * with duplicate detection, zero-price filtering, and chronological sorting.
 */
export async function fetchIndiaHistoricalCandles(
  symbol: string,
  timeframe: string = '5m',
  days: number = 20
): Promise<{ candles: Candle[]; source: string }> {
  const { yahooSym } = normalizeIndianSymbol(symbol);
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

  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    yahooSym
  )}?interval=${yInterval}&range=${yRange}`;

  try {
    const res = await fetch(url, {
      cache: 'no-store',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      return { candles: [], source: `HTTP_${res.status}` };
    }

    const json = await res.json();
    const result = json?.chart?.result?.[0];
    const timestamps = result?.timestamp;
    const quote = result?.indicators?.quote?.[0];
    if (!Array.isArray(timestamps) || !quote) {
      return { candles: [], source: 'EMPTY_FEED' };
    }

    const seenTs = new Set<number>();
    let candles: Candle[] = [];
    for (let i = 0; i < timestamps.length; i++) {
      const tsMs = Number(timestamps[i]) * 1000;
      const o = quote.open?.[i];
      const h = quote.high?.[i];
      const l = quote.low?.[i];
      const c = quote.close?.[i];
      if (o != null && h != null && l != null && c != null && o > 0 && c > 0 && h >= l && !seenTs.has(tsMs)) {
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

    return {
      candles,
      source: `Yahoo NSE/BSE Verified Feed (${yahooSym})`,
    };
  } catch (err: any) {
    return { candles: [], source: `FEED_ERROR (${err?.message || 'timeout'})` };
  }
}
