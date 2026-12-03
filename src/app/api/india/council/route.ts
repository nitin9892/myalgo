import { NextRequest, NextResponse } from 'next/server';
import { requireAuthorizedUser } from '@/lib/auth/requestAuth';
import { fetchIndiaHistoricalCandles as fetchRealHistoricalCandles } from '@/lib/india/marketFeed';
import { fetchIndiaMarketSnapshot, fetchNseOptionChain } from '@/lib/india/nseData';
import { fetchIndiaMarketNews } from '@/lib/india/newsFeed';
import { runTenAgentCouncil } from '@/lib/india/agentsCouncil';
import { loadUserBrokerCredsAsync } from '@/lib/brokers/store';
import { getAdminSupabase } from '@/lib/supabase';

async function handleCouncilRequest(request: NextRequest, body?: any) {
  const auth = await requireAuthorizedUser(request, body);
  if (!auth.authorized) {
    return NextResponse.json(
      { success: false, error: auth.error || 'Unauthorized access code.' },
      { status: 401 }
    );
  }

  const sp = request.nextUrl.searchParams;
  const rawSymbol = String(body?.symbol || sp.get('symbol') || 'NIFTY').trim().toUpperCase();
  const timeframe = String(body?.timeframe || sp.get('timeframe') || '5m');
  const days = Math.max(5, Math.min(55, Number(body?.days || sp.get('days') || 20)));
  const capital = Math.max(50_000, Number(body?.capital || sp.get('capital') || 500_000));
  const riskPerTradePct = Math.max(0.1, Math.min(5, Number(body?.riskPerTradePct || sp.get('riskPerTradePct') || 0.5)));

  const ocSymbol: 'NIFTY' | 'BANKNIFTY' | 'FINNIFTY' | 'MIDCPNIFTY' =
    rawSymbol.includes('BANK')
      ? 'BANKNIFTY'
      : rawSymbol.includes('FIN')
        ? 'FINNIFTY'
        : rawSymbol.includes('MID')
          ? 'MIDCPNIFTY'
          : 'NIFTY';

  const [snapshot, candleFeed, news, userCreds] = await Promise.all([
    fetchIndiaMarketSnapshot(),
    fetchRealHistoricalCandles(rawSymbol, timeframe, days),
    fetchIndiaMarketNews(rawSymbol),
    loadUserBrokerCredsAsync(auth.userId),
  ]);

  const spotHint =
    ocSymbol === 'BANKNIFTY'
      ? snapshot.bankNifty?.price
      : ocSymbol === 'FINNIFTY'
        ? snapshot.finnifty?.price
        : ocSymbol === 'MIDCPNIFTY'
          ? snapshot.midcpnifty?.price
          : snapshot.nifty?.price;
  const changePct =
    ocSymbol === 'BANKNIFTY'
      ? snapshot.bankNifty?.changePct || 0
      : snapshot.nifty?.changePct || 0;
  const vixHint = snapshot.indiaVix?.price;

  const optionChain = await fetchNseOptionChain(ocSymbol, spotHint, vixHint, changePct, {
    upstoxToken: userCreds?.UPSTOX?.accessToken,
    dhanClientId: userCreds?.DHAN?.clientId,
    dhanAccessToken: userCreds?.DHAN?.accessToken,
  });

  const { decision, bestBacktest } = await runTenAgentCouncil({
    symbol: rawSymbol,
    candles: candleFeed.candles,
    dataSource: candleFeed.source,
    snapshot,
    optionChain,
    news,
    capital,
    riskPerTradePct,
  });

  // Persist immutable audit trail per user
  try {
    const supabase = getAdminSupabase();
    await supabase.from('system_logs').insert({
      level: decision.vetoedByRiskGuardian ? 'WARN' : 'INFO',
      source: 'INDIA_COUNCIL',
      message: `[UID:${auth.userId}] 10-Agent Council (${rawSymbol}): ${decision.action} | Weighted=${decision.weightedConsensusScore} | Veto=${decision.vetoedByRiskGuardian}`,
      metadata: {
        auditId: decision.auditId,
        userId: auth.userId,
        symbol: rawSymbol,
        action: decision.action,
        regime: decision.regime,
        vetoed: decision.vetoedByRiskGuardian,
        confidence: decision.confidence,
        optionChainLive: optionChain.available,
      },
    });
  } catch {}

  return NextResponse.json({
    success: true,
    planTier: auth.isAdmin ? 'INSTITUTIONAL' : auth.token?.plan_tier || 'PRO',
    symbol: rawSymbol,
    timeframe,
    candleSource: candleFeed.source,
    candleCount: candleFeed.candles.length,
    candles: candleFeed.candles.slice(-100),
    snapshot,
    optionChain,
    news,
    decision,
    bestBacktest,
  });
}

export async function GET(request: NextRequest) {
  try {
    return await handleCouncilRequest(request);
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to execute 10-Agent Council' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    return await handleCouncilRequest(request, body);
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to execute 10-Agent Council' },
      { status: 500 }
    );
  }
}
