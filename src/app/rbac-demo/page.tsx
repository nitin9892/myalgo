'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowLeft,
  DollarSign,
  FileText,
  KeyRound,
  Lock,
  Monitor,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Users,
} from 'lucide-react';
import { createInitialDemoState } from '@/lib/rbac-demo/seedData';
import {
  appendAuditEvent,
  buildDeviceSessionMetadata,
  canRoleViewLedger,
  createDelegatedCode,
  isStrategyPermittedForActor,
  resolveApprovalRequest,
  submitApprovalRequest,
  transitionCodeStatus,
  validateAccessCodeEntry,
} from '@/lib/rbac-demo/rbacEngine';
import {
  AccessCodeRecord,
  ApprovalRequest,
  PermissionScopes,
  RoleTier,
  SessionBinding,
  StrategyId,
  TerminalDemoState,
} from '@/lib/rbac-demo/types';
import { AccessCodeGate } from '@/components/rbac-demo/AccessCodeGate';
import { AccessHierarchyPanel } from '@/components/rbac-demo/AccessHierarchyPanel';
import { ApprovalQueuePanel } from '@/components/rbac-demo/ApprovalQueuePanel';
import { EarningsLedgerPanel } from '@/components/rbac-demo/EarningsLedgerPanel';
import { TelemetryAuditPanel } from '@/components/rbac-demo/TelemetryAuditPanel';
import { TradingTerminalPanel } from '@/components/rbac-demo/TradingTerminalPanel';

const STORAGE_STATE_KEY = 'myalgo_rbac_demo_state_v1';
const STORAGE_SESSION_KEY = 'myalgo_rbac_demo_session_v1';

type TabId = 'TERMINAL' | 'HIERARCHY' | 'APPROVALS' | 'LEDGER' | 'AUDIT';

