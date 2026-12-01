import {
  AccessCodeRecord,
  ApprovalRequest,
  AuditCategory,
  AuditLogEvent,
  CodeStatus,
  PermissionScopes,
  RoleTier,
  SessionBinding,
  StrategyId,
  TerminalDemoState,
  TIER_QUOTAS,
} from './types';

export interface GateValidationResult {
  allowed: boolean;
  codeRecord?: AccessCodeRecord;
  errorTitle?: string;
  errorMessage?: string;
  rejectedStatus?: CodeStatus | 'NOT_FOUND';
}

export function buildDeviceSessionMetadata(): SessionBinding {
  const randomHex = Math.random().toString(16).slice(2, 6).toUpperCase();
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : 'Headless Engine';
  const browser =
    ua.includes('Edg')
      ? 'Edge Institutional'
      : ua.includes('Chrome')
        ? 'Chrome Engine'
        : ua.includes('Firefox')
          ? 'Firefox Secure'
          : 'Web Terminal Client';
  const platform = typeof navigator !== 'undefined' ? navigator.platform || 'Win64' : 'x64';
  const viewport =
    typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : '1440x900';
  const nowIso = new Date().toISOString();

  return {
    sessionId: `SES-${Date.now().toString(36).toUpperCase()}-${randomHex}`,
    deviceLabel: `${platform} Terminal Node`,
    browserInfo: `${browser} (${viewport})`,
    ipMask: '103.84.**.29',
    boundAt: nowIso,
    lastHeartbeat: nowIso,
  };
}

export function appendAuditEvent(
  logs: AuditLogEvent[],
  params: {
    category: AuditCategory;
    action: string;
    actorCode: string;
    actorRole: RoleTier | 'GATEWAY';
    targetCode?: string;
    severity?: 'INFO' | 'WARN' | 'CRITICAL';
    summary: string;
    metadata?: Record<string, string | number | boolean>;
  }
): AuditLogEvent[] {
  const newEvent: AuditLogEvent = {
    id: `AUD-${Math.floor(1000 + Math.random() * 9000)}-${Date.now().toString(36).slice(-3).toUpperCase()}`,
    timestamp: new Date().toISOString(),
    category: params.category,
    action: params.action,
    actorCode: params.actorCode,
    actorRole: params.actorRole,
    targetCode: params.targetCode,
    severity: params.severity || 'INFO',
    summary: params.summary,
    metadata: params.metadata,
  };
  return [newEvent, ...logs].slice(0, 150);
}

/**
 * Validates access code authenticity, lifecycle status (ACTIVE/SUSPENDED/EXPIRED/REVOKED/ARCHIVED),
 * and expiry timestamp without using traditional login forms.
 */
export function validateAccessCodeEntry(
  state: TerminalDemoState,
  rawCode: string
): GateValidationResult {
  const normalized = rawCode.trim().toUpperCase();
  if (!normalized) {
    return {
      allowed: false,
      rejectedStatus: 'NOT_FOUND',
      errorTitle: 'Access Code Required',
      errorMessage: 'Enter a valid cryptographic Access Code to bind this terminal session.',
    };
  }

  const record = state.codes.find((c) => c.code.toUpperCase() === normalized);
  if (!record) {
    return {
      allowed: false,
      rejectedStatus: 'NOT_FOUND',
      errorTitle: 'Unrecognized Access Code',
      errorMessage: `Key "${normalized}" does not exist in the RBAC authority registry.`,
    };
  }

  // Dynamic expiry evaluation
  if (record.status === 'ACTIVE' && record.expiresAt && new Date(record.expiresAt).getTime() < Date.now()) {
    return {
      allowed: false,
      rejectedStatus: 'EXPIRED',
      codeRecord: record,
      errorTitle: 'Access Code Expired',
      errorMessage: `Code ${record.code} expired on ${new Date(record.expiresAt).toLocaleString()}. Contact your issuing authority.`,
    };
  }

  if (record.status !== 'ACTIVE') {
    const reasons: Record<Exclude<CodeStatus, 'ACTIVE'>, string> = {
      SUSPENDED: record.statusReason || 'Code temporarily suspended by risk supervisor.',
      EXPIRED: record.statusReason || 'Validity window elapsed.',
      REVOKED: record.statusReason || 'Permanently revoked by higher authority.',
      ARCHIVED: record.statusReason || 'Soft-archived by desk Admin. Audit record preserved.',
    };
    return {
      allowed: false,
      rejectedStatus: record.status,
      codeRecord: record,
      errorTitle: `Gate Rejected: Status ${record.status}`,
      errorMessage: reasons[record.status],
    };
  }

  return { allowed: true, codeRecord: record };
}

