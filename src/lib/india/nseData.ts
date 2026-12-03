import {
  IndiaMarketQuote,
  IndiaMarketSnapshot,
  OptionChainSnapshot,
  OptionStrikeRow,
} from './types';
import { calculateBlackScholesGreeks, classifyOiActivity } from './greeks';

const NSE_WATCHLIST: { symbol: string; name: string; yahooSym: string; isIndex: boolean }[] = [
  { symbol: 'NIFTY', name: 'Nifty 50 Index', yahooSym: '^NSEI', isIndex: true },
  { symbol: 'BANKNIFTY', name: 'Nifty Bank Index', yahooSym: '^NSEBANK', isIndex: true },
  { symbol: 'FINNIFTY', name: 'Nifty Financial Services', yahooSym: 'NIFTY_FIN_SERVICE.NS', isIndex: true },
  { symbol: 'MIDCPNIFTY', name: 'Nifty Midcap Select', yahooSym: 'NIFTY_MID_SELECT.NS', isIndex: true },
  { symbol: 'SENSEX', name: 'BSE Sensex 30', yahooSym: '^BSESN', isIndex: true },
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
      signal: AbortSignal.timeout(7000),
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
    finnifty: quotes.find((q) => q.symbol === 'FINNIFTY') || null,
    midcpnifty: quotes.find((q) => q.symbol === 'MIDCPNIFTY') || null,
    sensex: quotes.find((q) => q.symbol === 'SENSEX') || null,
    indiaVix: quotes.find((q) => q.symbol === 'INDIAVIX') || null,
    advances,
    declines,
    breadthPct,
    fetchedAt: new Date().toISOString(),
  };
}

function getNextThursdayIso(): string {
  const istNow = new Date(Date.now() + 5.5 * 3600_000);
  const day = istNow.getUTCDay();
  const diff = (4 - day + 7) % 7;
  const expiry = new Date(istNow.getTime() + diff * 86400_000);
  return expiry.toISOString().slice(0, 10);
}

function buildAnalyzedOptionChain(
  symbol: OptionChainSnapshot['symbol'],
  spotPrice: number,
  priceChangePct: number,
  rows: OptionStrikeRow[],
  expiryDate: string,
  daysToExpiry: number,
  vixHint: number,
  dataSource: OptionChainSnapshot['dataSource']
): OptionChainSnapshot {
  let totalCallOi = 0;
  let totalPutOi = 0;
  let totalCallChangeOi = 0;
  let totalPutChangeOi = 0;
  let callWallStrike = rows[0]?.strike || spotPrice;
  let maxCallOi = -1;
  let putWallStrike = rows[0]?.strike || spotPrice;
  let maxPutOi = -1;

  for (const r of rows) {
    totalCallOi += r.callOi;
    totalPutOi += r.putOi;
    totalCallChangeOi += r.callChangeOi;
    totalPutChangeOi += r.putChangeOi;
    if (r.callOi > maxCallOi) {
      maxCallOi = r.callOi;
      callWallStrike = r.strike;
    }
    if (r.putOi > maxPutOi) {
      maxPutOi = r.putOi;
      putWallStrike = r.strike;
    }
  }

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
  const impliedMovePct = spotPrice > 0 ? Number(((atmStraddlePrice / spotPrice) * 100).toFixed(2)) : 0;
  const ivPercentile = Math.max(5, Math.min(99, Math.round(((atmIvPct - 10) / 18) * 100)));

  let oiBias: OptionChainSnapshot['oiBias'] = 'BALANCED_STRANGLE';
  if (pcr >= 1.15) oiBias = 'BULLISH_PUT_WRITING';
  else if (pcr <= 0.85) oiBias = 'BEARISH_CALL_WRITING';

  return {
    available: true,
    symbol,
    spotPrice,
    expiryDate,
    daysToExpiry,
    dataSource,
    totalCallOi,
    totalPutOi,
    totalCallChangeOi,
    totalPutChangeOi,
    pcr,
    maxPainStrike,
    callWallStrike,
    putWallStrike,
    atmStrike,
    atmIvPct,
    ivPercentile: Number.isFinite(ivPercentile) ? ivPercentile : Math.round(vixHint * 2.5),
    atmStraddlePrice,
    impliedMovePct,
    oiActivityRegime: classifyOiActivity(priceChangePct, totalCallChangeOi, totalPutChangeOi),
    oiBias,
    rows,
    fetchedAt: new Date().toISOString(),
  };
}