export default function RbacTerminalDemoPage() {
  const [hydrated, setHydrated] = useState(false);
  const [state, setState] = useState<TerminalDemoState>(() => createInitialDemoState());
  const [activeCode, setActiveCode] = useState<string | null>(null);
  const [activeSession, setActiveSession] = useState<SessionBinding | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>('TERMINAL');
  const [ticksPaused, setTicksPaused] = useState(false);
  const [lockNotice, setLockNotice] = useState<string | null>(null);

  // Hydrate persisted state & active session without email/password login
  useEffect(() => {
    try {
      const savedState = localStorage.getItem(STORAGE_STATE_KEY);
      if (savedState) {
        const parsed = JSON.parse(savedState);
        if (parsed && Array.isArray(parsed.codes)) {
          setState(parsed);
        }
      }
      const savedSession = localStorage.getItem(STORAGE_SESSION_KEY);
      if (savedSession) {
        const parsedSes = JSON.parse(savedSession);
        if (parsedSes?.code && parsedSes?.session) {
          setActiveCode(parsedSes.code);
          setActiveSession(parsedSes.session);
        }
      }
    } catch {
      // Fallback safely to seed state
    } finally {
      setHydrated(true);
    }
  }, []);

  // Persist demo state changes
  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_STATE_KEY, JSON.stringify(state));
    } catch {}
  }, [state, hydrated]);

  // Persist active access-code session
  useEffect(() => {
    if (!hydrated) return;
    try {
      if (activeCode && activeSession) {
        localStorage.setItem(
          STORAGE_SESSION_KEY,
          JSON.stringify({ code: activeCode, session: activeSession })
        );
      } else {
        localStorage.removeItem(STORAGE_SESSION_KEY);
      }
    } catch {}
  }, [activeCode, activeSession, hydrated]);

  // Simulated 1s live institutional market tick engine
  useEffect(() => {
    if (!hydrated || !activeCode || ticksPaused) return;
    const timer = setInterval(() => {
      setState((prev) => ({
        ...prev,
        markets: prev.markets.map((m) => {
          const drift = (Math.random() - 0.49) * m.volatility;
          const nextPrice = Number(Math.max(0.0001, m.price * (1 + drift)).toFixed(m.decimals));
          const spreadHalf = Math.max(Math.pow(10, -m.decimals), nextPrice * 0.00012);
          return {
            ...m,
            prevPrice: m.price,
            price: nextPrice,
            bid: Number((nextPrice - spreadHalf).toFixed(m.decimals)),
            ask: Number((nextPrice + spreadHalf).toFixed(m.decimals)),
            changePct24h: Number((m.changePct24h + drift * 100).toFixed(2)),
          };
        }),
      }));
    }, 1000);
    return () => clearInterval(timer);
  }, [hydrated, activeCode, ticksPaused]);

  const currentActor: AccessCodeRecord | null =
    activeCode ? state.codes.find((c) => c.code === activeCode) || null : null;

  // Auto-lock gate immediately if the active key stops being ACTIVE (e.g. revoked/archived)
  useEffect(() => {
    if (activeCode && (!currentActor || currentActor.status !== 'ACTIVE')) {
      setLockNotice(`Active key ${activeCode} is no longer ACTIVE (${currentActor?.status || 'REMOVED'}). Session locked.`);
      setActiveCode(null);
      setActiveSession(null);
    }
  }, [activeCode, currentActor]);

  const handleValidateAndEnter = (rawCode: string) => {
    const res = validateAccessCodeEntry(state, rawCode);
    if (!res.allowed || !res.codeRecord) {
      setState((prev) => ({
        ...prev,
        auditLogs: appendAuditEvent(prev.auditLogs, {
          category: 'ACCESS',
          action: 'SESSION_REJECTED',
          actorCode: rawCode.trim().toUpperCase() || 'EMPTY',
          actorRole: 'GATEWAY',
          targetCode: rawCode.trim().toUpperCase(),
          severity: 'CRITICAL',
          summary: `Gate rejected access key "${rawCode.trim().toUpperCase()}": ${res.errorTitle}`,
          metadata: { status: res.rejectedStatus || 'UNKNOWN' },
        }),
      }));
      return res;
    }

    const ses = buildDeviceSessionMetadata();
    const record = res.codeRecord;
    setState((prev) => ({
      ...prev,
      codes: prev.codes.map((c) =>
        c.code === record.code ? { ...c, boundSession: ses } : c
      ),
      auditLogs: appendAuditEvent(prev.auditLogs, {
        category: 'ACCESS',
        action: 'SESSION_AUTHENTICATED',
        actorCode: record.code,
        actorRole: record.role,
        severity: 'INFO',
        summary: `Bound ${record.role} session ${ses.sessionId} for key ${record.code} (${ses.deviceLabel}).`,
        metadata: { sessionId: ses.sessionId, device: ses.browserInfo },
      }),
    }));
    setActiveCode(record.code);
    setActiveSession(ses);
    setLockNotice(null);
    if (activeTab === 'LEDGER' && !canRoleViewLedger(record)) {
      setActiveTab('TERMINAL');
    }
    return res;
  };

  const handleLockGate = () => {
    if (currentActor && activeSession) {
      setState((prev) => ({
        ...prev,
        auditLogs: appendAuditEvent(prev.auditLogs, {
          category: 'ACCESS',
          action: 'SESSION_LOCKED_SWITCH',
          actorCode: currentActor.code,
          actorRole: currentActor.role,
          severity: 'INFO',
          summary: `${currentActor.code} locked session ${activeSession.sessionId} to switch Access Code.`,
        }),
      }));
    }
    setLockNotice(`Session ${activeSession?.sessionId || ''} locked. Enter or quick-select an Access Code to re-open.`);
    setActiveCode(null);
    setActiveSession(null);
  };

  const handleResetDemoState = () => {
    const fresh = createInitialDemoState();
    setState(fresh);
    setActiveCode(null);
    setActiveSession(null);
    setLockNotice('Demo state restored to clean institutional seed.');
    try {
      localStorage.removeItem(STORAGE_STATE_KEY);
      localStorage.removeItem(STORAGE_SESSION_KEY);
    } catch {}
  };

  if (!hydrated) {
    return (
      <div className="min-h-screen bg-[#06090f] flex items-center justify-center text-slate-400 font-mono text-xs">
        Initializing Cryptographic Access Gate...
      </div>
    );
  }

  if (!currentActor || !activeSession) {
    return (
      <AccessCodeGate
        onValidateAndEnter={handleValidateAndEnter}
        onResetDemoState={handleResetDemoState}
        lockNotice={lockNotice}
      />
    );
  }

  const pendingApprovals = state.approvals.filter((a) => a.status === 'PENDING').length;
  const ledgerAllowed = canRoleViewLedger(currentActor);

  // Handlers
  const handleCreateCode = (params: {
    code: string;
    label: string;
    targetRole: RoleTier;
    expiryDays: number;
    platformSharePct: number;
    scopes: PermissionScopes;
  }) => {
    const res = createDelegatedCode(state, currentActor, params);
    if (res.ok) setState(res.state);
    return { ok: res.ok, error: res.error };
  };

  const handleTransitionStatus = (
    targetCode: string,
    nextStatus: AccessCodeRecord['status'],
    reason: string
  ) => {
    const res = transitionCodeStatus(state, currentActor, targetCode, nextStatus, reason);
    if (res.ok) setState(res.state);
    return { ok: res.ok, error: res.error };
  };

  const handleUpdateScopes = (targetCode: string, scopes: PermissionScopes) => {
    setState((prev) => ({
      ...prev,
      codes: prev.codes.map((c) => (c.code === targetCode ? { ...c, scopes } : c)),
      auditLogs: appendAuditEvent(prev.auditLogs, {
        category: 'PERMISSION',
        action: 'SCOPE_UPDATED',
        actorCode: currentActor.code,
        actorRole: currentActor.role,
        targetCode,
        severity: 'WARN',
        summary: `${currentActor.code} updated scopes for ${targetCode} (ManualExit=${scopes.canManualExit}, PanicKill=${scopes.canTriggerPanicKill}).`,
      }),
    }));
  };

  const handleToggleStrategy = (strategyId: StrategyId) => {
    if (state.systemConfig.globalKillSwitchActive) return;
    if (!isStrategyPermittedForActor(currentActor, strategyId)) return;
    setState((prev) => {
      const target = prev.strategies.find((s) => s.id === strategyId);
      const nextEnabled = !target?.enabled;
      return {
        ...prev,
        strategies: prev.strategies.map((s) =>
          s.id === strategyId ? { ...s, enabled: nextEnabled, toggledBy: currentActor.code } : s
        ),
        auditLogs: appendAuditEvent(prev.auditLogs, {
          category: 'EXECUTION',
          action: 'STRATEGY_TOGGLED',
          actorCode: currentActor.code,
          actorRole: currentActor.role,
          severity: 'INFO',
          summary: `${currentActor.code} set ${target?.name || strategyId} → ${nextEnabled ? 'RUNNING' : 'PAUSED'}.`,
        }),
      };
    });
  };

  const handlePlaceSimulatedOrder = (order: {
    symbol: string;
    strategyId: StrategyId;
    side: 'LONG' | 'SHORT';
    lots: number;
  }) => {
    if (state.systemConfig.globalKillSwitchActive) {
      return { ok: false, error: 'Global Kill Switch is armed. Execution blocked.' };
    }
    if (!isStrategyPermittedForActor(currentActor, order.strategyId)) {
      return { ok: false, error: `Strategy ${order.strategyId} is not allowed in your Access Code scope.` };
    }
    const tick = state.markets.find((m) => m.symbol === order.symbol);
    if (!tick) return { ok: false, error: 'Instrument unavailable.' };

    const estimatedNotional = Math.round(order.lots * 4800);
    if (order.lots > currentActor.scopes.maxLotSize || estimatedNotional > currentActor.scopes.maxCapitalUsd) {
      return {
        ok: false,
        overLimit: true,
        estimatedNotional,
        error: `Scope Cap Exceeded: Max ${currentActor.scopes.maxLotSize} lots / $${currentActor.scopes.maxCapitalUsd.toLocaleString()} (Order: ${order.lots} lots / $${estimatedNotional.toLocaleString()}).`,
      };
    }

    const slDist = tick.price * 0.004;
    const tpDist = slDist * 3;
    const newPos = {
      id: `POS-${Math.floor(9100 + Math.random() * 890)}`,
      ownerCode: currentActor.code,
      symbol: order.symbol,
      strategyId: order.strategyId,
      side: order.side,
      lots: order.lots,
      notionalUsd: estimatedNotional,
      entryPrice: tick.price,
      stopLoss: Number((order.side === 'LONG' ? tick.price - slDist : tick.price + slDist).toFixed(tick.decimals)),
      takeProfit: Number((order.side === 'LONG' ? tick.price + tpDist : tick.price - tpDist).toFixed(tick.decimals)),
      openedAt: new Date().toISOString(),
      status: 'OPEN' as const,
    };

    setState((prev) => ({
      ...prev,
      positions: [newPos, ...prev.positions],
      auditLogs: appendAuditEvent(prev.auditLogs, {
        category: 'EXECUTION',
        action: 'ORDER_EXECUTED',
        actorCode: currentActor.code,
        actorRole: currentActor.role,
        severity: 'INFO',
        summary: `Filled ${order.side} ${order.lots} lots ${order.symbol} @ ${tick.price} (${order.strategyId}).`,
        metadata: { positionId: newPos.id, notionalUsd: estimatedNotional },
      }),
    }));
    return { ok: true };
  };

  const handleManualExitPosition = (positionId: string) => {
    const canExit =
      currentActor.role === 'OWNER' ||
      currentActor.role === 'SUPER_ADMIN' ||
      currentActor.scopes.canManualExit;
    if (!canExit) {
      return { ok: false, error: 'Manual Exit prohibited by your Access Code permission scope.' };
    }
    const pos = state.positions.find((p) => p.id === positionId);
    if (!pos) return { ok: false, error: 'Position not found.' };
    const tick = state.markets.find((m) => m.symbol === pos.symbol);
    const exitPx = tick?.price || pos.entryPrice;
    const pctMove =
      pos.side === 'LONG'
        ? (exitPx - pos.entryPrice) / pos.entryPrice
        : (pos.entryPrice - exitPx) / pos.entryPrice;
    const realizedPnl = Number((pos.notionalUsd * pctMove).toFixed(2));
    const slippage = Number((pos.notionalUsd * (state.systemConfig.slippageModelBps / 10000)).toFixed(2));

    setState((prev) => ({
      ...prev,
      positions: prev.positions.map((p) =>
        p.id === positionId
          ? {
              ...p,
              status: 'CLOSED',
              exitPrice: exitPx,
              closedAt: new Date().toISOString(),
              closeReason: `Manual Exit by ${currentActor.code}`,
            }
          : p
      ),
      ledger: prev.ledger.map((l) =>
        l.code === pos.ownerCode
          ? {
              ...l,
              tradesCount: l.tradesCount + 1,
              grossPnlUsd: Number((l.grossPnlUsd + realizedPnl).toFixed(2)),
              chargesAndSlippageUsd: Number((l.chargesAndSlippageUsd + slippage).toFixed(2)),
              lastTradeAt: new Date().toISOString(),
            }
          : l
      ),
      auditLogs: appendAuditEvent(prev.auditLogs, {
        category: 'EXECUTION',
        action: 'POSITION_MANUAL_EXIT',
        actorCode: currentActor.code,
        actorRole: currentActor.role,
        targetCode: pos.ownerCode,
        severity: 'WARN',
        summary: `Closed ${pos.id} (${pos.symbol}) @ ${exitPx} • Realized: ${realizedPnl >= 0 ? '+' : ''}$${realizedPnl}`,
      }),
    }));
    return { ok: true };
  };

  const handleTriggerPanicKillSwitch = () => {
    const allowed =
      currentActor.role === 'OWNER' ||
      currentActor.role === 'SUPER_ADMIN' ||
      currentActor.scopes.canTriggerPanicKill;
    if (!allowed) {
      return { ok: false, error: 'Panic Kill Switch request is disabled on your Access Code scope.' };
    }
    const isDisarm = state.systemConfig.globalKillSwitchActive;
    setState((prev) =>
      submitApprovalRequest(prev, currentActor, {
        actionType: isDisarm ? 'DISARM_KILL_SWITCH' : 'GLOBAL_PANIC_KILL',
        title: isDisarm
          ? 'Disarm Global Kill Switch & Resume Algos'
          : 'GLOBAL PANIC / KILL SWITCH ACTIVATION',
        description: isDisarm
          ? `Requesting Owner final approval to disarm emergency halt and resume desks.`
          : `Triggered by ${currentActor.code} (${currentActor.role}). Requires Owner final approval to freeze all strategies & terminals.`,
        requiredApproverRole: 'OWNER',
        riskLevel: 'CRITICAL',
        payload: {
          triggeredBy: currentActor.code,
          action: isDisarm ? 'DISARM' : 'FREEZE_ALL',
        },
      })
    );
    setActiveTab('APPROVALS');
    return { ok: true };
  };

  const handleRequestOverride = (requestedLots: number, estimatedNotional: number) => {
    setState((prev) =>
      submitApprovalRequest(prev, currentActor, {
        actionType: 'HIGH_CAPITAL_OVERRIDE',
        title: `Capital Override Request: ${currentActor.code} ($${estimatedNotional.toLocaleString()})`,
        description: `Order for ${requestedLots} lots exceeded desk scope limit. Requesting Owner authorization.`,
        requiredApproverRole: 'OWNER',
        riskLevel: 'HIGH',
        payload: {
          targetCode: currentActor.code,
          requestedMaxLots: requestedLots,
          requestedCapUsd: Math.max(estimatedNotional, currentActor.scopes.maxCapitalUsd * 2),
        },
      })
    );
  };

  const handleSubmitApproval = (req: {
    actionType: ApprovalRequest['actionType'];
    title: string;
    description: string;
    requiredApproverRole: 'OWNER' | 'SUPER_ADMIN';
    riskLevel: 'HIGH' | 'CRITICAL';
    payload: Record<string, string | number | boolean>;
  }) => {
    setState((prev) => submitApprovalRequest(prev, currentActor, req));
  };

  const handleResolveApproval = (
    approvalId: string,
    decision: 'APPROVED' | 'REJECTED',
    reviewNote: string
  ) => {
    const res = resolveApprovalRequest(state, currentActor, approvalId, decision, reviewNote);
    if (res.ok) setState(res.state);
    return { ok: res.ok, error: res.error };
  };

  const roleColors: Record<RoleTier, string> = {
    OWNER: 'bg-amber-500/15 border-amber-500/50 text-amber-300',
    SUPER_ADMIN: 'bg-purple-500/15 border-purple-500/50 text-purple-300',
    ADMIN: 'bg-cyan-500/15 border-cyan-500/50 text-cyan-300',
    USER: 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300',
  };

  return (
    <div className="min-h-screen bg-[#06090f] text-slate-100">
      {/* Sticky Institutional Session Header */}
      <header className="sticky top-0 z-30 bg-[#0b111c]/95 backdrop-blur border-b border-slate-800 px-4 sm:px-6 py-3">
        <div className="max-w-[1600px] mx-auto flex flex-wrap items-center justify-between gap-3">
          {/* Brand + Active Key */}
          <div className="flex items-center gap-3 flex-wrap">
            <Link
              href="/"
              className="p-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-white transition-colors"
              title="Back to Main Trading Workspace"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div className="flex items-center gap-2">
              <Terminal className="w-5 h-5 text-cyan-400" />
              <span className="font-black text-sm sm:text-base tracking-tight text-white">
                RBAC Algo Terminal
              </span>
            </div>

            <div className={`px-2.5 py-1 rounded-lg border text-xs font-mono font-bold flex items-center gap-1.5 ${roleColors[currentActor.role]}`}>
              <KeyRound className="w-3.5 h-3.5" />
              {currentActor.code} ({currentActor.role})
            </div>

            <div className="hidden xl:flex items-center gap-2 px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-[10px] font-mono text-slate-400">
              <Monitor className="w-3 h-3 text-emerald-400" />
              <span>{activeSession.sessionId}</span>
              <span>•</span>
              <span>{activeSession.browserInfo}</span>
              <span>•</span>
              <span>IP {activeSession.ipMask}</span>
            </div>
          </div>

          {/* Role Quick-Switchers + Lock / Switch Gate Trigger (NO Logout button) */}
          <div className="flex items-center gap-2 flex-wrap">
            <div className="hidden md:flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800">
              <span className="text-[10px] font-mono text-slate-500 px-2">Perspective:</span>
              {[
                { code: 'OWNER-ROOT-01', label: 'Owner' },
                { code: 'SUPER-ADMIN-01', label: 'Super Admin' },
                { code: 'ADMIN-OPS-01', label: 'Admin' },
                { code: 'USER-TRADER-01', label: 'User' },
              ].map((sw) => (
                <button
                  key={sw.code}
                  type="button"
                  onClick={() => handleValidateAndEnter(sw.code)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                    currentActor.code === sw.code
                      ? 'bg-cyan-500 text-slate-950'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  {sw.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleLockGate}
              className="px-3.5 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 font-bold text-xs flex items-center gap-1.5 transition-all"
            >
              <Lock className="w-3.5 h-3.5" />
              Lock / Switch Access Code
            </button>

            <button
              type="button"
              onClick={handleResetDemoState}
              className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-white"
              title="Reset Demo Seed State"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Active Role Authority Matrix Strip + Navigation Tabs */}
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 pt-5 space-y-5 pb-12">
        <div className="p-3.5 rounded-xl bg-[#0b111c] border border-slate-800 flex flex-wrap items-center justify-between gap-3 text-[11px] font-mono">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-slate-400 font-bold uppercase">Authority Profile:</span>
            <span className="text-white font-bold">{currentActor.label}</span>
            <span className="text-slate-600">|</span>
            <span className={currentActor.role === 'OWNER' ? 'text-amber-300' : 'text-slate-500'}>
              Owner Approvals: {currentActor.role === 'OWNER' ? 'FINAL APPROVER' : 'REQUEST ONLY'}
            </span>
            <span className="text-slate-600">|</span>
            <span className={ledgerAllowed ? 'text-emerald-400' : 'text-rose-400'}>
              Earnings Ledger: {ledgerAllowed ? (currentActor.role === 'USER' ? 'OWN SLICE' : 'FULL ACCESS') : 'BLOCKED'}
            </span>
            <span className="text-slate-600">|</span>
            <span className="text-cyan-300">
              Code Removal: {currentActor.role === 'ADMIN' ? 'SOFT-ARCHIVE ONLY' : currentActor.role === 'USER' ? 'NONE' : 'REVOKE + ARCHIVE'}
            </span>
          </div>

          <div className="text-slate-500">
            Scope Ceiling: {currentActor.scopes.maxLotSize} Lots / ${currentActor.scopes.maxCapitalUsd.toLocaleString()}
          </div>
        </div>

        {/* Section Tabs */}
        <nav className="flex items-center gap-2 flex-wrap border-b border-slate-800 pb-3">
          {[
            { id: 'TERMINAL' as TabId, label: 'Trading Terminal & Ticks', icon: Activity },
            { id: 'HIERARCHY' as TabId, label: 'Hierarchy & Access Codes', icon: Users },
            {
              id: 'APPROVALS' as TabId,
              label: `Maker-Checker Approvals${pendingApprovals > 0 ? ` (${pendingApprovals})` : ''}`,
              icon: ShieldCheck,
            },
            {
              id: 'LEDGER' as TabId,
              label: ledgerAllowed ? 'Earnings & Ledger' : 'Earnings Ledger (Restricted)',
              icon: DollarSign,
            },
            { id: 'AUDIT' as TabId, label: `Telemetry & Audit Log (${state.auditLogs.length})`, icon: FileText },
          ].map((tab) => {
            const Icon = tab.icon;
            const isSelected = activeTab === tab.id;
            const isLockedLedger = tab.id === 'LEDGER' && !ledgerAllowed;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 border transition-all ${
                  isSelected
                    ? 'bg-cyan-500 text-slate-950 border-cyan-400 shadow-lg shadow-cyan-500/20'
                    : isLockedLedger
                      ? 'bg-slate-950 text-rose-400/80 border-slate-800 hover:border-rose-500/40'
                      : 'bg-[#0b111c] text-slate-300 border-slate-800 hover:border-slate-700 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
                {isLockedLedger && <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />}
              </button>
            );
          })}
        </nav>

        {/* Active View */}
        {activeTab === 'TERMINAL' && (
          <TradingTerminalPanel
            state={state}
            actor={currentActor}
            ticksPaused={ticksPaused}
            onToggleTicks={() => setTicksPaused((p) => !p)}
            onToggleStrategy={handleToggleStrategy}
            onPlaceSimulatedOrder={handlePlaceSimulatedOrder}
            onManualExitPosition={handleManualExitPosition}
            onTriggerPanicKillSwitch={handleTriggerPanicKillSwitch}
            onRequestOverride={handleRequestOverride}
          />
        )}

        {activeTab === 'HIERARCHY' && (
          <AccessHierarchyPanel
            state={state}
            actor={currentActor}
            onCreateCode={handleCreateCode}
            onTransitionStatus={handleTransitionStatus}
            onUpdateScopes={handleUpdateScopes}
          />
        )}

        {activeTab === 'APPROVALS' && (
          <ApprovalQueuePanel
            state={state}
            actor={currentActor}
            onSubmitApproval={handleSubmitApproval}
            onResolveApproval={handleResolveApproval}
          />
        )}

        {activeTab === 'LEDGER' && (
          <EarningsLedgerPanel state={state} actor={currentActor} />
        )}

        {activeTab === 'AUDIT' && (
          <TelemetryAuditPanel logs={state.auditLogs} actor={currentActor} />
        )}
      </div>
    </div>
  );
}
