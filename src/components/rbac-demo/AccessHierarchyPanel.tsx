'use client';

import { useState } from 'react';
import {
  Archive,
  Ban,
  CheckCircle2,
  KeyRound,
  Lock,
  Plus,
  Shield,
  Sliders,
  Users,
} from 'lucide-react';
import {
  AccessCodeRecord,
  PermissionScopes,
  RoleTier,
  StrategyId,
  TerminalDemoState,
  TIER_QUOTAS,
} from '@/lib/rbac-demo/types';
import {
  canActorManageTarget,
  canRoleCreateRole,
  getActiveTierCounts,
} from '@/lib/rbac-demo/rbacEngine';

interface AccessHierarchyPanelProps {
  state: TerminalDemoState;
  actor: AccessCodeRecord;
  onCreateCode: (params: {
    code: string;
    label: string;
    targetRole: RoleTier;
    expiryDays: number;
    platformSharePct: number;
    scopes: PermissionScopes;
  }) => { ok: boolean; error?: string };
  onTransitionStatus: (
    targetCode: string,
    nextStatus: AccessCodeRecord['status'],
    reason: string
  ) => { ok: boolean; error?: string };
  onUpdateScopes: (targetCode: string, scopes: PermissionScopes) => void;
}

const ALL_STRATS: { id: StrategyId; label: string }[] = [
  { id: 'STRAT_NY_FVG', label: 'NY FVG Institutional' },
  { id: 'STRAT_PHANTOM_SMC', label: 'Phantom SMC Sweep' },
  { id: 'STRAT_VWAP_MOMO', label: 'VWAP Breakout' },
  { id: 'STRAT_GAMMA_SCALP', label: 'Gamma 0DTE Scalper' },
];

