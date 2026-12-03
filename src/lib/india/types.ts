export type AgentStance = 'bullish' | 'bearish' | 'neutral' | 'insufficient_data';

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
  callIv: number;
  callLtp: number;
  putLtp: number;
  putIv: number;
  putChangeOi: number;
  putOi: number;
  isAtm: boolean;
}

export interface OptionChainSnapshot {
  symbol: 'NIFTY' | 'BANKNIFTY' | 'FINNIFTY';
  spotPrice: number;
  expiryDate: string;
  dataSource: 'NSE_LIVE' | 'UPSTOX_LIVE' | 'MODELED_FROM_LIVE_SPOT';
  totalCallOi: number;
  totalPutOi: number;
  pcr: number;
  maxPainStrike: number;
  callWallStrike: number;
  putWallStrike: number;
  atmStrike: number;
  atmIvPct: number;
  atmStraddlePrice: number;
  impliedMovePct: number;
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
  symbol: string;
  timeframe: '5m' | '15m' | '1h';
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
  netPnl: number;
  returnOnCapitalPct: number;
  reason: 'STOP' | 'TARGET' | 'SQUARE_OFF' | 'EOD' | 'END';
  setupLabel: string;
}

export interface NseBacktestResult {
  success: boolean;
  symbol: string;
  strategyId: NseStrategyId;
  dataSource: string;
  candleCount: number;
  tradesCount: number;
  netPnl: number;
  returnPct: number;
  winRatePct: number;
  avgWin: number;
  avgLoss: number;
  profitFactor: number;
  expectancyPerTrade: number;
  maxDrawdownPct: number;
  sharpeDailyAnnualised: number;
  exitReasons: Record<string, number>;
  equityCurve: { time: string; equity: number }[];
  trades: NseBacktestTrade[];
}

export interface AgentAssessment {
  agentNumber: number;
  agentName: string;
  roleTitle: string;
  instrumentKey: string;
  stance: AgentStance;
  confidence: number; // 0.0 to 1.0
  scoreContribution: number; // -100 to +100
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
  action: 'BUY' | 'SELL' | 'OPTIONS_IRON_CONDOR' | 'BULL_PUT_SPREAD' | 'BEAR_CALL_SPREAD' | 'NO_TRADE';
  recommendedStrategyId: NseStrategyId;
  recommendedStrategyName: string;
  optionsPlay: string;
  entryPrice: number;
  stopLoss: number;
  targetPrice: number;
  suggestedQty: number;
  riskAmountInr: number;
  confidence: number;
  vetoedByRiskGuardian: boolean;
  vetoReason: string | null;
  bullCount: number;
  bearCount: number;
  neutralCount: number;
  executiveSummary: string;
  llmEnhanced: boolean;
  llmProvider: string;
  bullCase: string[];
  bearCase: string[];
  agents: AgentAssessment[];
}