export function getActiveTierCounts(codes: AccessCodeRecord[]) {
  const active = codes.filter((c) => c.status === 'ACTIVE');
  return {
    OWNER: active.filter((c) => c.role === 'OWNER').length,
    SUPER_ADMIN: active.filter((c) => c.role === 'SUPER_ADMIN').length,
    ADMIN: active.filter((c) => c.role === 'ADMIN').length,
    USER: active.filter((c) => c.role === 'USER').length,
  };
}

export function canRoleViewLedger(actor: AccessCodeRecord): boolean {
  if (actor.role === 'OWNER' || actor.role === 'SUPER_ADMIN') return true;
  if (actor.role === 'ADMIN') return false; // Strict restriction: Admins NEVER view Client Earnings/Ledger
  return Boolean(actor.scopes.canViewOwnLedger);
}

export function canActorManageTarget(actor: AccessCodeRecord, target: AccessCodeRecord): boolean {
  if (actor.code === target.code) return false;
  if (actor.role === 'OWNER') return target.role !== 'OWNER';
  if (actor.role === 'SUPER_ADMIN') return target.role === 'ADMIN' || target.role === 'USER';
  if (actor.role === 'ADMIN') return target.role === 'USER';
  return false;
}

/**
 * Exact 4-tier creation matrix:
 * - Owner -> Super Admin (+ can mint emergency Admin/User)
 * - Super Admin -> Admin (max 5 active)
 * - Admin -> User (with granular Permission Scopes)
 */
export function canRoleCreateRole(actorRole: RoleTier, targetRole: RoleTier): { ok: boolean; reason?: string } {
  if (actorRole === 'OWNER') {
    if (targetRole === 'OWNER') return { ok: false, reason: 'Root Owner slot is strictly capped at 1.' };
    return { ok: true };
  }
  if (actorRole === 'SUPER_ADMIN') {
    if (targetRole === 'ADMIN' || targetRole === 'USER') return { ok: true };
    return { ok: false, reason: 'Super Admins can delegate Admin (and User) codes, never Super Admin or Owner.' };
  }
  if (actorRole === 'ADMIN') {
    if (targetRole === 'USER') return { ok: true };
    return { ok: false, reason: 'Admins are strictly restricted to issuing User access codes only.' };
  }
  return { ok: false, reason: 'Standard Users cannot issue access codes.' };
}

