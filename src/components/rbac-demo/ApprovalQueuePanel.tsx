'use client';

import { useState } from 'react';
import {
  AlertOctagon,
  CheckCircle2,
  Clock,
  Lock,
  Send,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { AccessCodeRecord, ApprovalRequest, TerminalDemoState } from '@/lib/rbac-demo/types';

interface ApprovalQueuePanelProps {
  state: TerminalDemoState;
  actor: AccessCodeRecord;
  onSubmitApproval: (req: {
    actionType: ApprovalRequest['actionType'];
    title: string;
    description: string;
    requiredApproverRole: 'OWNER' | 'SUPER_ADMIN';
    riskLevel: 'HIGH' | 'CRITICAL';
    payload: Record<string, string | number | boolean>;
  }) => void;
  onResolveApproval: (
    approvalId: string,
    decision: 'APPROVED' | 'REJECTED',
    reviewNote: string
  ) => { ok: boolean; error?: string };
}

export function ApprovalQueuePanel({
  state,
  actor,
  onSubmitApproval,
  onResolveApproval,
}: ApprovalQueuePanelProps) {
  const [noteById, setNoteById] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  // Interactive escalation composer fields
  const [proposalType, setProposalType] = useState<
    'HIGH_CAPITAL_OVERRIDE' | 'SENSITIVE_CONFIG_CHANGE' | 'GLOBAL_PANIC_KILL'
  >('SENSITIVE_CONFIG_CHANGE');
  const [proposalFeePct, setProposalFeePct] = useState(15);
  const [proposalCapUsd, setProposalCapUsd] = useState(100000);
  const [proposalTargetCode, setProposalTargetCode] = useState('USER-TRADER-01');

  const handlePropose = (e: React.FormEvent) => {
    e.preventDefault();
    if (proposalType === 'GLOBAL_PANIC_KILL') {
      onSubmitApproval({
        actionType: 'GLOBAL_PANIC_KILL',
        title: 'Emergency Global Panic Kill Switch Activation',
        description: `Maker-Checker emergency halt proposed by ${actor.code} (${actor.role}). Stops all live automated strategies immediately upon Owner approval.`,
        requiredApproverRole: 'OWNER',
        riskLevel: 'CRITICAL',
        payload: { haltAllStrategies: true, reason: 'Risk Desk Escalation' },
      });
    } else if (proposalType === 'SENSITIVE_CONFIG_CHANGE') {
      onSubmitApproval({
        actionType: 'SENSITIVE_CONFIG_CHANGE',
        title: `Sensitive Platform Fee Change (${state.systemConfig.defaultPlatformSharePct}% → ${proposalFeePct}%)`,
        description: 'Sensitive revenue-share parameter modification requiring Owner root sign-off.',
        requiredApproverRole: 'OWNER',
        riskLevel: 'HIGH',
        payload: {
          previousFeePct: state.systemConfig.defaultPlatformSharePct,
          newFeePct: proposalFeePct,
        },
      });
    } else {
      onSubmitApproval({
        actionType: 'HIGH_CAPITAL_OVERRIDE',
        title: `High Capital Ceiling Override: ${proposalTargetCode} ($${proposalCapUsd.toLocaleString()})`,
        description: 'Requesting institutional margin/capital cap boost above standard Admin limit.',
        requiredApproverRole: 'OWNER',
        riskLevel: 'HIGH',
        payload: {
          targetCode: proposalTargetCode,
          requestedCapUsd: proposalCapUsd,
          requestedMaxLots: 40,
        },
      });
    }
    setFeedback({ ok: true, msg: 'Maker-Checker Approval Request queued and logged to Audit Stream.' });
  };

  const pendingCount = state.approvals.filter((a) => a.status === 'PENDING').length;

  return (
    <div className="space-y-5">
      {/* Header & Escalation Composer */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 p-5 rounded-2xl bg-[#0b111c] border border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-amber-400" />
                Maker-Checker High-Risk Approval Queue
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Critical actions (Global Panic Kill, Capital Limit Overrides, Sensitive Fee Config) require explicit <strong className="text-amber-300">OWNER</strong> sign-off.
              </p>
            </div>
            <span className="px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-300 font-mono font-bold text-xs">
              {pendingCount} PENDING
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 text-[11px]">
            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
              <div className="text-amber-300 font-bold">Owner (Final Approver)</div>
              <p className="text-slate-400 mt-1">
                Approves/Rejects Global Panic Kill, High Capital Overrides, and Sensitive Config changes.
              </p>
            </div>
            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
              <div className="text-purple-300 font-bold">Super Admin (Reviewer)</div>
              <p className="text-slate-400 mt-1">
                Inspects operational escalations and proposes sensitive changes; Owner holds root key lock.
              </p>
            </div>
            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
              <div className="text-cyan-300 font-bold">Admin / User (Maker)</div>
              <p className="text-slate-400 mt-1">
                Initiates high-risk requests without direct unilateral execution capability.
              </p>
            </div>
          </div>
        </div>

        {/* Compose High-Risk Approval Proposal */}
        <form
          onSubmit={handlePropose}
          className="p-5 rounded-2xl bg-[#0b111c] border border-slate-800 space-y-3"
        >
          <h4 className="text-xs font-black text-white uppercase tracking-wider flex items-center gap-1.5">
            <Send className="w-3.5 h-3.5 text-cyan-400" />
            Trigger High-Risk Request
          </h4>

          <select
            value={proposalType}
            onChange={(e) => setProposalType(e.target.value as any)}
            className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white"
          >
            <option value="SENSITIVE_CONFIG_CHANGE">Sensitive Fee Config Change</option>
            <option value="HIGH_CAPITAL_OVERRIDE">High Capital Limit Override</option>
            <option value="GLOBAL_PANIC_KILL">Global Panic / Kill Switch</option>
          </select>

          {proposalType === 'SENSITIVE_CONFIG_CHANGE' && (
            <div>
              <label className="text-[10px] text-slate-400 block mb-1">
                Proposed Platform Share Fee (%)
              </label>
              <input
                type="number"
                min={0}
                max={50}
                value={proposalFeePct}
                onChange={(e) => setProposalFeePct(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono text-xs"
              />
            </div>
          )}

          {proposalType === 'HIGH_CAPITAL_OVERRIDE' && (
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={proposalTargetCode}
                onChange={(e) => setProposalTargetCode(e.target.value.toUpperCase())}
                className="px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono text-xs"
                placeholder="USER-TRADER-01"
              />
              <input
                type="number"
                min={10000}
                step={5000}
                value={proposalCapUsd}
                onChange={(e) => setProposalCapUsd(Number(e.target.value))}
                className="px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono text-xs"
              />
            </div>
          )}

          <button
            type="submit"
            className="w-full py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs transition-all"
          >
            Submit to Approval Queue
          </button>
        </form>
      </div>

      {feedback && (
        <div
          className={`px-4 py-2.5 rounded-xl border text-xs font-mono ${
            feedback.ok
              ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/40 text-rose-300'
          }`}
        >
          {feedback.msg}
        </div>
      )}

      {/* Approval Requests List */}
      <div className="space-y-3">
        {state.approvals.map((req) => {
          const canResolve =
            req.status === 'PENDING' &&
            (req.requiredApproverRole === 'OWNER'
              ? actor.role === 'OWNER'
              : actor.role === 'OWNER' || actor.role === 'SUPER_ADMIN');

          return (
            <div
              key={req.id}
              className={`p-5 rounded-2xl bg-[#0b111c] border space-y-3 ${
                req.status === 'PENDING'
                  ? 'border-amber-500/40 shadow-lg shadow-amber-950/20'
                  : req.status === 'APPROVED'
                    ? 'border-emerald-500/30'
                    : 'border-rose-500/30'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-bold text-xs text-slate-400">{req.id}</span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-black border ${
                        req.riskLevel === 'CRITICAL'
                          ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                          : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                      }`}
                    >
                      {req.riskLevel} RISK
                    </span>
                    <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px] font-mono text-cyan-300">
                      {req.actionType}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-black flex items-center gap-1 ${
                        req.status === 'PENDING'
                          ? 'bg-amber-500 text-slate-950'
                          : req.status === 'APPROVED'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {req.status === 'PENDING' && <Clock className="w-3 h-3" />}
                      {req.status === 'APPROVED' && <CheckCircle2 className="w-3 h-3" />}
                      {req.status === 'REJECTED' && <XCircle className="w-3 h-3" />}
                      {req.status}
                    </span>
                  </div>
                  <h4 className="text-sm font-bold text-white">{req.title}</h4>
                  <p className="text-xs text-slate-400">{req.description}</p>
                </div>

                <div className="text-right font-mono text-[10px] text-slate-400 shrink-0">
                  <div>
                    Requested by: <strong className="text-white">{req.requestedByCode}</strong> ({req.requestedByRole})
                  </div>
                  <div>{new Date(req.requestedAt).toLocaleString()}</div>
                  <div className="text-amber-300 mt-0.5">
                    Approver Required: <strong>{req.requiredApproverRole}</strong>
                  </div>
                </div>
              </div>

              {/* Payload & Action Bar */}
              <div className="pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
                <div className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 font-mono text-[10px] text-slate-300">
                  {Object.entries(req.payload)
                    .map(([k, v]) => `${k}: ${String(v)}`)
                    .join('  •  ')}
                </div>

                {req.status === 'PENDING' ? (
                  canResolve ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={noteById[req.id] || ''}
                        onChange={(e) => setNoteById({ ...noteById, [req.id]: e.target.value })}
                        placeholder="Approver audit note..."
                        className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white focus:border-cyan-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const res = onResolveApproval(req.id, 'APPROVED', noteById[req.id] || '');
                          setFeedback({
                            ok: res.ok,
                            msg: res.ok ? `Approved ${req.id}. Policy changes applied immediately.` : res.error || 'Failed',
                          });
                        }}
                        className="px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center gap-1"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const res = onResolveApproval(req.id, 'REJECTED', noteById[req.id] || '');
                          setFeedback({
                            ok: res.ok,
                            msg: res.ok ? `Rejected ${req.id}. Logged to audit trail.` : res.error || 'Failed',
                          });
                        }}
                        className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-black text-xs flex items-center gap-1"
                      >
                        <AlertOctagon className="w-3.5 h-3.5" />
                        Reject
                      </button>
                    </div>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-400 text-[11px] font-mono">
                      <Lock className="w-3.5 h-3.5 text-amber-400" />
                      Switch to {req.requiredApproverRole} key to Approve / Reject
                    </span>
                  )
                ) : (
                  <div className="text-[11px] font-mono text-slate-400">
                    Reviewed by <strong className="text-white">{req.reviewedByCode}</strong> ({req.reviewedByRole}) • {req.reviewNote}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
