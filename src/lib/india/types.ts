export type AgentStance = 'bullish' | 'bearish' | 'neutral' | 'insufficient_data';

export type SubscriptionPlanTier = 'BASIC' | 'PRO' | 'PREMIUM' | 'INSTITUTIONAL';
export type WorkspaceMode = 'PERSONAL_PROP' | 'SAAS_TENANT';
export type IndiaExecutionMode = 'PAPER' | 'MANUAL_APPROVAL' | 'SEMI_AUTO' | 'AUTO_EXECUTION';

export interface IndiaMarketQuote {
  symbol: string;
  name: string;
  yahooSym: string;
  price: number;
  prevClose: number;
  change: number;
  changePct: number;
  dayHigh: number;
  dayLow: number;
  volume: number;
  isIndex: boolean;
  updatedAt: string;
}

export interface IndiaMarketSnapshot {
  quotes: IndiaMarketQuote[];
  nifty: IndiaMarketQuote | null;
  bankNifty: IndiaMarketQuote | null;
  finnifty: IndiaMarketQuote | null;
  midcpnifty: IndiaMarketQuote | null;
  sensex: IndiaMarketQuote | null;
  indiaVix: IndiaMarketQuote | null;
  advances: number;
  declines: number;
  breadthPct: number;
  fetchedAt: string;
}

export interface OptionStrikeRow {
  strike: number;
  callOi: number;
  callChangeOi: number;
  callVolume: number;
  callIv: number;
  callLtp: number;
  callBid: number;
  callAsk: number;
  callDelta: number;
  callGamma: number;
  callTheta: number;
  callVega: number;
  putLtp: number;
  putBid: number;
  putAsk: number;
  putIv: number;
  putVolume: number;
  putChangeOi: number;
  putOi: number;
  putDelta: number;
  putGamma: number;
  putTheta: number;
  putVega: number;
  isAtm: boolean;
}

export interface OptionChainSnapshot {
  available: boolean;
  symbol: 'NIFTY' | 'BANKNIFTY' | 'FINNIFTY' | 'MIDCPNIFTY';
  spotPrice: number;
  expiryDate: string;
  daysToExpiry: number;
  dataSource: 'NSE_LIVE' | 'UPSTOX_LIVE' | 'DHAN_LIVE' | 'UNAVAILABLE_REQUIRES_BROKER_FEED';
  diagnosticMessage?: string;
  totalCallOi: number;
  totalPutOi: number;
  totalCallChangeOi: number;
  totalPutChangeOi: number;
  pcr: number;
  maxPainStrike: number;
  callWallStrike: number;
  putWallStrike: number;
  atmStrike: number;
  atmIvPct: number;
  ivPercentile: number;
  atmStraddlePrice: number;
  impliedMovePct: number;
  oiActivityRegime: 'LONG_BUILDUP' | 'SHORT_BUILDUP' | 'SHORT_COVERING' | 'LONG_UNWINDING' | 'NEUTRAL';
  oiBias: 'BULLISH_PUT_WRITING' | 'BEARISH_CALL_WRITING' | 'BALANCED_STRANGLE';
  rows: OptionStrikeRow[];
  fetchedAt: string;
}

export type NewsEventTag =
  | 'RBI_MACRO'
  | 'EARNINGS'
  | 'FII_DII'
  | 'GLOBAL_FED'
  | 'SECTOR_NEWS'
  | 'REGULATORY';

export interface IndiaNewsItem {
  id: string;
  title: string;
  source: string;
  reliability: 'OFFICIAL_HIGH' | 'TIER1_MEDIA' | 'AGGREGATOR';
  relevanceScore: number; // 0 to 1
  ageHours: number;
  isStale: boolean;
  expectedImpactDuration: 'INTRADAY' | 'SWING_2_5D' | 'MACRO_MULTI_WEEK';
  link: string;
  publishedAt: string;
  sentiment: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  sentimentScore: number; // -1.0 to +1.0
  eventTag: NewsEventTag;
  impact: 'HIGH' | 'MEDIUM' | 'LOW';
  matchedTickers: string[];
}

export interface NewsFeedSummary {
  items: IndiaNewsItem[];
  freshItemsCount: number;
  aggregateScore: number;
  aggregateBias: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  bullishCount: number;
  bearishCount: number;
  highImpactMacroFlags: string[];
  sourcesUsed: string[];
  fetchedAt: string;
}

export type NseStrategyId =
  | 'NSE_EMA_MOMENTUM'
  | 'NSE_ORB_VWAP_ALPHA'
  | 'NSE_FVG_INSTITUTIONAL'
  | 'NSE_OPT_REGIME_SPREAD';

export interface NseStrategyParams {
  strategyId: NseStrategyId;
  instrumentSegment: 'EQUITY_INTRADAY' | 'INDEX_FUTURES' | 'OPTIONS';
  symbol: string;
  timeframe: '1m' | '3m' | '5m' | '15m' | '30m' | '1h' | '1d' | '1wk';
  days: number;
  fastEma: number;
  slowEma: number;
  rsiLen: number;
  rsiLongLevel: number;
  rsiShortLevel: number;
  adxLen: number;
  adxMin: number;
  atrLen: number;
  stopAtrMult: number;
  trailAtrMult: number;
  targetRr: number;
  capital: number;
  riskPerTradePct: number;
  maxLeverage: number;
  maxTradesPerDay: number;
  maxDailyLossPct: number;
  allowShort: boolean;
  lastEntryTime: string;
  squareOffTime: string;
  costPctPerSide: number;
  slippagePct: number;
}

