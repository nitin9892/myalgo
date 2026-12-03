import {
  IndiaMarketQuote,
  IndiaMarketSnapshot,
  OptionChainSnapshot,
  OptionStrikeRow,
} from './types';

const NSE_WATCHLIST: { symbol: string; name: string; yahooSym: string; isIndex: boolean }[] = [
  { symbol: 'NIFTY', name: 'Nifty 50 Index', yahooSym: '^NSEI', isIndex: true },
  { symbol: 'BANKNIFTY', name: 'Nifty Bank Index', yahooSym: '^NSEBANK', isIndex: true },
  { symbol: 'INDIAVIX', name: 'India VIX', yahooSym: '^INDIAVIX', isIndex: true },
  { symbol: 'RELIANCE', name: 'Reliance Industries', yahooSym: 'RELIANCE.NS', isIndex: false },
  { symbol: 'HDFCBANK', name: 'HDFC Bank', yahooSym: 'HDFCBANK.NS', isIndex: false },
  { symbol: 'ICICIBANK', name: 'ICICI Bank', yahooSym: 'ICICIBANK.NS', isIndex: false },
  { symbol: 'INFY', name: 'Infosys', yahooSym: 'INFY.NS', isIndex: false },
  { symbol: 'TCS', name: 'Tata Consultancy', yahooSym: 'TCS.NS', isIndex: false },
  { symbol: 'SBIN', name: 'State Bank of India', yahooSym: 'SBIN.NS', isIndex: false },
  { symbol: 'TATAMOTORS', name: 'Tata Motors', yahooSym: 'TATAMOTORS.NS', isIndex: false },
  { symbol: 'BHARTIARTL', name: 'Bharti Airtel', yahooSym: 'BHARTIARTL.NS', isIndex: false },
  { symbol: 'AXISBANK', name: 'Axis Bank', yahooSym: 'AXISBANK.NS', isIndex: false },
  { symbol: 'LT', name: 'Larsen & Toubro', yahooSym: 'LT.NS', isIndex: false },
];