export function createDelegatedCode(
  state: TerminalDemoState,
  actor: AccessCodeRecord,
  params: {
    code: string;
    label: string;
    targetRole: RoleTier;
    expiryDays: number;
    platformSharePct: number;
    scopes: PermissionScopes;
  }
): { state: TerminalDemoState; ok: boolean; error?: string } {
  const perm = canRoleCreateRole(actor.role, params.targetRole);
  if (!perm.ok) return { state, ok: false, error: perm.reason };

  const cleanCode = params.code.trim().toUpperCase();
  if (!cleanCode || cleanCode.length < 5) {
    return { state, ok: false, error: 'Access Code must be at least 5 characters.' };
  }
  if (state.codes.some((c) => c.code.toUpperCase() === cleanCode)) {
    return { state, ok: false, error: `Access Code "${cleanCode}" already exists.` };
  }

  const counts = getActiveTierCounts(state.codes);
  if (params.targetRole === 'SUPER_ADMIN' && counts.SUPER_ADMIN >= TIER_QUOTAS.SUPER_ADMIN) {
    return {
      state,
      ok: false,
      error: `Super Admin quota (${TIER_QUOTAS.SUPER_ADMIN}/${TIER_QUOTAS.SUPER_ADMIN}) reached. Revoke an existing Super Admin first.`,
    };
  }
  if (params.targetRole === 'ADMIN' && counts.ADMIN >= TIER_QUOTAS.ADMIN) {
    return {
      state,
      ok: false,
      error: `Admin quota (${TIER_QUOTAS.ADMIN}/${TIER_QUOTAS.ADMIN}) reached. Suspend/archive an existing Admin first.`,
    };
  }

  const nowIso = new Date().toISOString();
  const expiresAt = new Date(Date.now() + Math.max(1, params.expiryDays) * 86400_000).toISOString();

  const newRecord: AccessCodeRecord = {
    code: cleanCode,
    label: params.label.trim() || `${params.targetRole} Desk Key`,
    role: params.targetRole,
    status: 'ACTIVE',
    createdByCode: actor.code,
    createdByRole: actor.role,
    createdAt: nowIso,
    expiresAt,
    platformSharePct: params.targetRole === 'USER' ? Math.max(0, Math.min(80, params.platformSharePct)) : 0,
    scopes: params.scopes,
    boundSession: null,
  };

  const nextLedger =
    params.targetRole === 'USER'
      ? [
          {
            code: cleanCode,
            label: newRecord.label,
            role: 'USER' as const,
            clientDesk: actor.label,
            tradesCount: 0,
            winRatePct: 0,
            grossPnlUsd: 0,
            chargesAndSlippageUsd: 0,
            platformSharePct: newRecord.platformSharePct,
            settlementStatus: 'ACCRUING' as const,
            lastTradeAt: nowIso,
          },
          ...state.ledger,
        ]
      : state.ledger;

  return {
    ok: true,
    state: {
      ...state,
      codes: [newRecord, ...state.codes],
      ledger: nextLedger,
      auditLogs: appendAuditEvent(state.auditLogs, {
        category: 'DELEGATION',
        action: 'CODE_CREATED',
        actorCode: actor.code,
        actorRole: actor.role,
        targetCode: cleanCode,
        severity: params.targetRole === 'SUPER_ADMIN' ? 'WARN' : 'INFO',
        summary: `${actor.role} (${actor.code}) generated ${params.targetRole} code ${cleanCode} (${newRecord.label}).`,
        metadata: {
          maxLotSize: params.scopes.maxLotSize,
          maxCapitalUsd: params.scopes.maxCapitalUsd,
          manualExit: params.scopes.canManualExit,
        },
      }),
    },
  };
}

/**
 * Admins CANNOT perform hard deletes; removal is strictly Soft-Archive with mandatory reason.
 * Owner/Super Admin can revoke Super Admins/Admins/Users cleanly.
 */
