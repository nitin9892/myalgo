import { Candle } from '../brokers/types';
import {
  AgentAssessment,
  AgentStance,
  CouncilDecision,
  IndiaMarketSnapshot,
  NewsFeedSummary,
  NseBacktestResult,
  NseStrategyId,
  OptionChainSnapshot,
} from './types';
import {
  computeStrategySignals,
  DEFAULT_NSE_PARAMS,
  NSE_STRATEGY_META,
  runHonestNseBacktest,
} from './strategies';

interface RunCouncilInput {
  symbol: string;
  candles: Candle[];
  dataSource: string;
  snapshot: IndiaMarketSnapshot;
  optionChain: OptionChainSnapshot;
  news: NewsFeedSummary;
  capital?: number;
  riskPerTradePct?: number;
}

function clampConfidence(val: number): number {
  return Number(Math.max(0.1, Math.min(0.95, val)).toFixed(2));
}

function getIstClock(): { dateTimeStr: string; hhmm: string; isWeekday: boolean } {
  const ist = new Date(Date.now() + 5.5 * 3600_000);
  const hh = String(ist.getUTCHours()).padStart(2, '0');
  const mm = String(ist.getUTCMinutes()).padStart(2, '0');
  const day = ist.getUTCDay();
  return {
    dateTimeStr: `${ist.toISOString().slice(0, 10)} ${hh}:${mm} IST`,
    hhmm: `${hh}:${mm}`,
    isWeekday: day >= 1 && day <= 5,
  };
}

async function enhanceCioNarrativeWithLlm(
  summaryContext: string
): Promise<{ text: string | null; provider: string }> {
  const geminiKey = process.env.GEMINI_API_KEY;
  if (geminiKey) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${geminiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  {
                    text: `You are the CIO Synthesizer of an Indian NSE institutional quant trading desk. Write a concise, sharp 2-sentence institutional execution brief summarizing the 10-agent council findings below. Never promise guaranteed returns or override Risk Guardian.\n\n${summaryContext}`,
                  },
                ],
              },
            ],
          }),
        }
      );
      const json = await res.json();
      const text = json?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (text) return { text, provider: 'Gemini Flash CIO' };
    } catch {}
  }

  const openaiKey = process.env.OPENAI_API_KEY;
  if (openaiKey) {
    try {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          max_tokens: 140,
          messages: [
            {
              role: 'system',
              content:
                'You are the CIO Synthesizer on an Indian NSE quant desk. Summarize in 2 crisp sentences without promising profits or overriding Risk Guardian.',
            },
            { role: 'user', content: summaryContext },
          ],
        }),
      });
      const json = await res.json();
      const text = json?.choices?.[0]?.message?.content?.trim();
      if (text) return { text, provider: 'OpenAI GPT-4o-mini CIO' };
    } catch {}
  }

  return { text: null, provider: 'Deterministic Quant Synthesizer' };
}

/**
 * Orchestrates all 10 collaborative agents from AI-QUANT-INDIA/docs/agent-roster.md:
 * 7 Specialist Analysts -> Risk Guardian (Independent Veto) & Performance Auditor -> CIO Final Synthesizer.
 */
