export type RoleTier = 'OWNER' | 'SUPER_ADMIN' | 'ADMIN' | 'USER';

export type CodeStatus = 'ACTIVE' | 'SUSPENDED' | 'EXPIRED' | 'REVOKED' | 'ARCHIVED';

export type StrategyId =
  | 'STRAT_NY_FVG'
  | 'STRAT_PHANTOM_SMC'
  | 'STRAT_VWAP_MOMO'
  | 'STRAT_GAMMA_SCALP';

export interface PermissionScopes {
  allowedStrategies: StrategyId[];
  maxLotSize: number;
  maxCapitalUsd: number;
  canManualExit: boolean;
  canTriggerPanicKill: boolean;
  canViewOwnLedger?: boolean;
  allowedMarkets: ('CRYPTO' | 'INDICES' | 'FOREX' | 'COMMODITIES')[];
}

export interface SessionBinding {
  sessionId: string;
  deviceLabel: string;
  browserInfo: string;
  ipMask: string;
  boundAt: string;
  lastHeartbeat: string;
}

export interface AccessCodeRecord {
  code: string;
  label: string;
  role: RoleTier;
  status: CodeStatus;
  createdByCode: string;
  createdByRole: RoleTier;
  createdAt: string;
  expiresAt: string | null;
  statusReason?: string;
  archivedAt?: string;
  archivedBy?: string;
  scopes: PermissionScopes;
  platformSharePct: number;
  boundSession: SessionBinding | null;
}

export interface MarketTick {
  symbol: string;
  name: string;
  market: 'CRYPTO' | 'INDICES' | 'FOREX' | 'COMMODITIES';
  price: number;
  prevPrice: number;
  bid: number;
  ask: number;
  changePct24h: number;
  volatility: number;
  decimals: number;
  unitPrefix: string;
}

export interface StrategyModule {
  id: StrategyId;
  name: string;
  codeName: string;
  market: 'CRYPTO' | 'INDICES' | 'FOREX' | 'COMMODITIES';
  timeframe: string;
  rrTarget: string;
  enabled: boolean;
  allocatedCapitalUsd: number;
  activeLotSize: number;
  todaySignals: number;
  winRatePct: number;
  toggledBy?: string;
}

export interface TradePosition {
  id: string;
  ownerCode: string;
  symbol: string;
  strategyId: StrategyId;
  side: 'LONG' | 'SHORT';
  lots: number;
  notionalUsd: number;
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  openedAt: string;
  status: 'OPEN' | 'CLOSED';
  exitPrice?: number;
  closedAt?: string;
  closeReason?: string;
}

export interface LedgerEntry {
  code: string;
  label: string;
  role: RoleTier;
  clientDesk: string;
  tradesCount: number;
  winRatePct: number;
  grossPnlUsd: number;
  chargesAndSlippageUsd: number;
  platformSharePct: number;
  settlementStatus: 'ACCRUING' | 'SETTLED' | 'FROZEN';
  lastTradeAt: string;
}

export type ApprovalActionType =
  | 'GLOBAL_PANIC_KILL'
  | 'DISARM_KILL_SWITCH'
  | 'HIGH_CAPITAL_OVERRIDE'
  | 'SENSITIVE_CONFIG_CHANGE'
  | 'SUPER_ADMIN_DELEGATION';

export type ApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface ApprovalRequest {
  id: string;
  actionType: ApprovalActionType;
  title: string;
  description: string;
  requestedByCode: string;
  requestedByRole: RoleTier;
  requestedAt: string;
  requiredApproverRole: 'OWNER' | 'SUPER_ADMIN';
  status: ApprovalStatus;
  riskLevel: 'HIGH' | 'CRITICAL';
  payload: Record<string, string | number | boolean>;
  reviewedByCode?: string;
  reviewedByRole?: RoleTier;
  reviewedAt?: string;
  reviewNote?: string;
}

export type AuditCategory =
  | 'ACCESS'
  | 'DELEGATION'
  | 'PERMISSION'
  | 'EXECUTION'
  | 'APPROVAL'
  | 'SYSTEM';

export interface AuditLogEvent {
  id: string;
  timestamp: string;
  category: AuditCategory;
  action: string;
  actorCode: string;
  actorRole: RoleTier | 'GATEWAY';
  targetCode?: string;
  severity: 'INFO' | 'WARN' | 'CRITICAL';
  summary: string;
  metadata?: Record<string, string | number | boolean>;
}

export interface SystemGovernanceConfig {
  globalKillSwitchActive: boolean;
  killSwitchTriggeredBy?: string;
  killSwitchTriggeredAt?: string;
  defaultPlatformSharePct: number;
  deskMaxCapitalCeilingUsd: number;
  slippageModelBps: number;
}

export interface TerminalDemoState {
  codes: AccessCodeRecord[];
  markets: MarketTick[];
  strategies: StrategyModule[];
  positions: TradePosition[];
  ledger: LedgerEntry[];
  approvals: ApprovalRequest[];
  auditLogs: AuditLogEvent[];
  systemConfig: SystemGovernanceConfig;
}

export const TIER_QUOTAS = {
  OWNER: 1,
  SUPER_ADMIN: 2,
  ADMIN: 5,
} as const;
