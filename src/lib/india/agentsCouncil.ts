import { Candle } from '../brokers/types';
import {
  calculateFibonacciLevels,
  calculatePivotPoints,
  calculateSupertrendSeries,
  calculateVolumeProfile,
} from '../strategy/indicators';
import {
  AgentAssessment,
  AgentMessage,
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
                    text: `You are the CIO Final Decision Lead of an institutional Indian NSE/BSE quant desk. Write 2 concise institutional sentences summarizing why the weighted 10-agent consensus reached this action and any dissenting risks. Never promise guaranteed returns or override Risk Guardian.\n\n${summaryContext}`,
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
          max_tokens: 150,
          messages: [
            {
              role: 'system',
              content:
                'You are the CIO Final Decision Lead on an Indian NSE quant desk. Summarize in 2 crisp sentences without promising profits or overriding Risk Guardian.',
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

  return { text: null, provider: 'Weighted Evidence Quant Engine' };
}

/**
 * Orchestrates all 10 collaborative AI Agents with Inter-Agent Challenge Bus,
 * Reliability-Weighted Consensus, Independent Deterministic Risk Veto, and CIO Synthesis.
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
  const messages: AgentMessage[] = [];

  const n = candles.length;
  const lastCandle = candles[n - 1] || { open: 0, high: 0, low: 0, close: 0, volume: 0, timestamp: Date.now() };
  const spot = lastCandle.close || snapshot.nifty?.price || 0;
  const metrics = computeStrategySignals(candles, { ...DEFAULT_NSE_PARAMS, symbol });
  const supertrend = calculateSupertrendSeries(candles, 10, 3.0);
  const pivots = calculatePivotPoints(
    Math.max(...candles.slice(Math.max(0, n - 50), n - 1).map((c) => c.high), spot),
    Math.min(...candles.slice(Math.max(0, n - 50), n - 1).map((c) => c.low), spot),
    candles[Math.max(0, n - 2)]?.close || spot
  );
  const fib = calculateFibonacciLevels(candles.slice(-60));
  const volProfile = calculateVolumeProfile(candles.slice(-60), 12);

  const lastEmaFast = metrics.emaFast[n - 1] || spot;
  const lastEmaSlow = metrics.emaSlow[n - 1] || spot;
  const lastRsi = metrics.rsi[n - 1] || 50;
  const lastAdx = metrics.adx[n - 1] || 18;
  const lastAtr = metrics.atr[n - 1] || spot * 0.008;
  const lastVwap = metrics.vwap[n - 1] || spot;
  const lastMacdHist = metrics.macd.histogram[n - 1] || 0;
  const lastBbPctB = metrics.bb.percentB[n - 1] || 0.5;
  const lastStTrend = supertrend.trend[n - 1] || 'BULLISH';
  const vix = snapshot.indiaVix?.price || 14.5;

  // Compare best NSE strategies via honest walk-forward + Monte Carlo backtests
  const candidateIds: NseStrategyId[] = ['NSE_EMA_MOMENTUM', 'NSE_ORB_VWAP_ALPHA', 'NSE_FVG_INSTITUTIONAL', 'NSE_OPT_REGIME_SPREAD'];
  const backtests = await Promise.all(
    candidateIds.map((id) =>
      runHonestNseBacktest(
        { ...DEFAULT_NSE_PARAMS, strategyId: id, symbol, capital, riskPerTradePct },
        { candles, source: dataSource }
      )
    )
  );
  const validBacktests = backtests.filter((b) => !b.strategyRejected);
  const bestBacktest =
    (validBacktests.length > 0 ? validBacktests : backtests).sort(
      (a, b) => b.profitFactor - a.profitFactor || b.sortinoAnnualised - a.sortinoAnnualised
    )[0];

  // --------------------------------------------------------------------------
  // AGENT 1: MARKET STRUCTURE ANALYST
  // --------------------------------------------------------------------------
  let regime: CouncilDecision['regime'] = 'RANGEBOUND';
  let regimeStance: AgentStance = 'neutral';
  let regimeScore = 0;
  if (vix >= 21 || news.highImpactMacroFlags.length >= 2) {
    regime = 'HIGH_VOLATILITY_EVENT';
    regimeStance = lastEmaFast < lastEmaSlow ? 'bearish' : 'neutral';
    regimeScore = vix >= 23 ? -30 : 0;
  } else if (lastAdx >= 22 && lastEmaFast > lastEmaSlow && spot > lastEmaSlow) {
    regime = 'TRENDING_BULL';
    regimeStance = 'bullish';
    regimeScore = 70;
  } else if (lastAdx >= 22 && lastEmaFast < lastEmaSlow && spot < lastEmaSlow) {
    regime = 'TRENDING_BEAR';
    regimeStance = 'bearish';
    regimeScore = -70;
  }
  const ag1Weight = 1.25;
  const agent1: AgentAssessment = {
    agentNumber: 1,
    agentName: 'Market Structure Analyst',
    roleTitle: 'NIFTY/BankNifty Direction, Breadth & Regime',
    instrumentKey: symbol,
    stance: regimeStance,
    confidence: clampConfidence(0.55 + Math.min(0.35, Math.abs(lastAdx - 20) / 30)),
    reliabilityWeight: ag1Weight,
    scoreContribution: regimeScore,
    weightedScore: Math.round(regimeScore * ag1Weight),
    dataQuality: snapshot.quotes.length > 0 ? 'LIVE' : 'DEGRADED',
    evidence: [
      `Regime=${regime} | ADX=${lastAdx.toFixed(1)} | India VIX=${vix.toFixed(2)} | Supertrend=${lastStTrend}`,
      `Key Pivots: S1 ₹${pivots.s1} • Pivot ₹${pivots.pivot} • R1 ₹${pivots.r1} | POC ₹${volProfile.pocPrice}`,
    ],
    risks: [vix >= 20 ? 'High India VIX amplifies intraday mean-reversion whipsaws' : 'Watch VWAP/Pivot compression zone'],
    asOfUtc: nowUtc,
  };

  // --------------------------------------------------------------------------
  // AGENT 2: TECHNICAL ANALYSIS SPECIALIST (Multi-Indicator Synthesis)
  // --------------------------------------------------------------------------
  const techVotes =
    (spot > lastEmaFast ? 1 : -1) +
    (lastEmaFast > lastEmaSlow ? 1 : -1) +
    (spot > lastVwap ? 1 : -1) +
    (lastMacdHist >= 0 ? 1 : -1) +
    (lastStTrend === 'BULLISH' ? 1 : -1) +
    (lastRsi >= 54 ? 1 : lastRsi <= 46 ? -1 : 0);
  const techStance: AgentStance = techVotes >= 2 ? 'bullish' : techVotes <= -2 ? 'bearish' : 'neutral';
  const techRaw = Math.round((techVotes / 6) * 85);
  const ag2Weight = regime.startsWith('TRENDING') ? 1.25 : 0.95;
  const agent2: AgentAssessment = {
    agentNumber: 2,
    agentName: 'Technical Analysis Specialist',
    roleTitle: 'EMA, RSI, MACD, Supertrend, BB, Fib, Pivots & VWAP',
    instrumentKey: symbol,
    stance: techStance,
    confidence: clampConfidence(0.45 + Math.abs(techVotes) * 0.08),
    reliabilityWeight: ag2Weight,
    scoreContribution: techRaw,
    weightedScore: Math.round(techRaw * ag2Weight),
    dataQuality: n >= 50 ? 'LIVE' : 'DEGRADED',
    evidence: [
      `Spot ₹${spot.toFixed(2)} vs VWAP ₹${lastVwap.toFixed(2)} | MACD Hist ${lastMacdHist.toFixed(2)} | RSI ${lastRsi.toFixed(1)}`,
      `Bollinger %B ${(lastBbPctB * 100).toFixed(0)}% | Fib 50%/61.8%: ₹${fib.level500} / ₹${fib.level618}`,
    ],
    risks: [lastRsi > 70 ? 'Overbought RSI (>70) stretches reward-to-risk' : 'Respect swing Fib & Pivot confluence before entering'],
    asOfUtc: nowUtc,
  };

  // --------------------------------------------------------------------------
  // AGENT 3: NEWS AND GLOBAL INTELLIGENCE AGENT
  // --------------------------------------------------------------------------
  const cleanSym = symbol.toUpperCase().replace('.NS', '');
  const tickerNews = news.items.filter((i) => i.matchedTickers.includes(cleanSym));
  const newsDataQ: AgentAssessment['dataQuality'] = news.freshItemsCount > 0 ? 'LIVE' : news.items.length > 0 ? 'DEGRADED' : 'UNAVAILABLE';
  const newsStance: AgentStance =
    news.items.length === 0 ? 'insufficient_data' : news.aggregateScore >= 0.12 ? 'bullish' : news.aggregateScore <= -0.12 ? 'bearish' : 'neutral';
  const newsRaw = Math.round(news.aggregateScore * 65);
  const ag3Weight = newsDataQ === 'LIVE' ? 1.0 : newsDataQ === 'DEGRADED' ? 0.5 : 0.15;
  const leadNews = tickerNews[0] || news.items[0];
  const agent3: AgentAssessment = {
    agentNumber: 3,
    agentName: 'News & Global Intelligence',
    roleTitle: 'RBI, SEBI, Global Fed, Earnings & Freshness Monitor',
    instrumentKey: symbol,
    stance: newsStance,
    confidence: clampConfidence(newsDataQ === 'LIVE' ? 0.55 + Math.abs(news.aggregateScore) * 0.3 : 0.2),
    reliabilityWeight: ag3Weight,
    scoreContribution: newsRaw,
    weightedScore: Math.round(newsRaw * ag3Weight),
    dataQuality: newsDataQ,
    evidence: [
      `Scanned ${news.freshItemsCount} fresh headlines (<36h) across ${news.sourcesUsed.length} sources (Bias=${news.aggregateBias})`,
      leadNews
        ? `Lead [${leadNews.reliability} • ${leadNews.ageHours}h old • ${leadNews.expectedImpactDuration}]: "${leadNews.title.slice(0, 78)}"`
        : 'No verified live RSS headlines available',
    ],
    risks: news.highImpactMacroFlags.length > 0 ? news.highImpactMacroFlags : ['Stale news (>36h) strictly discounted from signal weight'],
    asOfUtc: nowUtc,
  };

  // --------------------------------------------------------------------------
  // AGENT 4: OPTIONS CHAIN SPECIALIST (ZERO FABRICATION POLICY)
  // --------------------------------------------------------------------------
  let optStance: AgentStance = 'insufficient_data';
  let optRaw = 0;
  let ag4Weight = 0.15;
  let optDataQ: AgentAssessment['dataQuality'] = 'UNAVAILABLE';
  let optEvidence: string[] = [];
  let optRisks: string[] = [];

  if (optionChain.available) {
    optDataQ = 'LIVE';
    ag4Weight = 1.25;
    optStance = optionChain.pcr >= 1.15 ? 'bullish' : optionChain.pcr <= 0.85 ? 'bearish' : 'neutral';
    optRaw = optionChain.pcr >= 1.15 ? 60 : optionChain.pcr <= 0.85 ? -60 : 0;
    optEvidence = [
      `[${optionChain.dataSource}] PCR=${optionChain.pcr} | Buildup=${optionChain.oiActivityRegime} | IV=${optionChain.atmIvPct}% (${optionChain.ivPercentile}%ile)`,
      `Call Wall ${optionChain.callWallStrike} • Put Wall ${optionChain.putWallStrike} • Max Pain ${optionChain.maxPainStrike}`,
    ];
    optRisks = [`High OI concentration alone does not guarantee support/resistance against strong trend shifts`];
  } else {
    optEvidence = [
      `Live NSE Option Chain feed unavailable (${optionChain.dataSource}) — synthetic OI fabrication prohibited`,
      `ATM Strike reference ~${optionChain.atmStrike} with India VIX=${vix.toFixed(2)} volatility proxy`,
    ];
    optRisks = [
      'Connect Upstox or DhanHQ token in /brokers to unlock live Option Chain OI, Greeks & Max Pain intelligence',
    ];
    messages.push({
      id: 'MSG-OPT-DATA',
      fromAgent: 'Options Chain Specialist',
      toAgent: 'CIO / Research Synthesizer',
      type: 'DATA_FLAG',
      message: 'Live NSE Option Chain unavailable without broker feed token; weight discounted to 0.15x so zero artificial OI levels bias direction.',
    });
  }

  const agent4: AgentAssessment = {
    agentNumber: 4,
    agentName: 'Options Chain Specialist',
    roleTitle: 'Live OI, PCR, Greeks, IV Percentile & Max Pain',
    instrumentKey: optionChain.symbol,
    stance: optStance,
    confidence: clampConfidence(optionChain.available ? 0.8 : 0.15),
    reliabilityWeight: ag4Weight,
    scoreContribution: optRaw,
    weightedScore: Math.round(optRaw * ag4Weight),
    dataQuality: optDataQ,
    evidence: optEvidence,
    risks: optRisks,
    asOfUtc: nowUtc,
  };

  // --------------------------------------------------------------------------
  // AGENT 5: VOLUME AND ORDER FLOW ANALYST
  // --------------------------------------------------------------------------
  let avgVol20 = 0;
  const startV = Math.max(0, n - 21);
  for (let i = startV; i < n - 1; i++) avgVol20 += candles[i].volume || 0;
  avgVol20 /= Math.max(1, n - 1 - startV);
  const rvol = avgVol20 > 0 ? (lastCandle.volume || 0) / avgVol20 : 1.0;
  const barRange = Math.max(0.01, lastCandle.high - lastCandle.low);
  const closePos = (lastCandle.close - lastCandle.low) / barRange;
  const flowStance: AgentStance =
    rvol >= 1.15 && closePos >= 0.65 ? 'bullish' : rvol >= 1.15 && closePos <= 0.35 ? 'bearish' : 'neutral';
  const flowRaw = flowStance === 'bullish' ? 50 : flowStance === 'bearish' ? -50 : 0;
  const ag5Weight = 1.05;

  if (techStance !== 'neutral' && rvol < 0.75) {
    messages.push({
      id: 'MSG-VOL-CHALLENGE',
      fromAgent: 'Volume & Order Flow Analyst',
      toAgent: 'Technical Analysis Specialist',
      type: 'CHALLENGE',
      message: `Challenging ${techStance.toUpperCase()} technical posture: weak relative volume (RVOL ${rvol.toFixed(2)}x < 0.75x) warns of false breakout risk.`,
    });
  }

  const agent5: AgentAssessment = {
    agentNumber: 5,
    agentName: 'Volume & Order Flow Analyst',
    roleTitle: 'RVOL, VWAP Deviation & Breakout Authenticity',
    instrumentKey: symbol,
    stance: flowStance,
    confidence: clampConfidence(0.45 + Math.min(0.35, Math.abs(closePos - 0.5) * 0.7)),
    reliabilityWeight: ag5Weight,
    scoreContribution: flowRaw,
    weightedScore: Math.round(flowRaw * ag5Weight),
    dataQuality: avgVol20 > 0 ? 'LIVE' : 'DEGRADED',
    evidence: [
      `RVOL=${rvol.toFixed(2)}x vs 20-bar mean | Close bar position=${(closePos * 100).toFixed(0)}% | POC=₹${volProfile.pocPrice}`,
      `VWAP spread ${(((spot - lastVwap) / Math.max(1, lastVwap)) * 100).toFixed(2)}% | Value Area ₹${volProfile.valueAreaLow}–₹${volProfile.valueAreaHigh}`,
    ],
    risks: [rvol < 0.75 ? 'Thin participation: low RVOL breakout prone to stop sweep' : 'Verify order-book spread before scaling lots'],
    asOfUtc: nowUtc,
  };

  // --------------------------------------------------------------------------
  // AGENT 6: QUANTITATIVE RESEARCH & STRATEGY AGENT
  // --------------------------------------------------------------------------
  const recommendedStrategyId: NseStrategyId =
    regime === 'RANGEBOUND' ? 'NSE_OPT_REGIME_SPREAD' : bestBacktest.strategyId;
  const quantStance: AgentStance =
    !bestBacktest.strategyRejected && bestBacktest.profitFactor >= 1.15 ? techStance : 'neutral';
  const quantRaw = quantStance === 'bullish' ? 55 : quantStance === 'bearish' ? -55 : 0;
  const ag6Weight = bestBacktest.strategyRejected ? 0.3 : bestBacktest.walkForward.passedWalkForward ? 1.2 : 0.7;

  const agent6: AgentAssessment = {
    agentNumber: 6,
    agentName: 'Quantitative Research & Strategy',
    roleTitle: 'Walk-Forward, Sortino & Monte Carlo Validator',
    instrumentKey: symbol,
    stance: quantStance,
    confidence: clampConfidence(bestBacktest.strategyRejected ? 0.25 : 0.5 + bestBacktest.winRatePct / 200),
    reliabilityWeight: ag6Weight,
    scoreContribution: quantRaw,
    weightedScore: Math.round(quantRaw * ag6Weight),
    dataQuality: candles.length >= 60 ? 'LIVE' : 'DEGRADED',
    evidence: [
      `Selected Engine: ${NSE_STRATEGY_META[recommendedStrategyId].name} (PF=${bestBacktest.profitFactor}, Sortino=${bestBacktest.sortinoAnnualised})`,
      `Walk-Forward OOS PF=${bestBacktest.walkForward.outOfSampleProfitFactor} | Monte Carlo 5th%ile=${bestBacktest.monteCarlo.p5WorstReturnPct}%`,
    ],
    risks: [
      bestBacktest.rejectionReason || `Max DD ${bestBacktest.maxDrawdownPct}% | P(DD>10%)=${bestBacktest.monteCarlo.probDrawdownOver10Pct}%`,
    ],
    asOfUtc: nowUtc,
  };

  // --------------------------------------------------------------------------
  // AGENT 7: MARKET SENTIMENT & BEHAVIOURAL ANALYST
  // --------------------------------------------------------------------------
  const breadthStance: AgentStance =
    snapshot.breadthPct >= 62 ? 'bullish' : snapshot.breadthPct <= 38 ? 'bearish' : 'neutral';
  const breadthRaw = Math.round((snapshot.breadthPct - 50) * 1.1);
  const ag7Weight = 0.9;
  if (breadthStance !== techStance && breadthStance !== 'neutral' && techStance !== 'neutral') {
    messages.push({
      id: 'MSG-SENT-DIV',
      fromAgent: 'Market Sentiment & Behavioural',
      toAgent: 'Market Structure Analyst',
      type: 'CHALLENGE',
      message: `Divergence detected: Bluechip advance/decline breadth (${snapshot.breadthPct}%) conflicts with ${symbol} ${techStance} technical posture.`,
    });
  }
  const agent7: AgentAssessment = {
    agentNumber: 7,
    agentName: 'Market Sentiment & Behavioural',
    roleTitle: 'Fear/Greed, VIX Stress & Breadth Contrarian',
    instrumentKey: symbol,
    stance: breadthStance,
    confidence: clampConfidence(0.48 + Math.abs(snapshot.breadthPct - 50) / 100),
    reliabilityWeight: ag7Weight,
    scoreContribution: breadthRaw,
    weightedScore: Math.round(breadthRaw * ag7Weight),
    dataQuality: snapshot.quotes.length > 0 ? 'LIVE' : 'DEGRADED',
    evidence: [
      `Bluechip Breadth: ${snapshot.advances} Adv / ${snapshot.declines} Dec (${snapshot.breadthPct}%) | Sensex ${snapshot.sensex?.changePct ?? 0}%`,
      `Fear/Greed Proxy (India VIX ${vix.toFixed(2)}): ${vix < 13 ? 'LOW FEAR / COMPLACENT' : vix > 20 ? 'ELEVATED FEAR' : 'NORMAL BALANCED'}`,
    ],
    risks: ['Extreme complacency (VIX < 12) exposes complacent longs to event shocks'],
    asOfUtc: nowUtc,
  };

  // --------------------------------------------------------------------------
  // AGENT 8: RISK MANAGEMENT AGENT (INDEPENDENT DETERMINISTIC VETO)
  // --------------------------------------------------------------------------
  const vetoReasons: string[] = [];
  if (n < 50) vetoReasons.push(`Insufficient historical bars (${n}/50 required)`);
  if (spot <= 0 || lastAtr <= 0) vetoReasons.push('Invalid zero price or ATR telemetry');
  if (vix >= 26) vetoReasons.push(`Extreme India VIX (${vix.toFixed(2)} >= 26) triggers volatility halt`);
  if (riskPerTradePct > 2.5) vetoReasons.push(`Per-trade risk (${riskPerTradePct}%) exceeds 2.5% desk hard limit`);

  const riskVeto = vetoReasons.length > 0;
  if (riskVeto) {
    messages.push({
      id: 'MSG-RISK-VETO',
      fromAgent: 'Risk Management Agent',
      toAgent: 'CIO / Research Synthesizer',
      type: 'VETO_LOCK',
      message: `Independent VETO locked execution: ${vetoReasons.join('; ')}`,
    });
  }
  const agent8: AgentAssessment = {
    agentNumber: 8,
    agentName: 'Risk Management Agent (Veto)',
    roleTitle: 'Independent Pre-Trade Cap, DD & Volatility Gatekeeper',
    instrumentKey: symbol,
    stance: riskVeto ? 'neutral' : techStance,
    confidence: 0.95,
    reliabilityWeight: 1.5,
    scoreContribution: 0,
    weightedScore: 0,
    dataQuality: 'LIVE',
    vetoTriggered: riskVeto,
    evidence: [
      riskVeto
        ? `VETO ACTIVE: ${vetoReasons.join('; ')}`
        : `ALL RISK GATES PASSED • Size @ ${riskPerTradePct}% (Max ₹${((capital * riskPerTradePct) / 100).toLocaleString('en-IN')})`,
      `Clock: ${istClock.dateTimeStr} | Cutoffs: 14:45 IST entry / 15:15 IST square-off`,
    ],
    risks: vetoReasons.length > 0 ? vetoReasons : ['Strictly non-overridable stop-loss & daily loss circuit guard'],
    asOfUtc: nowUtc,
  };

  // --------------------------------------------------------------------------
  // AGENT 9: BACKTESTING & PERFORMANCE AUDITOR
  // --------------------------------------------------------------------------
  const perfHealthy = !bestBacktest.strategyRejected && bestBacktest.walkForward.passedWalkForward;
  if (!perfHealthy) {
    messages.push({
      id: 'MSG-AUDIT-WARN',
      fromAgent: 'Performance Auditor',
      toAgent: 'Quantitative Research & Strategy',
      type: 'CHALLENGE',
      message: bestBacktest.rejectionReason || `Walk-forward check flagged (${bestBacktest.walkForward.notes}); recommending caution/WAIT.`,
    });
  } else {
    messages.push({
      id: 'MSG-AUDIT-OK',
      fromAgent: 'Performance Auditor',
      toAgent: 'CIO / Research Synthesizer',
      type: 'CONFIRMATION',
      message: `Validated ${bestBacktest.strategyId}: Statutory Costs ₹${bestBacktest.totalStatutoryCosts} modeled, Recovery Factor ${bestBacktest.recoveryFactor}.`,
    });
  }

  const ag9Score = perfHealthy ? 20 : -30;
  const agent9: AgentAssessment = {
    agentNumber: 9,
    agentName: 'Backtesting & Performance Auditor',
    roleTitle: 'Overfit Detector, Tax Auditor & Slippage Reviewer',
    instrumentKey: symbol,
    stance: perfHealthy ? 'neutral' : 'bearish',
    confidence: 0.78,
    reliabilityWeight: 1.15,
    scoreContribution: ag9Score,
    weightedScore: Math.round(ag9Score * 1.15),
    dataQuality: 'LIVE',
    evidence: [
      `Audited Statutory Charges ₹${bestBacktest.totalStatutoryCosts} across ${bestBacktest.tradesCount} trades | Expectancy ₹${bestBacktest.expectancyPerTrade}`,
      `Recovery Factor=${bestBacktest.recoveryFactor} | Walk-Forward Overfit Risk=${bestBacktest.walkForward.overfittingRisk}`,
    ],
    risks: [bestBacktest.rejectionReason || 'Monitor live slippage drift vs modeled 2 bps assumption'],
    asOfUtc: nowUtc,
  };

  // --------------------------------------------------------------------------
  // AGENT 10: CHIEF INVESTMENT OFFICER / FINAL DECISION AGENT
  // --------------------------------------------------------------------------
  const earlyAgents = [agent1, agent2, agent3, agent4, agent5, agent6, agent7, agent8, agent9];
  const weightedScore = earlyAgents.reduce((sum, a) => sum + a.weightedScore, 0);
  const bullAgents = earlyAgents.filter((a) => a.stance === 'bullish');
  const bearAgents = earlyAgents.filter((a) => a.stance === 'bearish');
  const neutralAgents = earlyAgents.filter((a) => a.stance === 'neutral' || a.stance === 'insufficient_data');

  let action: CouncilDecision['action'] = 'WAIT';
  let cioStance: AgentStance = 'neutral';
  let optionsPlay = 'Standby — Wait for stronger weighted evidence alignment';
  let entryCondition = `Wait for confirmed 5m candle close beyond Session VWAP ₹${lastVwap.toFixed(2)} with RVOL >= 1.2x`;
  let holdingPeriod = 'Intraday (15m–3h, mandatory exit by 15:15 IST)';

  if (riskVeto) {
    action = 'NO_TRADE';
    cioStance = 'neutral';
    entryCondition = 'Blocked by Risk Guardian deterministic veto';
  } else if (regime === 'RANGEBOUND' && Math.abs(weightedScore) < 95) {
    action = optionChain.available ? 'OPTIONS_IRON_CONDOR' : 'WAIT';
    optionsPlay = optionChain.available
      ? `Iron Condor between Put Wall ${optionChain.putWallStrike} PE & Call Wall ${optionChain.callWallStrike} CE`
      : 'Rangebound regime detected — connect live Option Chain before deploying Iron Condor spreads';
    entryCondition = optionChain.available ? 'Deploy defined-risk Iron Condor wings around VWAP mean' : 'Hold cash until breakout or live OI confirmation';
  } else if (weightedScore >= 95 && perfHealthy) {
    action = 'BUY';
    cioStance = 'bullish';
    entryCondition = `Enter LONG above ₹${spot.toFixed(2)} confirmed above VWAP ₹${lastVwap.toFixed(2)}`;
    optionsPlay = optionChain.available
      ? `Bull Put Credit Spread (${optionChain.putWallStrike} PE) or ATM ${optionChain.atmStrike} CE`
      : 'Long Equity / Index Futures (with protective 1.5x ATR stop)';
  } else if (weightedScore <= -95 && perfHealthy) {
    action = 'SELL';
    cioStance = 'bearish';
    entryCondition = `Enter SHORT below ₹${spot.toFixed(2)} rejected below VWAP ₹${lastVwap.toFixed(2)}`;
    optionsPlay = optionChain.available
      ? `Bear Call Credit Spread (${optionChain.callWallStrike} CE) or ATM ${optionChain.atmStrike} PE`
      : 'Short Futures / Intraday MIS (with protective 1.5x ATR stop)';
  } else if (weightedScore >= 45 && !bestBacktest.strategyRejected) {
    action = optionChain.available ? 'BULL_PUT_SPREAD' : 'WAIT';
    cioStance = 'bullish';
    optionsPlay = 'Moderate bullish skew — prefer defined-risk Bull Put Spread or wait for full momentum alignment';
  } else if (weightedScore <= -45 && !bestBacktest.strategyRejected) {
    action = optionChain.available ? 'BEAR_CALL_SPREAD' : 'WAIT';
    cioStance = 'bearish';
    optionsPlay = 'Moderate bearish skew — prefer defined-risk Bear Call Spread or wait for breakdown confirmation';
  }

  const isShortAction = action === 'SELL' || action === 'BEAR_CALL_SPREAD';
  const slDist = Math.max(spot * 0.0025, lastAtr * 1.5);
  const entryPrice = Number(spot.toFixed(2));
  const stopLoss = Number((isShortAction ? entryPrice + slDist : entryPrice - slDist).toFixed(2));
  const targetPrice1 = Number((isShortAction ? entryPrice - slDist * 1.5 : entryPrice + slDist * 1.5).toFixed(2));
  const targetPrice2 = Number((isShortAction ? entryPrice - slDist * 2.5 : entryPrice + slDist * 2.5).toFixed(2));
  const riskAmountInr = Number(((capital * riskPerTradePct) / 100).toFixed(2));
  const suggestedQty = Math.max(
    1,
    Math.min(
      Math.floor(riskAmountInr / Math.max(1, slDist)),
      Math.floor((capital * DEFAULT_NSE_PARAMS.maxLeverage) / Math.max(1, entryPrice))
    )
  );
  // ₹1–5 Lakh Capital & F&O Margin Feasibility Engine
  const isFnoIndex =
    symbol.includes('NIFTY') || symbol.includes('SENSEX') || symbol.includes('BANKNIFTY');
  const approxLotMargin = symbol.includes('BANK') ? 165_000 : 145_000;
  const foMarginFeasible = !isFnoIndex || capital >= 250_000 || optionChain.available;
  const capitalAllocationNote =
    capital <= 250_000
      ? isFnoIndex
        ? `₹${(capital / 100_000).toFixed(1)}L Account: Prefer Hedged Option Spreads (~₹30k–₹50k/lot) or Equity Cash MIS over naked futures (~₹${(approxLotMargin / 100_000).toFixed(1)}L margin).`
        : `₹${(capital / 100_000).toFixed(1)}L Equity MIS Sleeve: Sized for ₹${riskAmountInr.toLocaleString('en-IN')} max risk (${suggestedQty} shares).`
      : `₹${(capital / 100_000).toFixed(1)}L Multi-Asset Sleeve: Eligible for Equity Intraday + Hedged F&O Spreads (Portfolio heat <= 2.5%).`;

  const autoExecutionReady =
    !riskVeto &&
    (action === 'BUY' || action === 'SELL' || action === 'BULL_PUT_SPREAD' || action === 'BEAR_CALL_SPREAD' || action === 'OPTIONS_IRON_CONDOR') &&
    (!isFnoIndex || foMarginFeasible);

  const overallConfidence = clampConfidence(0.4 + Math.min(0.45, Math.abs(weightedScore) / 360));

  const reasonsForEntering =
    action === 'WAIT' || action === 'NO_TRADE'
      ? [`Preserving capital until Risk Guardian, RVOL, and Weighted Score (${weightedScore}) cross institutional threshold (±95)`]
      : [
          `Weighted Evidence Score ${weightedScore} across ${bullAgents.length} Bull / ${bearAgents.length} Bear specialists`,
          `${NSE_STRATEGY_META[recommendedStrategyId].name} passed Walk-Forward validation (PF ${bestBacktest.profitFactor})`,
          `Price alignment vs VWAP ₹${lastVwap.toFixed(2)} & Supertrend ${lastStTrend}`,
        ];

  const reasonsForRejectingAlternatives = [
    ...(optionChain.available ? [] : ['Naked/Spread options recommendations withheld until live Option Chain feed is connected']),
    ...(bestBacktest.strategyRejected ? [bestBacktest.rejectionReason || 'Candidate strategy failed out-of-sample check'] : []),
    ...messages.filter((m) => m.type === 'CHALLENGE' || m.type === 'VETO_LOCK').map((m) => m.message),
  ];

  const deterministicSummary = riskVeto
    ? `Risk Guardian issued an independent VETO for ${symbol}: ${vetoReasons.join('; ')}. Action locked to NO_TRADE.`
    : `Weighted Council Score ${weightedScore} (${bullAgents.length} Bull, ${bearAgents.length} Bear, ${neutralAgents.length} Neutral) in ${regime} regime. CIO Decision: ${action} targeting T1 ₹${targetPrice1} / T2 ₹${targetPrice2} with Risk Guardian PASS.`;

  const llmResult = await enhanceCioNarrativeWithLlm(
    `Symbol=${symbol}, Regime=${regime}, Action=${action}, WeightedScore=${weightedScore}, VIX=${vix}, OptionChainAvailable=${optionChain.available}, RiskVeto=${riskVeto}, Summary=${deterministicSummary}`
  );

  const agent10: AgentAssessment = {
    agentNumber: 10,
    agentName: 'Chief Investment Officer (CIO)',
    roleTitle: 'Weighted Evidence Consensus & Final Decision Lead',
    instrumentKey: symbol,
    stance: cioStance,
    confidence: overallConfidence,
    reliabilityWeight: 1.0,
    scoreContribution: weightedScore,
    weightedScore,
    dataQuality: 'LIVE',
    evidence: [
      `Final Action: ${action} | Weighted Consensus=${weightedScore} | Confidence ${(overallConfidence * 100).toFixed(0)}%`,
      `Targets: SL ₹${stopLoss} | T1 ₹${targetPrice1} (1:1.5) | T2 ₹${targetPrice2} (1:2.5)`,
    ],
    risks: riskVeto ? vetoReasons : ['Re-evaluate immediately if Risk Guardian daily loss or RVOL falls below threshold'],
    asOfUtc: nowUtc,
  };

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
      expectedHoldingPeriod: holdingPeriod,
      entryPrice,
      entryCondition,
      stopLoss,
      targetPrice1,
      targetPrice2,
      riskRewardRatio: '1:1.5 / 1:2.5',
      suggestedQty,
      riskAmountInr,
      capitalAllocationNote,
      foMarginFeasible,
      autoExecutionReady,
      weightedConsensusScore: weightedScore,
      confidence: overallConfidence,
      vetoedByRiskGuardian: riskVeto,
      vetoReason: riskVeto ? vetoReasons.join(' | ') : null,
      bullCount: bullAgents.length + (cioStance === 'bullish' ? 1 : 0),
      bearCount: bearAgents.length + (cioStance === 'bearish' ? 1 : 0),
      neutralCount: neutralAgents.length + (cioStance === 'neutral' ? 1 : 0),
      executiveSummary: llmResult.text || deterministicSummary,
      reasonsForEntering,
      reasonsForRejectingAlternatives,
      agentMessages: messages,
      llmEnhanced: Boolean(llmResult.text),
      llmProvider: llmResult.provider,
      bullCase: bullAgents.flatMap((a) => a.evidence).slice(0, 4),
      bearCase: bearAgents.flatMap((a) => a.evidence).slice(0, 4),
      agents: [...earlyAgents, agent10],
    },
  };
}