export async function runTenAgentCouncil(input: RunCouncilInput): Promise<{
  decision: CouncilDecision;
  bestBacktest: NseBacktestResult;
}> {
  const { symbol, candles, dataSource, snapshot, optionChain, news } = input;
  const capital = input.capital || DEFAULT_NSE_PARAMS.capital;
  const riskPerTradePct = input.riskPerTradePct || DEFAULT_NSE_PARAMS.riskPerTradePct;
  const nowUtc = new Date().toISOString();
  const istClock = getIstClock();

  const metrics = computeStrategySignals(candles, { ...DEFAULT_NSE_PARAMS, symbol });
  const n = candles.length;
  const lastCandle = candles[n - 1] || { open: 0, high: 0, low: 0, close: 0, volume: 0, timestamp: Date.now() };
  const spot = lastCandle.close || snapshot.nifty?.price || 0;
  const lastEmaFast = metrics.emaFast[n - 1] || spot;
  const lastEmaSlow = metrics.emaSlow[n - 1] || spot;
  const lastRsi = metrics.rsi[n - 1] || 50;
  const lastAdx = metrics.adx[n - 1] || 18;
  const lastAtr = metrics.atr[n - 1] || spot * 0.008;
  const lastVwap = metrics.vwap[n - 1] || spot;
  const vix = snapshot.indiaVix?.price || 14.5;

  // Run honest comparative backtests across top Indian strategies to arm Quant & Performance Auditor
  const candidateIds: NseStrategyId[] = ['NSE_EMA_MOMENTUM', 'NSE_ORB_VWAP_ALPHA', 'NSE_FVG_INSTITUTIONAL'];
  const backtests = await Promise.all(
    candidateIds.map((id) =>
      runHonestNseBacktest(
        { ...DEFAULT_NSE_PARAMS, strategyId: id, symbol, capital, riskPerTradePct },
        { candles, source: dataSource }
      )
    )
  );
  const bestBacktest = [...backtests].sort((a, b) => b.profitFactor - a.profitFactor || b.netPnl - a.netPnl)[0];

  // --------------------------------------------------------------------------
  // STAGE 1: 7 SPECIALIST RESEARCH AGENTS
  // --------------------------------------------------------------------------

  // Agent 1: Market Structure & Regime
  let regime: CouncilDecision['regime'] = 'RANGEBOUND';
  let regimeStance: AgentStance = 'neutral';
  let regimeScore = 0;
  if (vix >= 21 || news.highImpactMacroFlags.length >= 2) {
    regime = 'HIGH_VOLATILITY_EVENT';
    regimeStance = lastEmaFast < lastEmaSlow ? 'bearish' : 'neutral';
    regimeScore = vix >= 23 ? -35 : 0;
  } else if (lastAdx >= 22 && lastEmaFast > lastEmaSlow && spot > lastEmaSlow) {
    regime = 'TRENDING_BULL';
    regimeStance = 'bullish';
    regimeScore = 70;
  } else if (lastAdx >= 22 && lastEmaFast < lastEmaSlow && spot < lastEmaSlow) {
    regime = 'TRENDING_BEAR';
    regimeStance = 'bearish';
    regimeScore = -70;
  }
  const agent1: AgentAssessment = {
    agentNumber: 1,
    agentName: 'Market Structure & Regime',
    roleTitle: 'Macro Trend & Volatility Classifier',
    instrumentKey: symbol,
    stance: regimeStance,
    confidence: clampConfidence(0.55 + Math.min(0.35, Math.abs(lastAdx - 20) / 30)),
    scoreContribution: regimeScore,
    evidence: [
      `Classified market regime as ${regime} (ADX=${lastAdx.toFixed(1)}, India VIX=${vix.toFixed(2)})`,
      `EMA20 (${lastEmaFast.toFixed(2)}) vs EMA50 (${lastEmaSlow.toFixed(2)}) spread ${(
        ((lastEmaFast - lastEmaSlow) / Math.max(1, lastEmaSlow)) *
        100
      ).toFixed(2)}%`,
    ],
    risks: [
      vix >= 20 ? 'Elevated India VIX increases stop-hunt wicks' : 'Watch sudden ADX compression near midday IST',
    ],
    asOfUtc: nowUtc,
  };

  // Agent 2: Technical Research
  const techVotes =
    (spot > lastEmaFast ? 1 : -1) +
    (lastEmaFast > lastEmaSlow ? 1 : -1) +
    (spot > lastVwap ? 1 : -1) +
    (lastRsi >= 54 ? 1 : lastRsi <= 46 ? -1 : 0);
  const techStance: AgentStance = techVotes >= 2 ? 'bullish' : techVotes <= -2 ? 'bearish' : 'neutral';
  const agent2: AgentAssessment = {
    agentNumber: 2,
    agentName: 'Technical Research',
    roleTitle: 'Multi-Indicator Price & VWAP Analyst',
    instrumentKey: symbol,
    stance: techStance,
    confidence: clampConfidence(0.45 + Math.abs(techVotes) * 0.11),
    scoreContribution: techVotes * 20,
    evidence: [
      `Spot ₹${spot.toFixed(2)} is ${spot >= lastVwap ? 'ABOVE' : 'BELOW'} Session VWAP (₹${lastVwap.toFixed(2)})`,
      `RSI(14) = ${lastRsi.toFixed(1)} | ATR(14) = ₹${lastAtr.toFixed(2)} (${((lastAtr / Math.max(1, spot)) * 100).toFixed(2)}%)`,
    ],
    risks: [
      lastRsi > 70
        ? 'RSI overbought (>70): avoid chasing extended breakout candles'
        : lastRsi < 30
          ? 'RSI oversold (<30): snapback bounce risk on shorts'
          : 'Confirm bar close beyond key VWAP before entry',
    ],
    asOfUtc: nowUtc,
  };

  // Agent 3: News & Macro Intelligence
  const cleanSym = symbol.toUpperCase().replace('.NS', '');
  const tickerNews = news.items.filter((i) => i.matchedTickers.includes(cleanSym));
  const newsStance: AgentStance =
    news.items.length === 0
      ? 'insufficient_data'
      : news.aggregateScore >= 0.15
        ? 'bullish'
        : news.aggregateScore <= -0.15
          ? 'bearish'
          : 'neutral';
  const topHeadline = (tickerNews[0] || news.items[0])?.title || 'No live RSS headlines fetched';
  const agent3: AgentAssessment = {
    agentNumber: 3,
    agentName: 'News & Macro Intelligence',
    roleTitle: 'NSE Announcements, RBI & Earnings Monitor',
    instrumentKey: symbol,
    stance: newsStance,
    confidence: clampConfidence(news.items.length > 0 ? 0.52 + Math.abs(news.aggregateScore) * 0.35 : 0.25),
    scoreContribution: Math.round(news.aggregateScore * 65),
    evidence: [
      `Analyzed ${news.items.length} live Indian market headlines (${news.bullishCount} bullish / ${news.bearishCount} bearish)`,
      `Lead catalyst: "${topHeadline.slice(0, 90)}${topHeadline.length > 90 ? '...' : ''}"`,
    ],
    risks:
      news.highImpactMacroFlags.length > 0
        ? news.highImpactMacroFlags
        : ['No immediate RBI/Fed trading blackout headline detected in live RSS scan'],
    asOfUtc: nowUtc,
  };

  // Agent 4: Options Chain Intelligence
  const optStance: AgentStance =
    optionChain.pcr >= 1.15 ? 'bullish' : optionChain.pcr <= 0.85 ? 'bearish' : 'neutral';
  const optScore = optionChain.pcr >= 1.15 ? 60 : optionChain.pcr <= 0.85 ? -60 : 0;
  const agent4: AgentAssessment = {
    agentNumber: 4,
    agentName: 'Options Chain Intelligence',
    roleTitle: 'OI Walls, PCR, Max Pain & IV Skew Specialist',
    instrumentKey: optionChain.symbol,
    stance: optStance,
    confidence: clampConfidence(optionChain.dataSource === 'NSE_LIVE' ? 0.78 : 0.62),
    scoreContribution: optScore,
    evidence: [
      `${optionChain.symbol} Chain [${optionChain.dataSource}]: PCR=${optionChain.pcr}, Call Wall=${optionChain.callWallStrike}, Put Wall=${optionChain.putWallStrike}`,
      `Max Pain=${optionChain.maxPainStrike} | ATM Straddle=₹${optionChain.atmStraddlePrice} (±${optionChain.impliedMovePct}% implied range)`,
    ],
    risks: [
      `Watch pinning magnetism toward Max Pain (${optionChain.maxPainStrike}) approaching Thursday expiry (${optionChain.expiryDate})`,
    ],
    asOfUtc: nowUtc,
  };

  // Agent 5: Volume & Order Flow
  let avgVol20 = 0;
  const startV = Math.max(0, n - 21);
  for (let i = startV; i < n - 1; i++) avgVol20 += candles[i].volume || 0;
  const countV = Math.max(1, n - 1 - startV);
  avgVol20 /= countV;
  const rvol = avgVol20 > 0 ? (lastCandle.volume || 0) / avgVol20 : 1.0;
  const barRange = Math.max(0.01, lastCandle.high - lastCandle.low);
  const closePos = (lastCandle.close - lastCandle.low) / barRange; // 1 = buyers closed on high
  const flowStance: AgentStance =
    rvol >= 1.1 && closePos >= 0.65 ? 'bullish' : rvol >= 1.1 && closePos <= 0.35 ? 'bearish' : 'neutral';
  const flowScore = flowStance === 'bullish' ? 45 : flowStance === 'bearish' ? -45 : 0;
  const agent5: AgentAssessment = {
    agentNumber: 5,
    agentName: 'Volume & Order Flow',
    roleTitle: 'RVOL Expansion & Candle Absorption Tracker',
    instrumentKey: symbol,
    stance: flowStance,
    confidence: clampConfidence(0.5 + Math.min(0.3, Math.abs(closePos - 0.5) * 0.6)),
    scoreContribution: flowScore,
    evidence: [
      `Latest bar RVOL=${rvol.toFixed(2)}x vs 20-bar mean | Close range position=${(closePos * 100).toFixed(0)}%`,
      `Price vs VWAP delta: ${(((spot - lastVwap) / Math.max(1, lastVwap)) * 100).toFixed(2)}% institutional skew`,
    ],
    risks: [rvol < 0.75 ? 'Low relative volume warns against false breakout sweeps' : 'Monitor liquidity absorption near round levels'],
    asOfUtc: nowUtc,
  };

  // Agent 6: Quant Research
  const recommendedStrategyId: NseStrategyId =
    regime === 'RANGEBOUND'
      ? 'NSE_OPT_REGIME_SPREAD'
      : bestBacktest.strategyId;
  const quantStance: AgentStance =
    bestBacktest.profitFactor >= 1.15 ? techStance : 'neutral';
  const quantScore = quantStance === 'bullish' ? 50 : quantStance === 'bearish' ? -50 : 0;
  const agent6: AgentAssessment = {
    agentNumber: 6,
    agentName: 'Quant Research',
    roleTitle: 'Strategy Selection & Statistical Edge Scorer',
    instrumentKey: symbol,
    stance: quantStance,
    confidence: clampConfidence(bestBacktest.tradesCount >= 3 ? Math.min(0.85, 0.45 + bestBacktest.winRatePct / 200) : 0.4),
    scoreContribution: quantScore,
    evidence: [
      `Top historical NSE engine: ${NSE_STRATEGY_META[recommendedStrategyId].name} (PF=${bestBacktest.profitFactor}, Win=${bestBacktest.winRatePct}%)`,
      `Backtest Sharpe=${bestBacktest.sharpeDailyAnnualised} across ${bestBacktest.tradesCount} simulated trades (${dataSource})`,
    ],
    risks: [
      bestBacktest.tradesCount < 3
        ? 'Small sample trade count on short intraday lookback'
        : `Historical Max Drawdown: ${bestBacktest.maxDrawdownPct}%`,
    ],
    asOfUtc: nowUtc,
  };

  // Agent 7: Sentiment & FII/DII Flow Proxy
  const breadthStance: AgentStance =
    snapshot.breadthPct >= 62 ? 'bullish' : snapshot.breadthPct <= 38 ? 'bearish' : 'neutral';
  const breadthScore = Math.round((snapshot.breadthPct - 50) * 1.1);
  const agent7: AgentAssessment = {
    agentNumber: 7,
    agentName: 'Sentiment & FII/DII Proxy',
    roleTitle: 'NSE Bluechip Breadth & VIX Stress Analyst',
    instrumentKey: symbol,
    stance: breadthStance,
    confidence: clampConfidence(0.5 + Math.abs(snapshot.breadthPct - 50) / 100),
    scoreContribution: breadthScore,
    evidence: [
      `NSE Top Bluechips Breadth: ${snapshot.advances} Advancing vs ${snapshot.declines} Declining (${snapshot.breadthPct}% positive)`,
      `NIFTY (${snapshot.nifty?.changePct ?? 0}%) & BANKNIFTY (${snapshot.bankNifty?.changePct ?? 0}%) cross-sector alignment`,
    ],
    risks: ['NIFTY vs BANKNIFTY divergence weakens index trend follow-through'],
    asOfUtc: nowUtc,
  };

  // --------------------------------------------------------------------------
  // STAGE 2: RISK GUARDIAN (INDEPENDENT VETO) & PERFORMANCE AUDITOR
  // --------------------------------------------------------------------------
  const vetoReasons: string[] = [];
  if (n < 50) vetoReasons.push(`Insufficient historical bars (${n}/50) for reliable EMA50/ADX calculation`);
  if (spot <= 0 || lastAtr <= 0) vetoReasons.push('Invalid zero/negative price or ATR telemetry');
  if (vix >= 26) vetoReasons.push(`Extreme India VIX (${vix.toFixed(2)} >= 26) triggers automated volatility circuit veto`);
  if (riskPerTradePct > 2.5) vetoReasons.push(`Requested risk (${riskPerTradePct}%) exceeds 2.5% desk cap`);

  const riskVeto = vetoReasons.length > 0;
  const agent8: AgentAssessment = {
    agentNumber: 8,
    agentName: 'Risk Guardian (Deterministic Veto)',
    roleTitle: 'Independent Pre-Trade & Portfolio Gatekeeper',
    instrumentKey: symbol,
    stance: riskVeto ? 'neutral' : techStance,
    confidence: 0.95,
    scoreContribution: 0, // Risk Guardian vetoes independently rather than voting direction
    vetoTriggered: riskVeto,
    evidence: [
      riskVeto
        ? `VETO TRIGGERED: ${vetoReasons.join('; ')}`
        : `ALL PRE-TRADE GATES PASSED • Sizing @ ${riskPerTradePct}% (₹${((capital * riskPerTradePct) / 100).toLocaleString('en-IN')} max risk)`,
      `Session Clock: ${istClock.dateTimeStr} | Intraday Cutoffs: 14:45 Entry / 15:15 Square-off`,
    ],
    risks: vetoReasons.length > 0 ? vetoReasons : ['Enforce mandatory 15:15 IST intraday square-off'],
    asOfUtc: nowUtc,
  };

  const perfHealthy = bestBacktest.profitFactor >= 0.9 || bestBacktest.tradesCount === 0;
  const agent9: AgentAssessment = {
    agentNumber: 9,
    agentName: 'Performance Auditor',
    roleTitle: 'Rolling Strategy Expectancy & Slippage Auditor',
    instrumentKey: symbol,
    stance: perfHealthy ? 'neutral' : 'bearish',
    confidence: 0.72,
    scoreContribution: perfHealthy ? 10 : -20,
    evidence: [
      `Audited expectancy: ₹${bestBacktest.expectancyPerTrade}/trade after 0.03% brokerage + 0.02% slippage/side`,
      `Exit distribution: ${JSON.stringify(bestBacktest.exitReasons)}`,
    ],
    risks: [perfHealthy ? 'Slippage model within tolerance (2 bps)' : 'Strategy profit factor below 0.90; size down to 0.25%'],
    asOfUtc: nowUtc,
  };

  // --------------------------------------------------------------------------
  // STAGE 3: CIO / RESEARCH SYNTHESIZER (FINAL DECISION)
  // --------------------------------------------------------------------------
  const earlyAgents = [agent1, agent2, agent3, agent4, agent5, agent6, agent7, agent8, agent9];
  const weightedScore = earlyAgents.reduce((sum, a) => sum + a.scoreContribution, 0);
  const bullAgents = earlyAgents.filter((a) => a.stance === 'bullish');
  const bearAgents = earlyAgents.filter((a) => a.stance === 'bearish');
  const neutralAgents = earlyAgents.filter((a) => a.stance === 'neutral' || a.stance === 'insufficient_data');

  let action: CouncilDecision['action'] = 'NO_TRADE';
  let cioStance: AgentStance = 'neutral';
  let optionsPlay = 'Standby (Cash / No New Option Exposure)';

  if (!riskVeto) {
    if (regime === 'RANGEBOUND' && Math.abs(weightedScore) < 95) {
      action = 'OPTIONS_IRON_CONDOR';
      cioStance = 'neutral';
      optionsPlay = `Sell Iron Condor between Put Wall ${optionChain.putWallStrike} PE & Call Wall ${optionChain.callWallStrike} CE (Hedged Wings)`;
    } else if (weightedScore >= 85) {
      action = 'BUY';
      cioStance = 'bullish';
      optionsPlay =
        optionChain.pcr >= 1.1
          ? `Bull Put Credit Spread (${optionChain.putWallStrike}/${optionChain.putWallStrike - 100} PE) or ATM Call Debit Spread`
          : `Long Futures / Cash Momentum + ATM ${optionChain.atmStrike} CE`;
    } else if (weightedScore <= -85) {
      action = 'SELL';
      cioStance = 'bearish';
      optionsPlay =
        optionChain.pcr <= 0.9
          ? `Bear Call Credit Spread (${optionChain.callWallStrike}/${optionChain.callWallStrike + 100} CE)`
          : `Short Futures + ATM ${optionChain.atmStrike} PE`;
    } else if (weightedScore >= 35) {
      action = 'BULL_PUT_SPREAD';
      cioStance = 'bullish';
      optionsPlay = `Mild Bullish Bias: Bull Put Spread anchored below Max Pain (${optionChain.maxPainStrike})`;
    } else if (weightedScore <= -35) {
      action = 'BEAR_CALL_SPREAD';
      cioStance = 'bearish';
      optionsPlay = `Mild Bearish Bias: Bear Call Spread capped above Call Wall (${optionChain.callWallStrike})`;
    }
  }

  const isShortAction = action === 'SELL' || action === 'BEAR_CALL_SPREAD';
  const slDist = Math.max(spot * 0.002, lastAtr * 1.5);
  const entryPrice = Number(spot.toFixed(2));
  const stopLoss = Number((isShortAction ? entryPrice + slDist : entryPrice - slDist).toFixed(2));
  const targetPrice = Number((isShortAction ? entryPrice - slDist * 2.2 : entryPrice + slDist * 2.2).toFixed(2));
  const riskAmountInr = Number(((capital * riskPerTradePct) / 100).toFixed(2));
  const suggestedQty = Math.max(
    1,
    Math.min(
      Math.floor(riskAmountInr / Math.max(1, slDist)),
      Math.floor((capital * DEFAULT_NSE_PARAMS.maxLeverage) / Math.max(1, entryPrice))
    )
  );
  const overallConfidence = clampConfidence(0.42 + Math.min(0.45, Math.abs(weightedScore) / 300));

  const deterministicSummary = riskVeto
    ? `Risk Guardian VETOED execution for ${symbol}: ${vetoReasons.join('; ')}. All 10 agents paused into Capital Preservation mode.`
    : `10-Agent Council synthesized score ${weightedScore} (${bullAgents.length} Bullish, ${bearAgents.length} Bearish) in ${regime} regime. Recommended Action: ${action} using ${NSE_STRATEGY_META[recommendedStrategyId].name} with Risk Guardian PASS.`;

  const llmResult = await enhanceCioNarrativeWithLlm(
    `Symbol=${symbol}, Regime=${regime}, Action=${action}, Score=${weightedScore}, VIX=${vix}, PCR=${optionChain.pcr}, RiskVeto=${riskVeto}, Summary=${deterministicSummary}`
  );

  const agent10: AgentAssessment = {
    agentNumber: 10,
    agentName: 'CIO / Research Synthesizer',
    roleTitle: 'Final Consensus & Allocation Decision Lead',
    instrumentKey: symbol,
    stance: cioStance,
    confidence: overallConfidence,
    scoreContribution: weightedScore,
    evidence: [
      `Final Council Score: ${weightedScore} | Consensus: ${bullAgents.length} Bull / ${bearAgents.length} Bear / ${neutralAgents.length} Neutral`,
      `Action: ${action} | Strategy: ${NSE_STRATEGY_META[recommendedStrategyId].name}`,
      `Options Desk Structure: ${optionsPlay}`,
    ],
    risks: riskVeto ? vetoReasons : ['Subject to real-time Option Chain OI shift & 15:15 IST square-off discipline'],
    asOfUtc: nowUtc,
  };

  const allAgents = [...earlyAgents, agent10];

  return {
    bestBacktest,
    decision: {
      auditId: `CNL-${Date.now().toString(36).toUpperCase()}`,
      symbol,
      asOfIst: istClock.dateTimeStr,
      regime,
      action,
      recommendedStrategyId,
      recommendedStrategyName: NSE_STRATEGY_META[recommendedStrategyId].name,
      optionsPlay,
      entryPrice,
      stopLoss,
      targetPrice,
      suggestedQty,
      riskAmountInr,
      confidence: overallConfidence,
      vetoedByRiskGuardian: riskVeto,
      vetoReason: riskVeto ? vetoReasons.join(' | ') : null,
      bullCount: bullAgents.length + (cioStance === 'bullish' ? 1 : 0),
      bearCount: bearAgents.length + (cioStance === 'bearish' ? 1 : 0),
      neutralCount: neutralAgents.length + (cioStance === 'neutral' ? 1 : 0),
      executiveSummary: llmResult.text || deterministicSummary,
      llmEnhanced: Boolean(llmResult.text),
      llmProvider: llmResult.provider,
      bullCase: bullAgents.flatMap((a) => a.evidence).slice(0, 4),
      bearCase: bearAgents.flatMap((a) => a.evidence).slice(0, 4),
      agents: allAgents,
    },
  };
}