/**
 * Fetches REAL NSE Index Option Chain strictly from authorized sources (NO fabricated/synthetic OI data):
 * 1. Configured Upstox v2 Option Chain API
 * 2. Configured DhanHQ v2 Option Chain API
 * 3. Direct NSE Option Chain JSON API
 * If all live sources are unreachable or unconfigured, returns available=false cleanly.
 */
export async function fetchNseOptionChain(
  symbol: OptionChainSnapshot['symbol'] = 'NIFTY',
  spotHint?: number,
  vixHint?: number,
  priceChangePct: number = 0,
  userCreds?: { upstoxToken?: string; dhanClientId?: string; dhanAccessToken?: string }
): Promise<OptionChainSnapshot> {
  const step = symbol === 'BANKNIFTY' ? 100 : symbol === 'MIDCPNIFTY' ? 25 : 50;
  const expiryFallback = getNextThursdayIso();

  // 1. Try Authorized Upstox Option Chain API if token configured
  const upstoxToken = userCreds?.upstoxToken || process.env.UPSTOX_ACCESS_TOKEN || '';
  if (upstoxToken) {
    try {
      const keyMap: Record<OptionChainSnapshot['symbol'], string> = {
        NIFTY: 'NSE_INDEX|Nifty 50',
        BANKNIFTY: 'NSE_INDEX|Nifty Bank',
        FINNIFTY: 'NSE_INDEX|Nifty Fin Service',
        MIDCPNIFTY: 'NSE_INDEX|NIFTY MID SELECT',
      };
      const url = `https://api.upstox.com/v2/option/chain?instrument_key=${encodeURIComponent(
        keyMap[symbol]
      )}&expiry_date=${expiryFallback}`;
      const res = await fetch(url, {
        headers: { Accept: 'application/json', Authorization: `Bearer ${upstoxToken}` },
        cache: 'no-store',
        signal: AbortSignal.timeout(7000),
      });
      if (res.ok) {
        const json = await res.json();
        const data = json?.data;
        if (Array.isArray(data) && data.length > 0) {
          const spot = Number(data[0]?.underlying_spot_price || spotHint || 0);
          const atm = Math.round(spot / step) * step;
          const daysToExp = Math.max(1, Math.ceil((new Date(expiryFallback).getTime() - Date.now()) / 86400_000));
          const rows: OptionStrikeRow[] = data
            .filter((d: any) => Math.abs(Number(d.strike_price) - atm) <= step * 8)
            .map((d: any) => {
              const strike = Number(d.strike_price);
              const cIv = Number(d.call_options?.option_greeks?.iv || 15);
              const pIv = Number(d.put_options?.option_greeks?.iv || 15);
              const cGreeks = calculateBlackScholesGreeks({ spot, strike, daysToExpiry: daysToExp, ivPct: cIv, type: 'CE' });
              const pGreeks = calculateBlackScholesGreeks({ spot, strike, daysToExpiry: daysToExp, ivPct: pIv, type: 'PE' });
              return {
                strike,
                callOi: Number(d.call_options?.market_data?.oi || 0),
                callChangeOi: Number(d.call_options?.market_data?.oi || 0) - Number(d.call_options?.market_data?.prev_oi || 0),
                callVolume: Number(d.call_options?.market_data?.volume || 0),
                callIv: cIv,
                callLtp: Number(d.call_options?.market_data?.ltp || 0),
                callBid: Number(d.call_options?.market_data?.bid_price || 0),
                callAsk: Number(d.call_options?.market_data?.ask_price || 0),
                callDelta: Number(d.call_options?.option_greeks?.delta ?? cGreeks.delta),
                callGamma: Number(d.call_options?.option_greeks?.gamma ?? cGreeks.gamma),
                callTheta: Number(d.call_options?.option_greeks?.theta ?? cGreeks.thetaDaily),
                callVega: Number(d.call_options?.option_greeks?.vega ?? cGreeks.vegaPerPct),
                putLtp: Number(d.put_options?.market_data?.ltp || 0),
                putBid: Number(d.put_options?.market_data?.bid_price || 0),
                putAsk: Number(d.put_options?.market_data?.ask_price || 0),
                putIv: pIv,
                putVolume: Number(d.put_options?.market_data?.volume || 0),
                putChangeOi: Number(d.put_options?.market_data?.oi || 0) - Number(d.put_options?.market_data?.prev_oi || 0),
                putOi: Number(d.put_options?.market_data?.oi || 0),
                putDelta: Number(d.put_options?.option_greeks?.delta ?? pGreeks.delta),
                putGamma: Number(d.put_options?.option_greeks?.gamma ?? pGreeks.gamma),
                putTheta: Number(d.put_options?.option_greeks?.theta ?? pGreeks.thetaDaily),
                putVega: Number(d.put_options?.option_greeks?.vega ?? pGreeks.vegaPerPct),
                isAtm: strike === atm,
              };
            });
          if (rows.length >= 3) {
            return buildAnalyzedOptionChain(symbol, spot, priceChangePct, rows, expiryFallback, daysToExp, vixHint || 15, 'UPSTOX_LIVE');
          }
        }
      }
    } catch {}
  }

  // 2. Try DhanHQ v2 Option Chain API if configured
  const dhanClientId = userCreds?.dhanClientId || process.env.DHAN_CLIENT_ID || '';
  const dhanToken = userCreds?.dhanAccessToken || process.env.DHAN_ACCESS_TOKEN || '';
  if (dhanClientId && dhanToken) {
    try {
      const scripMap: Record<OptionChainSnapshot['symbol'], number> = {
        NIFTY: 13,
        BANKNIFTY: 25,
        FINNIFTY: 27,
        MIDCPNIFTY: 442,
      };
      const res = await fetch('https://api.dhan.co/v2/optionchain', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'access-token': dhanToken,
          'client-id': dhanClientId,
        },
        body: JSON.stringify({
          UnderlyingScrip: scripMap[symbol],
          UnderlyingSeg: 'IDX_I',
          Expiry: expiryFallback,
        }),
        signal: AbortSignal.timeout(7000),
      });
      if (res.ok) {
        const json = await res.json();
        const oc = json?.data?.oc;
        const spot = Number(json?.data?.last_price || spotHint || 0);
        if (oc && typeof oc === 'object' && spot > 0) {
          const atm = Math.round(spot / step) * step;
          const daysToExp = Math.max(1, Math.ceil((new Date(expiryFallback).getTime() - Date.now()) / 86400_000));
          const rows: OptionStrikeRow[] = Object.entries(oc)
            .filter(([k]) => Math.abs(Number(k) - atm) <= step * 8)
            .sort(([a], [b]) => Number(a) - Number(b))
            .map(([strikeStr, val]: [string, any]) => {
              const strike = Number(strikeStr);
              const ce = val.ce || {};
              const pe = val.pe || {};
              const cIv = Number(ce.implied_volatility || 15);
              const pIv = Number(pe.implied_volatility || 15);
              const cGreeks = calculateBlackScholesGreeks({ spot, strike, daysToExpiry: daysToExp, ivPct: cIv, type: 'CE' });
              const pGreeks = calculateBlackScholesGreeks({ spot, strike, daysToExpiry: daysToExp, ivPct: pIv, type: 'PE' });
              return {
                strike,
                callOi: Number(ce.oi || 0),
                callChangeOi: Number(ce.oi || 0) - Number(ce.previous_oi || 0),
                callVolume: Number(ce.volume || 0),
                callIv: cIv,
                callLtp: Number(ce.last_price || 0),
                callBid: Number(ce.top_bid_price || 0),
                callAsk: Number(ce.top_ask_price || 0),
                callDelta: Number(ce.greeks?.delta ?? cGreeks.delta),
                callGamma: Number(ce.greeks?.gamma ?? cGreeks.gamma),
                callTheta: Number(ce.greeks?.theta ?? cGreeks.thetaDaily),
                callVega: Number(ce.greeks?.vega ?? cGreeks.vegaPerPct),
                putLtp: Number(pe.last_price || 0),
                putBid: Number(pe.top_bid_price || 0),
                putAsk: Number(pe.top_ask_price || 0),
                putIv: pIv,
                putVolume: Number(pe.volume || 0),
                putChangeOi: Number(pe.oi || 0) - Number(pe.previous_oi || 0),
                putOi: Number(pe.oi || 0),
                putDelta: Number(pe.greeks?.delta ?? pGreeks.delta),
                putGamma: Number(pe.greeks?.gamma ?? pGreeks.gamma),
                putTheta: Number(pe.greeks?.theta ?? pGreeks.thetaDaily),
                putVega: Number(pe.greeks?.vega ?? pGreeks.vegaPerPct),
                isAtm: strike === atm,
              };
            });
          if (rows.length >= 3) {
            return buildAnalyzedOptionChain(symbol, spot, priceChangePct, rows, expiryFallback, daysToExp, vixHint || 15, 'DHAN_LIVE');
          }
        }
      }
    } catch {}
  }

  // 3. Try Direct Official NSE Option Chain Endpoint (session cookie warm-up)
  try {
    const homeRes = await fetch('https://www.nseindia.com', {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/128.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    const cookies = homeRes.headers.get('set-cookie') || '';
    const ocRes = await fetch(
      `https://www.nseindia.com/api/option-chain-indices?symbol=${encodeURIComponent(symbol)}`,
      {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/128.0.0.0 Safari/537.36',
          Accept: 'application/json',
          Referer: 'https://www.nseindia.com/option-chain',
          ...(cookies ? { Cookie: cookies } : {}),
        },
        cache: 'no-store',
        signal: AbortSignal.timeout(6000),
      }
    );

    if (ocRes.ok) {
      const json = await ocRes.json();
      const underlying = Number(json?.records?.underlyingValue || 0);
      const rawData = json?.filtered?.data;
      const expiryDate = json?.records?.expiryDates?.[0] || expiryFallback;
      if (underlying > 0 && Array.isArray(rawData) && rawData.length > 0) {
        const atm = Math.round(underlying / step) * step;
        const daysToExp = Math.max(1, Math.ceil((new Date(expiryDate).getTime() - Date.now()) / 86400_000));
        const nearby = rawData
          .filter((d: any) => Math.abs(Number(d.strikePrice) - atm) <= step * 8)
          .map((d: any): OptionStrikeRow => {
            const strike = Number(d.strikePrice);
            const cIv = Number(d.CE?.impliedVolatility || vixHint || 15);
            const pIv = Number(d.PE?.impliedVolatility || vixHint || 15);
            const cG = calculateBlackScholesGreeks({ spot: underlying, strike, daysToExpiry: daysToExp, ivPct: cIv, type: 'CE' });
            const pG = calculateBlackScholesGreeks({ spot: underlying, strike, daysToExpiry: daysToExp, ivPct: pIv, type: 'PE' });
            return {
              strike,
              callOi: Number(d.CE?.openInterest || 0),
              callChangeOi: Number(d.CE?.changeinOpenInterest || 0),
              callVolume: Number(d.CE?.totalTradedVolume || 0),
              callIv: cIv,
              callLtp: Number(d.CE?.lastPrice || 0),
              callBid: Number(d.CE?.bidprice || 0),
              callAsk: Number(d.CE?.askPrice || 0),
              callDelta: cG.delta,
              callGamma: cG.gamma,
              callTheta: cG.thetaDaily,
              callVega: cG.vegaPerPct,
              putLtp: Number(d.PE?.lastPrice || 0),
              putBid: Number(d.PE?.bidprice || 0),
              putAsk: Number(d.PE?.askPrice || 0),
              putIv: pIv,
              putVolume: Number(d.PE?.totalTradedVolume || 0),
              putChangeOi: Number(d.PE?.changeinOpenInterest || 0),
              putOi: Number(d.PE?.openInterest || 0),
              putDelta: pG.delta,
              putGamma: pG.gamma,
              putTheta: pG.thetaDaily,
              putVega: pG.vegaPerPct,
              isAtm: strike === atm,
            };
          });

        if (nearby.length >= 5) {
          return buildAnalyzedOptionChain(symbol, underlying, priceChangePct, nearby, expiryDate, daysToExp, vixHint || 15, 'NSE_LIVE');
        }
      }
    }
  } catch {}

  // ZERO-FABRICATION POLICY (Section 5 & 15):
  // Never invent option strikes/OI/prices when authorized feeds are unavailable.
  const realSpot = spotHint || 0;
  return {
    available: false,
    symbol,
    spotPrice: realSpot,
    expiryDate: expiryFallback,
    daysToExpiry: 1,
    dataSource: 'UNAVAILABLE_REQUIRES_BROKER_FEED',
    diagnosticMessage:
      'Live NSE Option Chain feed unavailable from this server IP without broker credentials. Connect Upstox or DhanHQ in /brokers (or set UPSTOX_ACCESS_TOKEN / DHAN_ACCESS_TOKEN) to stream live Option Chain OI & Greeks. Synthetic OI fabrication is strictly disabled.',
    totalCallOi: 0,
    totalPutOi: 0,
    totalCallChangeOi: 0,
    totalPutChangeOi: 0,
    pcr: 0,
    maxPainStrike: 0,
    callWallStrike: 0,
    putWallStrike: 0,
    atmStrike: realSpot > 0 ? Math.round(realSpot / step) * step : 0,
    atmIvPct: vixHint || 0,
    ivPercentile: 0,
    atmStraddlePrice: 0,
    impliedMovePct: 0,
    oiActivityRegime: 'NEUTRAL',
    oiBias: 'BALANCED_STRANGLE',
    rows: [],
    fetchedAt: new Date().toISOString(),
  };
}