export function transitionCodeStatus(
  state: TerminalDemoState,
  actor: AccessCodeRecord,
  targetCode: string,
  nextStatus: CodeStatus,
  reason: string
): { state: TerminalDemoState; ok: boolean; error?: string } {
  const target = state.codes.find((c) => c.code === targetCode);
  if (!target) return { state, ok: false, error: 'Target code not found.' };
  if (!canActorManageTarget(actor, target)) {
    return { state, ok: false, error: `${actor.role} lacks authority over ${target.role} (${target.code}).` };
  }

  // Enforce strict Admin rule: Admins can ONLY soft-archive or suspend Users, NEVER revoke/hard-delete
  if (actor.role === 'ADMIN' && nextStatus === 'REVOKED') {
    return {
      state,
      ok: false,
      error: 'RBAC Policy: Admins cannot hard-delete or permanently revoke keys. Use Soft-Archive with reason.',
    };
  }

  if (nextStatus === 'ARCHIVED' && !reason.trim()) {
    return { state, ok: false, error: 'Mandatory archive reason is required for Soft-Archive compliance.' };
  }

  const nowIso = new Date().toISOString();
  const updatedCodes = state.codes.map((c) => {
    if (c.code !== targetCode) return c;
    return {
      ...c,
      status: nextStatus,
      statusReason: reason.trim() || c.statusReason,
      archivedAt: nextStatus === 'ARCHIVED' ? nowIso : c.archivedAt,
      archivedBy: nextStatus === 'ARCHIVED' ? actor.code : c.archivedBy,
      boundSession: nextStatus === 'ACTIVE' ? c.boundSession : null,
    };
  });

  const actionName =
    nextStatus === 'ARCHIVED'
      ? 'CODE_SOFT_ARCHIVED'
      : nextStatus === 'REVOKED'
        ? 'CODE_REVOKED'
        : nextStatus === 'SUSPENDED'
          ? 'CODE_SUSPENDED'
          : 'CODE_REACTIVATED';

  return {
    ok: true,
    state: {
      ...state,
      codes: updatedCodes,
      auditLogs: appendAuditEvent(state.auditLogs, {
        category: nextStatus === 'ARCHIVED' || nextStatus === 'REVOKED' ? 'DELEGATION' : 'PERMISSION',
        action: actionName,
        actorCode: actor.code,
        actorRole: actor.role,
        targetCode,
        severity: nextStatus === 'REVOKED' || nextStatus === 'ARCHIVED' ? 'WARN' : 'INFO',
        summary: `${actor.code} transitioned ${targetCode} → ${nextStatus}${reason ? ` (Reason: ${reason.trim()})` : ''}.`,
      }),
    },
  };
}

export function submitApprovalRequest(
  state: TerminalDemoState,
  actor: AccessCodeRecord,
  req: {
    actionType: ApprovalRequest['actionType'];
    title: string;
    description: string;
    requiredApproverRole: 'OWNER' | 'SUPER_ADMIN';
    riskLevel: 'HIGH' | 'CRITICAL';
    payload: Record<string, string | number | boolean>;
  }
): TerminalDemoState {
  const newReq: ApprovalRequest = {
    id: `APR-${Math.floor(402 + Math.random() * 590)}`,
    actionType: req.actionType,
    title: req.title,
    description: req.description,
    requestedByCode: actor.code,
    requestedByRole: actor.role,
    requestedAt: new Date().toISOString(),
    requiredApproverRole: req.requiredApproverRole,
    status: 'PENDING',
    riskLevel: req.riskLevel,
    payload: req.payload,
  };

  return {
    ...state,
    approvals: [newReq, ...state.approvals],
    auditLogs: appendAuditEvent(state.auditLogs, {
      category: 'APPROVAL',
      action: 'APPROVAL_REQUESTED',
      actorCode: actor.code,
      actorRole: actor.role,
      severity: req.riskLevel === 'CRITICAL' ? 'CRITICAL' : 'WARN',
      summary: `${actor.code} (${actor.role}) created ${req.riskLevel} approval request ${newReq.id}: ${req.title}`,
      metadata: { approvalId: newReq.id, requiredApproverRole: req.requiredApproverRole },
    }),
  };
}