export function AccessHierarchyPanel({
  state,
  actor,
  onCreateCode,
  onTransitionStatus,
  onUpdateScopes,
}: AccessHierarchyPanelProps) {
  const counts = getActiveTierCounts(state.codes);
  const canCreateAny = actor.role !== 'USER';

  const defaultTargetRole: RoleTier =
    actor.role === 'OWNER'
      ? 'SUPER_ADMIN'
      : actor.role === 'SUPER_ADMIN'
        ? 'ADMIN'
        : 'USER';

  const [targetRole, setTargetRole] = useState<RoleTier>(defaultTargetRole);
  const [newCode, setNewCode] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [expiryDays, setExpiryDays] = useState(30);
  const [platformSharePct, setPlatformSharePct] = useState(state.systemConfig.defaultPlatformSharePct);
  const [selectedStrategies, setSelectedStrategies] = useState<StrategyId[]>([
    'STRAT_NY_FVG',
    'STRAT_PHANTOM_SMC',
  ]);
  const [maxLotSize, setMaxLotSize] = useState(10);
  const [maxCapitalUsd, setMaxCapitalUsd] = useState(25000);
  const [canManualExit, setCanManualExit] = useState(true);
  const [canTriggerPanicKill, setCanTriggerPanicKill] = useState(false);
  const [canViewOwnLedger, setCanViewOwnLedger] = useState(false);

  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<string | null>(null);
  const [archiveReason, setArchiveReason] = useState('');
  const [editingScopeCode, setEditingScopeCode] = useState<string | null>(null);

  const generateRandomCode = (role: RoleTier) => {
    const prefix =
      role === 'SUPER_ADMIN' ? 'SA' : role === 'ADMIN' ? 'ADM' : 'USR';
    const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
    setNewCode(`${prefix}-DESK-${rand}`);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = onCreateCode({
      code: newCode,
      label: newLabel,
      targetRole,
      expiryDays,
      platformSharePct,
      scopes: {
        allowedStrategies: selectedStrategies,
        maxLotSize,
        maxCapitalUsd,
        canManualExit,
        canTriggerPanicKill,
        canViewOwnLedger,
        allowedMarkets: ['CRYPTO', 'INDICES', 'FOREX', 'COMMODITIES'],
      },
    });
    if (res.ok) {
      setFeedback({ ok: true, msg: `Provisioned ${targetRole} key "${newCode.toUpperCase()}" cleanly.` });
      setNewCode('');
      setNewLabel('');
    } else {
      setFeedback({ ok: false, msg: res.error || 'Delegation blocked.' });
    }
  };

  const visibleCodes = state.codes.filter((c) => {
    if (actor.role === 'OWNER' || actor.role === 'SUPER_ADMIN') return true;
    if (actor.role === 'ADMIN') {
      // Admins see Users + their own Admin entry, NOT confidential Owner/SuperAdmin keys
      return c.role === 'USER' || c.code === actor.code;
    }
    return c.code === actor.code;
  });

  const roleBadge = (role: RoleTier) => {
    if (role === 'OWNER') return 'bg-amber-500/15 text-amber-300 border-amber-500/40';
    if (role === 'SUPER_ADMIN') return 'bg-purple-500/15 text-purple-300 border-purple-500/40';
    if (role === 'ADMIN') return 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40';
    return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40';
  };

  const statusBadge = (status: AccessCodeRecord['status']) => {
    if (status === 'ACTIVE') return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40';
    if (status === 'SUSPENDED') return 'bg-amber-500/15 text-amber-300 border-amber-500/40';
    if (status === 'ARCHIVED') return 'bg-slate-700/60 text-slate-300 border-slate-600';
    return 'bg-rose-500/15 text-rose-300 border-rose-500/40';
  };

  return (
    <div className="space-y-5">
      {/* Tier Quota & Governance Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-xl bg-[#0b111c] border border-amber-500/30">
          <div className="text-[11px] font-bold text-amber-300 uppercase">Tier 1 • Owner</div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className="text-2xl font-black font-mono text-white">
              {counts.OWNER}/{TIER_QUOTAS.OWNER}
            </span>
            <span className="text-[10px] text-slate-400">Root Approver</span>
          </div>
        </div>
        <div className="p-4 rounded-xl bg-[#0b111c] border border-purple-500/30">
          <div className="text-[11px] font-bold text-purple-300 uppercase">Tier 2 • Super Admins</div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className="text-2xl font-black font-mono text-white">
              {counts.SUPER_ADMIN}/{TIER_QUOTAS.SUPER_ADMIN}
            </span>
            <span className="text-[10px] text-slate-400">Ledger + Escalations</span>
          </div>
        </div>
        <div className="p-4 rounded-xl bg-[#0b111c] border border-cyan-500/30">
          <div className="text-[11px] font-bold text-cyan-300 uppercase">Tier 3 • Admins</div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className="text-2xl font-black font-mono text-white">
              {counts.ADMIN}/{TIER_QUOTAS.ADMIN}
            </span>
            <span className="text-[10px] text-slate-400">User Ops • No Ledger</span>
          </div>
        </div>
        <div className="p-4 rounded-xl bg-[#0b111c] border border-emerald-500/30">
          <div className="text-[11px] font-bold text-emerald-300 uppercase">Tier 4 • Scoped Users</div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className="text-2xl font-black font-mono text-white">{counts.USER}</span>
            <span className="text-[10px] text-slate-400">Active Traders</span>
          </div>
        </div>
      </div>

      {/* Admin Policy Banner */}
      {actor.role === 'ADMIN' && (
        <div className="p-3.5 rounded-xl bg-cyan-950/30 border border-cyan-500/30 text-xs text-cyan-200 flex items-start gap-2.5">
          <Shield className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
          <div>
            <span className="font-bold">Admin Authority Scope Active:</span> You can provision User Access Codes and tune granular Permission Scopes.{' '}
            <span className="text-amber-300 font-semibold">
              Strict Restrictions: Client Earnings/Ledger is hidden, sensitive client financial fields are redacted, and hard deletes are blocked (Soft-Archive with mandatory reason only).
            </span>
          </div>
        </div>
      )}

      {/* Provisioning Form (Owner, Super Admin, Admin) */}
      {canCreateAny ? (
        <form
          onSubmit={handleSubmit}
          className="p-5 rounded-2xl bg-[#0b111c] border border-slate-800 space-y-4 shadow-xl"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <Plus className="w-4 h-4 text-cyan-400" />
                Delegate New Access Code
              </h3>
              <p className="text-[11px] text-slate-400">
                Acting as <span className="font-mono text-cyan-300">{actor.code}</span> ({actor.role})
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {(['SUPER_ADMIN', 'ADMIN', 'USER'] as RoleTier[]).map((r) => {
                const check = canRoleCreateRole(actor.role, r);
                return (
                  <button
                    key={r}
                    type="button"
                    disabled={!check.ok}
                    onClick={() => {
                      setTargetRole(r);
                      generateRandomCode(r);
                    }}
                    title={check.ok ? `Mint ${r} key` : check.reason}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition-all ${
                      targetRole === r
                        ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                        : check.ok
                          ? 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                          : 'bg-slate-950 text-slate-600 border-slate-900 cursor-not-allowed'
                    }`}
                  >
                    {!check.ok && <Lock className="w-3 h-3 inline mr-1" />}
                    {r}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div>
              <label className="text-[11px] font-bold text-slate-400 block mb-1">Access Code</label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value.toUpperCase())}
                  placeholder="KEY-CODE-01"
                  required
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono text-xs uppercase focus:border-cyan-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => generateRandomCode(targetRole)}
                  className="px-2.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 text-[11px] font-mono font-bold shrink-0"
                >
                  Gen
                </button>
              </div>
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-400 block mb-1">Desk / Holder Label</label>
              <input
                type="text"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="e.g. Quant Pod Alpha"
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white text-xs focus:border-cyan-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-400 block mb-1">Max Lots / Max Cap ($)</label>
              <div className="flex gap-1.5">
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={maxLotSize}
                  onChange={(e) => setMaxLotSize(Number(e.target.value))}
                  className="w-20 px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono text-xs"
                  title="Max Lot Size"
                />
                <input
                  type="number"
                  min={1000}
                  step={1000}
                  value={maxCapitalUsd}
                  onChange={(e) => setMaxCapitalUsd(Number(e.target.value))}
                  className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono text-xs"
                  title="Max Capital USD"
                />
              </div>
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-400 block mb-1">Expiry (Days) & Share %</label>
              <div className="flex gap-1.5">
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={expiryDays}
                  onChange={(e) => setExpiryDays(Number(e.target.value))}
                  className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono text-xs"
                />
                {actor.role !== 'ADMIN' ? (
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={platformSharePct}
                    onChange={(e) => setPlatformSharePct(Number(e.target.value))}
                    className="w-20 px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono text-xs"
                    title="Platform Profit Share %"
                  />
                ) : (
                  <div className="px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-slate-500 text-[10px] font-mono flex items-center shrink-0">
                    Fee Locked
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Granular Permission Scopes */}
          <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800/80 grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div>
              <span className="text-[11px] font-bold text-slate-300 block mb-2">Allowed Strategy Scopes</span>
              <div className="flex flex-wrap gap-1.5">
                {ALL_STRATS.map((st) => {
                  const active = selectedStrategies.includes(st.id);
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() =>
                        setSelectedStrategies((prev) =>
                          active ? (prev.length > 1 ? prev.filter((x) => x !== st.id) : prev) : [...prev, st.id]
                        )
                      }
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all ${
                        active
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                          : 'bg-slate-900 text-slate-500 border-slate-800'
                      }`}
                    >
                      {active ? '✓ ' : '+ '}
                      {st.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                <label className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={canManualExit}
                    onChange={(e) => setCanManualExit(e.target.checked)}
                    className="accent-cyan-500"
                  />
                  Manual Exit
                </label>
                <label className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={canTriggerPanicKill}
                    onChange={(e) => setCanTriggerPanicKill(e.target.checked)}
                    className="accent-rose-500"
                  />
                  Panic Kill Request
                </label>
                {actor.role !== 'ADMIN' && (
                  <label className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={canViewOwnLedger}
                      onChange={(e) => setCanViewOwnLedger(e.target.checked)}
                      className="accent-purple-500"
                    />
                    Own Ledger Scope
                  </label>
                )}
              </div>

              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center gap-1.5 transition-all shadow-lg shadow-emerald-500/20"
              >
                <KeyRound className="w-3.5 h-3.5" />
                Mint {targetRole} Key
              </button>
            </div>
          </div>

          {feedback && (
            <div
              className={`px-3.5 py-2 rounded-lg text-xs font-mono border ${
                feedback.ok
                  ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300'
                  : 'bg-rose-500/10 border-rose-500/40 text-rose-300'
              }`}
            >
              {feedback.msg}
            </div>
          )}
        </form>
      ) : (
        <div className="p-4 rounded-xl bg-[#0b111c] border border-slate-800 text-xs text-slate-400 flex items-center gap-2">
          <Lock className="w-4 h-4 text-slate-500" />
          Standard Users operate strictly within their assigned Access Code scopes and cannot mint or revoke keys.
        </div>
      )}

      {/* Archive Reason Prompt Modal */}
      {archiveTarget && (
        <div className="p-4 rounded-xl bg-amber-950/30 border border-amber-500/40 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
              <Archive className="w-4 h-4" />
              Soft-Archive Compliance Required for {archiveTarget}
            </span>
            <button
              type="button"
              onClick={() => {
                setArchiveTarget(null);
                setArchiveReason('');
              }}
              className="text-[11px] text-slate-400 hover:text-white"
            >
              Cancel
            </button>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={archiveReason}
              onChange={(e) => setArchiveReason(e.target.value)}
              placeholder="Mandatory reason (e.g. Client contract ended Q4)"
              className="flex-1 px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white focus:border-amber-400 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => {
                const res = onTransitionStatus(archiveTarget, 'ARCHIVED', archiveReason);
                setFeedback({ ok: res.ok, msg: res.ok ? `${archiveTarget} soft-archived.` : res.error || 'Failed' });
                if (res.ok) {
                  setArchiveTarget(null);
                  setArchiveReason('');
                }
              }}
              className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 font-black text-xs"
            >
              Confirm Soft-Archive
            </button>
          </div>
        </div>
      )}

      {/* Registry Table */}
      <div className="rounded-2xl bg-[#0b111c] border border-slate-800 overflow-hidden shadow-xl">
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-black text-white flex items-center gap-2">
            <Users className="w-4 h-4 text-cyan-400" />
            Access Code Registry & Permission Scopes ({visibleCodes.length})
          </h3>
          <span className="text-[10px] font-mono text-slate-500">
            Zero-Hard-Delete Audit Protection Enabled
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950 text-[10px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
              <tr>
                <th className="py-3 px-4">Access Code</th>
                <th className="py-3 px-4">Tier</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Permission Scopes</th>
                <th className="py-3 px-4">Issuer</th>
                <th className="py-3 px-4 text-right">Governance Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {visibleCodes.map((rec) => {
                const manageable = canActorManageTarget(actor, rec);
                return (
                  <tr key={rec.code} className="hover:bg-slate-900/40 transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-mono font-bold text-white">{rec.code}</div>
                      <div className="text-[10px] text-slate-400">{rec.label}</div>
                    </td>
                    <td className="py-3 px-4">
                      <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${roleBadge(rec.role)}`}>
                        {rec.role}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <span className={`px-2 py-0.5 rounded border text-[10px] font-mono font-bold ${statusBadge(rec.status)}`}>
                        {rec.status}
                      </span>
                      {rec.statusReason && (
                        <div className="text-[9px] text-slate-500 mt-1 max-w-[180px] truncate" title={rec.statusReason}>
                          {rec.statusReason}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-[10px] text-slate-300">
                      <div>
                        Max {rec.scopes.maxLotSize} Lots • ${rec.scopes.maxCapitalUsd.toLocaleString()}
                      </div>
                      <div className="text-slate-400 mt-0.5">
                        Strats: {rec.scopes.allowedStrategies.length} • Exit: {rec.scopes.canManualExit ? 'YES' : 'NO'} • Kill: {rec.scopes.canTriggerPanicKill ? 'YES' : 'NO'}
                      </div>
                      {editingScopeCode === rec.code && (
                        <div className="mt-2 p-2 rounded-lg bg-slate-950 border border-slate-700 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateScopes(rec.code, {
                                ...rec.scopes,
                                canManualExit: !rec.scopes.canManualExit,
                              })
                            }
                            className="px-2 py-0.5 rounded bg-slate-800 text-cyan-300"
                          >
                            Toggle ManualExit
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateScopes(rec.code, {
                                ...rec.scopes,
                                canTriggerPanicKill: !rec.scopes.canTriggerPanicKill,
                              })
                            }
                            className="px-2 py-0.5 rounded bg-slate-800 text-rose-300"
                          >
                            Toggle PanicKill
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingScopeCode(null)}
                            className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300"
                          >
                            Done
                          </button>
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-[10px] text-slate-400">
                      {rec.createdByCode}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {!manageable ? (
                        <span className="text-[10px] text-slate-600 font-mono">
                          {rec.code === actor.code ? 'ACTIVE SELF' : 'PROTECTED'}
                        </span>
                      ) : (
                        <div className="inline-flex items-center gap-1.5 flex-wrap justify-end">
                          <button
                            type="button"
                            onClick={() =>
                              setEditingScopeCode(editingScopeCode === rec.code ? null : rec.code)
                            }
                            className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-semibold flex items-center gap-1"
                          >
                            <Sliders className="w-3 h-3" />
                            Scope
                          </button>

                          {rec.status === 'ACTIVE' && (
                            <button
                              type="button"
                              onClick={() =>
                                onTransitionStatus(
                                  rec.code,
                                  'SUSPENDED',
                                  `Suspended by ${actor.code} (${actor.role})`
                                )
                              }
                              className="px-2 py-1 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-[10px] font-bold"
                            >
                              Suspend
                            </button>
                          )}

                          {rec.status === 'SUSPENDED' && (
                            <button
                              type="button"
                              onClick={() =>
                                onTransitionStatus(
                                  rec.code,
                                  'ACTIVE',
                                  `Reactivated by ${actor.code}`
                                )
                              }
                              className="px-2 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold flex items-center gap-1"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              Activate
                            </button>
                          )}

                          {actor.role === 'ADMIN' ? (
                            rec.status !== 'ARCHIVED' && (
                              <button
                                type="button"
                                onClick={() => setArchiveTarget(rec.code)}
                                className="px-2 py-1 rounded bg-slate-800 hover:bg-amber-500/20 border border-slate-700 hover:border-amber-500/40 text-amber-300 text-[10px] font-bold flex items-center gap-1"
                                title="Admins must use Soft-Archive with reason (hard deletes prohibited)"
                              >
                                <Archive className="w-3 h-3" />
                                Soft-Archive
                              </button>
                            )
                          ) : (
                            rec.status !== 'REVOKED' && (
                              <button
                                type="button"
                                onClick={() =>
                                  onTransitionStatus(
                                    rec.code,
                                    'REVOKED',
                                    `Revoked permanently by ${actor.code} (${actor.role})`
                                  )
                                }
                                className="px-2 py-1 rounded bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300 text-[10px] font-bold flex items-center gap-1"
                              >
                                <Ban className="w-3 h-3" />
                                Revoke
                              </button>
                            )
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