export interface IndianStatutoryCostBreakdown {
  brokerage: number;
  stt: number;
  exchangeTxn: number;
  gst: number;
  sebiFees: number;
  stampDuty: number;
  totalCharges: number;
}

export interface NseBacktestTrade {
  id: string;
  entryTime: string;
  exitTime: string;
  side: 'LONG' | 'SHORT';
  qty: number;
  entryPrice: number;
  exitPrice: number;
  stopPrice: number;
  targetPrice: number;
  grossPnl: number;
  costs: number;
  costBreakdown: IndianStatutoryCostBreakdown;
  netPnl: number;
  returnOnCapitalPct: number;
  reason: 'STOP' | 'TARGET' | 'SQUARE_OFF' | 'EOD' | 'END';
  setupLabel: string;
}

export interface WalkForwardValidation {
  inSampleTrades: number;
  inSampleReturnPct: number;
  inSampleProfitFactor: number;
  outOfSampleTrades: number;
  outOfSampleReturnPct: number;
  outOfSampleProfitFactor: number;
  overfittingRisk: 'LOW' | 'MODERATE' | 'HIGH';
  passedWalkForward: boolean;
  notes: string;
}

export interface MonteCarloResult {
  runs: number;
  medianReturnPct: number;
  p5WorstReturnPct: number;
  p95BestReturnPct: number;
  medianMaxDrawdownPct: number;
  probDrawdownOver10Pct: number;
}

export interface NseBacktestResult {
  success: boolean;
  symbol: string;
  strategyId: NseStrategyId;
  instrumentSegment: string;
  dataSource: string;
  candleCount: number;
  tradesCount: number;
  netPnl: number;
  grossPnlTotal: number;
  totalStatutoryCosts: number;
  returnPct: number;
  winRatePct: number;
  avgWin: number;
  avgLoss: number;
  avgRiskRewardRealized: number;
  profitFactor: number;
  expectancyPerTrade: number;
  maxDrawdownPct: number;
  recoveryFactor: number;
  sharpeDailyAnnualised: number;
  sortinoAnnualised: number;
  strategyRejected: boolean;
  rejectionReason?: string;
  walkForward: WalkForwardValidation;
  monteCarlo: MonteCarloResult;
  exitReasons: Record<string, number>;
  equityCurve: { time: string; equity: number }[];
  trades: NseBacktestTrade[];
}

export interface AgentMessage {
  id: string;
  fromAgent: string;
  toAgent: string;
  type: 'CHALLENGE' | 'CONFIRMATION' | 'DATA_FLAG' | 'VETO_LOCK';
  message: string;
}

export interface AgentAssessment {
  agentNumber: number;
  agentName: string;
  roleTitle: string;
  instrumentKey: string;
  stance: AgentStance;
  confidence: number; // 0.0 to 1.0
  reliabilityWeight: number; // historical/data-quality weighting
  weightedScore: number;
  scoreContribution: number; // -100 to +100
  dataQuality: 'LIVE' | 'DEGRADED' | 'UNAVAILABLE';
  evidence: string[];
  risks: string[];
  vetoTriggered?: boolean;
  asOfUtc: string;
}

export interface CouncilDecision {
  auditId: string;
  symbol: string;
  asOfIst: string;
  regime: 'TRENDING_BULL' | 'TRENDING_BEAR' | 'RANGEBOUND' | 'HIGH_VOLATILITY_EVENT';
  action: 'BUY' | 'SELL' | 'HOLD' | 'WAIT' | 'NO_TRADE' | 'EXIT_POSITION' | 'OPTIONS_IRON_CONDOR' | 'BULL_PUT_SPREAD' | 'BEAR_CALL_SPREAD';
  recommendedStrategyId: NseStrategyId;
  recommendedStrategyName: string;
  optionsPlay: string;
  expectedHoldingPeriod: string;
  entryPrice: number;
  entryCondition: string;
  stopLoss: number;
  targetPrice1: number;
  targetPrice2: number;
  riskRewardRatio: string;
  suggestedQty: number;
  riskAmountInr: number;
  capitalAllocationNote: string;
  foMarginFeasible: boolean;
  autoExecutionReady: boolean;
  weightedConsensusScore: number;
  confidence: number;
  vetoedByRiskGuardian: boolean;
  vetoReason: string | null;
  bullCount: number;
  bearCount: number;
  neutralCount: number;
  executiveSummary: string;
  reasonsForEntering: string[];
  reasonsForRejectingAlternatives: string[];
  agentMessages: AgentMessage[];
  llmEnhanced: boolean;
  llmProvider: string;
  bullCase: string[];
  bearCase: string[];
  agents: AgentAssessment[];
}