export function resolveApprovalRequest(
  state: TerminalDemoState,
  actor: AccessCodeRecord,
  approvalId: string,
  decision: 'APPROVED' | 'REJECTED',
  reviewNote: string
): { state: TerminalDemoState; ok: boolean; error?: string } {
  const targetReq = state.approvals.find((r) => r.id === approvalId);
  if (!targetReq) return { state, ok: false, error: 'Approval request not found.' };
  if (targetReq.status !== 'PENDING') {
    return { state, ok: false, error: `Request ${approvalId} is already ${targetReq.status}.` };
  }

  // Maker-Checker Authority Check:
  if (targetReq.requiredApproverRole === 'OWNER' && actor.role !== 'OWNER') {
    return {
      state,
      ok: false,
      error: `Strict Maker-Checker Lock: Only OWNER can resolve ${targetReq.actionType}. Escalate to OWNER-ROOT-01.`,
    };
  }
  if (targetReq.requiredApproverRole === 'SUPER_ADMIN' && actor.role !== 'OWNER' && actor.role !== 'SUPER_ADMIN') {
    return {
      state,
      ok: false,
      error: 'Only Super Admin or Owner can approve operational escalations.',
    };
  }
  // Prevent self-approval by non-Owner if actor submitted it
  if (targetReq.requestedByCode === actor.code && actor.role !== 'OWNER') {
    return {
      state,
      ok: false,
      error: 'Maker-Checker violation: Requester cannot self-approve their own request.',
    };
  }

  const nowIso = new Date().toISOString();
  let nextState: TerminalDemoState = {
    ...state,
    approvals: state.approvals.map((r) =>
      r.id === approvalId
        ? {
            ...r,
            status: decision,
            reviewedByCode: actor.code,
            reviewedByRole: actor.role,
            reviewedAt: nowIso,
            reviewNote: reviewNote.trim() || `${decision} by ${actor.role}`,
          }
        : r
    ),
  };

  // Apply approved side-effects atomically
  if (decision === 'APPROVED') {
    if (targetReq.actionType === 'GLOBAL_PANIC_KILL') {
      nextState = {
        ...nextState,
        systemConfig: {
          ...nextState.systemConfig,
          globalKillSwitchActive: true,
          killSwitchTriggeredBy: `${targetReq.requestedByCode} (Approved by ${actor.code})`,
          killSwitchTriggeredAt: nowIso,
        },
        strategies: nextState.strategies.map((s) => ({ ...s, enabled: false })),
      };
    } else if (targetReq.actionType === 'DISARM_KILL_SWITCH') {
      nextState = {
        ...nextState,
        systemConfig: {
          ...nextState.systemConfig,
          globalKillSwitchActive: false,
          killSwitchTriggeredBy: undefined,
          killSwitchTriggeredAt: undefined,
        },
      };
    } else if (targetReq.actionType === 'HIGH_CAPITAL_OVERRIDE') {
      const targetCode = String(targetReq.payload.targetCode || '');
      const newCap = Number(targetReq.payload.requestedCapUsd || 0);
      const newLots = Number(targetReq.payload.requestedMaxLots || 0);
      if (targetCode && newCap > 0) {
        nextState = {
          ...nextState,
          codes: nextState.codes.map((c) =>
            c.code === targetCode
              ? {
                  ...c,
                  scopes: {
                    ...c.scopes,
                    maxCapitalUsd: newCap,
                    maxLotSize: newLots > 0 ? newLots : c.scopes.maxLotSize,
                  },
                }
              : c
          ),
        };
      }
    } else if (targetReq.actionType === 'SENSITIVE_CONFIG_CHANGE') {
      const newFee = Number(targetReq.payload.newFeePct);
      if (Number.isFinite(newFee) && newFee >= 0 && newFee <= 50) {
        nextState = {
          ...nextState,
          systemConfig: {
            ...nextState.systemConfig,
            defaultPlatformSharePct: newFee,
          },
        };
      }
    }
  }

  nextState = {
    ...nextState,
    auditLogs: appendAuditEvent(nextState.auditLogs, {
      category: 'APPROVAL',
      action: decision === 'APPROVED' ? 'APPROVAL_APPROVED' : 'APPROVAL_REJECTED',
      actorCode: actor.code,
      actorRole: actor.role,
      targetCode: String(targetReq.payload.targetCode || targetReq.requestedByCode),
      severity: decision === 'APPROVED' && targetReq.actionType === 'GLOBAL_PANIC_KILL' ? 'CRITICAL' : 'WARN',
      summary: `${actor.code} (${actor.role}) ${decision} ${approvalId} (${targetReq.title}).`,
      metadata: { approvalId, decision },
    }),
  };

  return { ok: true, state: nextState };
}

export function isStrategyPermittedForActor(actor: AccessCodeRecord, strategyId: StrategyId): boolean {
  if (actor.role === 'OWNER' || actor.role === 'SUPER_ADMIN') return true;
  return actor.scopes.allowedStrategies.includes(strategyId);
}
