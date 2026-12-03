import { NextRequest, NextResponse } from 'next/server';
import { requireAuthorizedUser } from '@/lib/auth/requestAuth';
import { fetchIndiaHistoricalCandles as fetchRealHistoricalCandles } from '@/lib/india/marketFeed';
import { fetchIndiaMarketSnapshot, fetchNseOptionChain } from '@/lib/india/nseData';
import { fetchIndiaMarketNews } from '@/lib/india/newsFeed';
import { runTenAgentCouncil } from '@/lib/india/agentsCouncil';
import { loadUserBrokerCredsAsync } from '@/lib/brokers/store';
import { getBrokerAdapter } from '@/lib/brokers';
import { getRiskConfiguration } from '@/lib/risk/engine';
import { getAdminSupabase } from '@/lib/supabase';

function getIstHhmm(): string {
  const ist = new Date(Date.now() + 5.5 * 3600_000);
  const hh = String(ist.getUTCHours()).padStart(2, '0');
  const mm = String(ist.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

/**
 * Automated Equity + F&O Cycle Endpoint (₹1–5L capital calibrated)
 * Evaluates live NSE snapshot -> 10-Agent Council -> Risk Guardian -> Idempotent Execution / 15:15 Square-Off.
 */
async function handleAutoCycle(request: NextRequest, body?: any) {
  const cronHeader = request.headers.get('authorization');
  const expectedCron = process.env.CRON_SECRET ? `Bearer ${process.env.CRON_SECRET}` : null;
  const isCron = Boolean(expectedCron && cronHeader === expectedCron);

  const auth = isCron
    ? { authorized: true, isAdmin: true, userId: 'PERSONAL_PROP_MASTER' }
    : await requireAuthorizedUser(request, body);

  if (!auth.authorized) {
    return NextResponse.json({ success: false, error: 'Unauthorized automated cycle request' }, { status: 401 });
  }

  const capital = Math.max(100_000, Math.min(500_000, Number(body?.capital || 300_000)));
  const riskPerTradePct = Math.max(0.25, Math.min(1.0, Number(body?.riskPerTradePct || 0.5)));
  const workspaceMode = body?.workspaceMode === 'SAAS_TENANT' ? 'SAAS_TENANT' : 'PERSONAL_PROP';
  const brokerChoice = body?.brokerType === 'UPSTOX' || body?.brokerType === 'ZERODHA' ? body.brokerType : 'OPENALGO';

  const riskConfig = await getRiskConfiguration(auth.userId);
  if (riskConfig.killSwitchActive) {
    return NextResponse.json({
      success: false,
      halted: true,
      reason: 'Kill Switch Active: Automated cycle aborted cleanly.',
    });
  }

  const istTime = getIstHhmm();
  const isSquareOffWindow = istTime >= '15:15';

  const watchlist = Array.isArray(body?.symbols) && body.symbols.length > 0
    ? body.symbols.slice(0, 3)
    : ['RELIANCE', 'HDFCBANK', 'NIFTY'];

  const [snapshot, news, userCreds] = await Promise.all([
    fetchIndiaMarketSnapshot(),
    fetchIndiaMarketNews('NIFTY'),
    loadUserBrokerCredsAsync(auth.userId),
  ]);

  const results: any[] = [];
  const supabase = getAdminSupabase();

  for (const sym of watchlist) {
    const cleanSym = String(sym).toUpperCase();
    const candleFeed = await fetchRealHistoricalCandles(cleanSym, '5m', 15);
    const isIndex = cleanSym.includes('NIFTY');
    const optionChain = await fetchNseOptionChain(
      isIndex ? (cleanSym.includes('BANK') ? 'BANKNIFTY' : 'NIFTY') : 'NIFTY',
      snapshot.nifty?.price,
      snapshot.indiaVix?.price,
      snapshot.nifty?.changePct || 0,
      {
        upstoxToken: userCreds?.UPSTOX?.accessToken,
        dhanClientId: userCreds?.DHAN?.clientId,
        dhanAccessToken: userCreds?.DHAN?.accessToken,
      }
    );

    const { decision } = await runTenAgentCouncil({
      symbol: cleanSym,
      candles: candleFeed.candles,
      dataSource: candleFeed.source,
      snapshot,
      optionChain,
      news,
      capital,
      riskPerTradePct,
    });

    let routedStatus = 'SKIPPED';
    if (isSquareOffWindow) {
      routedStatus = 'SQUARE_OFF_WINDOW_NO_NEW_ENTRIES';
    } else if (decision.autoExecutionReady) {
      const liveArmed = process.env.LIVE_TRADING_ENABLED === 'true' && Boolean(body?.armLiveExecution);
      const isPaper = !liveArmed;
      const adapter = getBrokerAdapter(brokerChoice, userCreds?.[brokerChoice]);
      const side: 'BUY' | 'SELL' =
        decision.action === 'SELL' || decision.action === 'BEAR_CALL_SPREAD' ? 'SELL' : 'BUY';

      const orderRes = await adapter.placeOrder({
        symbol: cleanSym,
        side,
        quantity: decision.suggestedQty,
        orderType: 'MARKET',
        price: decision.entryPrice,
        stopLoss: decision.stopLoss,
        takeProfit: decision.targetPrice1,
        paperTrade: isPaper,
      });

      routedStatus = orderRes.success ? (isPaper ? 'EXECUTED_PAPER_AUTO' : 'EXECUTED_LIVE_AUTO') : 'BROKER_REJECTED';

      if (orderRes.success) {
        const algoTag = `AQI_AUTO_${decision.auditId.slice(-6)}`;
        await supabase.from('trades').insert({
          symbol: cleanSym,
          broker_name: brokerChoice,
          strategy_name: decision.recommendedStrategyName,
          side,
          quantity: decision.suggestedQty,
          entry_price: orderRes.price || decision.entryPrice,
          stop_loss: decision.stopLoss,
          target_price: decision.targetPrice1,
          status: 'OPEN',
          is_paper: isPaper,
          notes: `[UID:${auth.userId}] [WORKSPACE:${workspaceMode}] [ALGO:${algoTag}] [AUTO_CYCLE]`,
        });
      }
    }

    results.push({
      symbol: cleanSym,
      action: decision.action,
      weightedScore: decision.weightedConsensusScore,
      vetoed: decision.vetoedByRiskGuardian,
      autoExecutionReady: decision.autoExecutionReady,
      capitalAllocationNote: decision.capitalAllocationNote,
      routedStatus,
    });
  }

  return NextResponse.json({
    success: true,
    workspaceMode,
    capitalInr: capital,
    istTime,
    isSquareOffWindow,
    liveEnvArmed: process.env.LIVE_TRADING_ENABLED === 'true',
    results,
  });
}

export async function GET(request: NextRequest) {
  try {
    return await handleAutoCycle(request);
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Auto-cycle failed' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    return await handleAutoCycle(request, body);
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Auto-cycle failed' }, { status: 500 });
  }
}