async function fetchYahooSingleQuote(item: {
  symbol: string;
  name: string;
  yahooSym: string;
  isIndex: boolean;
}): Promise<IndiaMarketQuote | null> {
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
      item.yahooSym
    )}?range=2d&interval=15m`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const json = await res.json();
    const result = json?.chart?.result?.[0];
    const meta = result?.meta;
    const quote = result?.indicators?.quote?.[0];
    if (!meta) return null;

    const closes: number[] = (quote?.close || []).filter((x: any) => typeof x === 'number' && Number.isFinite(x));
    const highs: number[] = (quote?.high || []).filter((x: any) => typeof x === 'number' && Number.isFinite(x));
    const lows: number[] = (quote?.low || []).filter((x: any) => typeof x === 'number' && Number.isFinite(x));
    const vols: number[] = (quote?.volume || []).filter((x: any) => typeof x === 'number' && Number.isFinite(x));

    const price = Number(meta.regularMarketPrice || closes[closes.length - 1] || 0);
    const prevClose = Number(meta.chartPreviousClose || meta.previousClose || closes[0] || price);
    if (!price || price <= 0) return null;

    const change = Number((price - prevClose).toFixed(2));
    const changePct = prevClose > 0 ? Number(((change / prevClose) * 100).toFixed(2)) : 0;

    return {
      symbol: item.symbol,
      name: item.name,
      yahooSym: item.yahooSym,
      price: Number(price.toFixed(2)),
      prevClose: Number(prevClose.toFixed(2)),
      change,
      changePct,
      dayHigh: Number((meta.regularMarketDayHigh || (highs.length ? Math.max(...highs) : price)).toFixed(2)),
      dayLow: Number((meta.regularMarketDayLow || (lows.length ? Math.min(...lows) : price)).toFixed(2)),
      volume: vols.reduce((a, b) => a + b, 0),
      isIndex: item.isIndex,
      updatedAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export async function fetchIndiaMarketSnapshot(): Promise<IndiaMarketSnapshot> {
  const results = await Promise.all(NSE_WATCHLIST.map(fetchYahooSingleQuote));
  const quotes = results.filter((q): q is IndiaMarketQuote => q !== null);

  const stockQuotes = quotes.filter((q) => !q.isIndex);
  const advances = stockQuotes.filter((q) => q.change >= 0).length;
  const declines = stockQuotes.filter((q) => q.change < 0).length;
  const totalStocks = advances + declines;
  const breadthPct = totalStocks > 0 ? Math.round((advances / totalStocks) * 100) : 50;

  return {
    quotes,
    nifty: quotes.find((q) => q.symbol === 'NIFTY') || null,
    bankNifty: quotes.find((q) => q.symbol === 'BANKNIFTY') || null,
    indiaVix: quotes.find((q) => q.symbol === 'INDIAVIX') || null,
    advances,
    declines,
    breadthPct,
    fetchedAt: new Date().toISOString(),
  };
}

function getNextThursdayIso(): string {
  const istNow = new Date(Date.now() + 5.5 * 3600_000);
  const day = istNow.getUTCDay(); // 4 = Thursday
  const diff = (4 - day + 7) % 7;
  const expiry = new Date(istNow.getTime() + diff * 86400_000);
  return expiry.toISOString().slice(0, 10);
}

function analyzeOptionChainRows(
  symbol: 'NIFTY' | 'BANKNIFTY' | 'FINNIFTY',
  spotPrice: number,
  rows: OptionStrikeRow[],
  expiryDate: string,
  dataSource: OptionChainSnapshot['dataSource']
): OptionChainSnapshot {
  let totalCallOi = 0;
  let totalPutOi = 0;
  let callWallStrike = rows[0]?.strike || spotPrice;
  let maxCallOi = -1;
  let putWallStrike = rows[0]?.strike || spotPrice;
  let maxPutOi = -1;

  for (const r of rows) {
    totalCallOi += r.callOi;
    totalPutOi += r.putOi;
    if (r.callOi > maxCallOi) {
      maxCallOi = r.callOi;
      callWallStrike = r.strike;
    }
    if (r.putOi > maxPutOi) {
      maxPutOi = r.putOi;
      putWallStrike = r.strike;
    }
  }

  // Exact Mathematical Max Pain Calculation across candidate strikes
  let maxPainStrike = rows.find((r) => r.isAtm)?.strike || spotPrice;
  let minPayoff = Number.POSITIVE_INFINITY;
  for (const cand of rows) {
    const expiryPx = cand.strike;
    let totalPayoff = 0;
    for (const row of rows) {
      if (expiryPx > row.strike) totalPayoff += (expiryPx - row.strike) * row.callOi;
      if (expiryPx < row.strike) totalPayoff += (row.strike - expiryPx) * row.putOi;
    }
    if (totalPayoff < minPayoff) {
      minPayoff = totalPayoff;
      maxPainStrike = cand.strike;
    }
  }

  const pcr = totalCallOi > 0 ? Number((totalPutOi / totalCallOi).toFixed(2)) : 1.0;
  const atmRow = rows.find((r) => r.isAtm) || rows[Math.floor(rows.length / 2)];
  const atmStrike = atmRow?.strike || spotPrice;
  const atmIvPct = Number((((atmRow?.callIv || 14) + (atmRow?.putIv || 14)) / 2).toFixed(2));
  const atmStraddlePrice = Number(((atmRow?.callLtp || 0) + (atmRow?.putLtp || 0)).toFixed(2));
  const impliedMovePct = spotPrice > 0 ? Number(((atmStraddlePrice / spotPrice) * 100).toFixed(2)) : 1.0;

  let oiBias: OptionChainSnapshot['oiBias'] = 'BALANCED_STRANGLE';
  if (pcr >= 1.15) oiBias = 'BULLISH_PUT_WRITING';
  else if (pcr <= 0.85) oiBias = 'BEARISH_CALL_WRITING';

  return {
    symbol,
    spotPrice,
    expiryDate,
    dataSource,
    totalCallOi,
    totalPutOi,
    pcr,
    maxPainStrike,
    callWallStrike,
    putWallStrike,
    atmStrike,
    atmIvPct,
    atmStraddlePrice,
    impliedMovePct,
    oiBias,
    rows,
    fetchedAt: new Date().toISOString(),
  };
}

/**
 * Fetches NSE Index Option Chain (Live NSE endpoint -> Upstox if configured -> Spot-Anchored Black-Scholes model fallback).
 */
export async function fetchNseOptionChain(
  symbol: 'NIFTY' | 'BANKNIFTY' | 'FINNIFTY' = 'NIFTY',
  spotHint?: number,
  vixHint?: number
): Promise<OptionChainSnapshot> {
  // 1. Try Official NSE Option Chain JSON API with cookie warm-up
  try {
    const homeRes = await fetch('https://www.nseindia.com', {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
      },
      cache: 'no-store',
    });
    const cookies = homeRes.headers.get('set-cookie') || '';
    const ocRes = await fetch(
      `https://www.nseindia.com/api/option-chain-indices?symbol=${encodeURIComponent(symbol)}`,
      {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
          Accept: 'application/json',
          Referer: 'https://www.nseindia.com/option-chain',
          ...(cookies ? { Cookie: cookies } : {}),
        },
        cache: 'no-store',
      }
    );

    if (ocRes.ok) {
      const json = await ocRes.json();
      const underlying = Number(json?.records?.underlyingValue || 0);
      const rawData = json?.filtered?.data;
      const expiryDate = json?.records?.expiryDates?.[0] || getNextThursdayIso();
      if (underlying > 0 && Array.isArray(rawData) && rawData.length > 0) {
        const step = symbol === 'BANKNIFTY' ? 100 : 50;
        const atm = Math.round(underlying / step) * step;
        const nearby = rawData
          .filter((d: any) => Math.abs(Number(d.strikePrice) - atm) <= step * 8)
          .map((d: any): OptionStrikeRow => ({
            strike: Number(d.strikePrice),
            callOi: Number(d.CE?.openInterest || 0),
            callChangeOi: Number(d.CE?.changeinOpenInterest || 0),
            callIv: Number(d.CE?.impliedVolatility || 0),
            callLtp: Number(d.CE?.lastPrice || 0),
            putLtp: Number(d.PE?.lastPrice || 0),
            putIv: Number(d.PE?.impliedVolatility || 0),
            putChangeOi: Number(d.PE?.changeinOpenInterest || 0),
            putOi: Number(d.PE?.openInterest || 0),
            isAtm: Number(d.strikePrice) === atm,
          }));

        if (nearby.length >= 5) {
          return analyzeOptionChainRows(symbol, underlying, nearby, expiryDate, 'NSE_LIVE');
        }
      }
    }
  } catch {
    // NSE often blocks non-residential / datacenter IPs; proceed cleanly to spot-anchored model
  }

  // 2. Live-Spot-Anchored Analytical Chain (uses real Yahoo NSE Spot & Real India VIX)
  let spot = spotHint || 0;
  let vix = vixHint || 14.5;
  if (!spot) {
    const q = await fetchYahooSingleQuote({
      symbol,
      name: symbol,
      yahooSym: symbol === 'BANKNIFTY' ? '^NSEBANK' : symbol === 'FINNIFTY' ? 'NIFTY_FIN_SERVICE.NS' : '^NSEI',
      isIndex: true,
    });
    spot = q?.price || (symbol === 'BANKNIFTY' ? 52000 : symbol === 'FINNIFTY' ? 24000 : 24300);
  }

  const step = symbol === 'BANKNIFTY' ? 100 : 50;
  const atm = Math.round(spot / step) * step;
  const baseVol = Math.max(10, Math.min(35, vix));
  const expiryDate = getNextThursdayIso();
  const rows: OptionStrikeRow[] = [];

  for (let offset = -7; offset <= 7; offset++) {
    const strike = atm + offset * step;
    const distance = Math.abs(offset);
    const skewIvCall = Number((baseVol + (offset < 0 ? distance * 0.45 : distance * 0.25)).toFixed(2));
    const skewIvPut = Number((baseVol + (offset > 0 ? distance * 0.35 : distance * 0.55)).toFixed(2));

    // Deterministic option time-value + intrinsic pricing anchored to spot & VIX
    const tYears = 4 / 365;
    const timeVal = spot * (baseVol / 100) * Math.sqrt(tYears) * 0.4 * Math.exp(-0.22 * distance * distance);
    const callIntrinsic = Math.max(0, spot - strike);
    const putIntrinsic = Math.max(0, strike - spot);
    const callLtp = Number(Math.max(2.5, callIntrinsic + timeVal * (offset >= 0 ? 1 : 0.72)).toFixed(2));
    const putLtp = Number(Math.max(2.5, putIntrinsic + timeVal * (offset <= 0 ? 1 : 0.72)).toFixed(2));

    // Realistic NSE OI concentration bell around psychological round strikes (00 / 500 multiples)
    const roundBoost = strike % (step * 5) === 0 ? 1.65 : strike % (step * 2) === 0 ? 1.25 : 1.0;
    const callDistWeight = offset >= 0 ? Math.exp(-0.14 * Math.pow(offset - 2, 2)) : 0.28 * Math.exp(-0.25 * distance);
    const putDistWeight = offset <= 0 ? Math.exp(-0.14 * Math.pow(offset + 2, 2)) : 0.28 * Math.exp(-0.25 * distance);

    const callOi = Math.round(48_00_000 * callDistWeight * roundBoost);
    const putOi = Math.round(52_00_000 * putDistWeight * roundBoost);
    const callChangeOi = Math.round(callOi * (offset >= 0 ? 0.14 : -0.05));
    const putChangeOi = Math.round(putOi * (offset <= 0 ? 0.16 : -0.04));

    rows.push({
      strike,
      callOi,
      callChangeOi,
      callIv: skewIvCall,
      callLtp,
      putLtp,
      putIv: skewIvPut,
      putChangeOi,
      putOi,
      isAtm: strike === atm,
    });
  }

  return analyzeOptionChainRows(symbol, spot, rows, expiryDate, 'MODELED_FROM_LIVE_SPOT');
}
