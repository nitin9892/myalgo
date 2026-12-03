'use client';

import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Cpu,
  MessageSquareWarning,
  Play,
  ShieldAlert,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { CouncilDecision } from '@/lib/india/types';

export type IndiaBrokerOption = 'OPENALGO' | 'UPSTOX' | 'ZERODHA' | 'ANGELONE' | 'DHAN';
export type ExecutionModeOption = 'PAPER' | 'MANUAL_APPROVAL' | 'SEMI_AUTO' | 'AUTO_EXECUTION';
export type WorkspaceModeOption = 'PERSONAL_PROP' | 'SAAS_TENANT';

interface AgentCouncilPanelProps {
  decision: CouncilDecision;
  planTier: string;
  workspaceMode: WorkspaceModeOption;
  executing: boolean;
  execFeedback: { ok: boolean; msg: string } | null;
  brokerChoice: IndiaBrokerOption;
  executionMode: ExecutionModeOption;
  onBrokerChoiceChange: (b: IndiaBrokerOption) => void;
  onExecutionModeChange: (m: ExecutionModeOption) => void;
  onExecutePaperDecision: () => void;
}

export function AgentCouncilPanel({
  decision,
  planTier,
  workspaceMode,
  executing,
  execFeedback,
  brokerChoice,
  executionMode,
  onBrokerChoiceChange,
  onExecutionModeChange,
  onExecutePaperDecision,
}: AgentCouncilPanelProps) {
  const isBlocked =
    decision.vetoedByRiskGuardian || decision.action === 'NO_TRADE' || decision.action === 'WAIT';

  const actionStyle = isBlocked
    ? 'bg-slate-800 text-slate-300 border-slate-700'
    : decision.action === 'BUY' || decision.action === 'BULL_PUT_SPREAD'
      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
      : decision.action === 'SELL' || decision.action === 'BEAR_CALL_SPREAD' || decision.action === 'EXIT_POSITION'
        ? 'bg-rose-500/20 text-rose-300 border-rose-500/50'
        : 'bg-cyan-500/20 text-cyan-300 border-cyan-500/50';

  const stanceBadge = (stance: string) => {
    if (stance === 'bullish') return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40';
    if (stance === 'bearish') return 'bg-rose-500/15 text-rose-300 border-rose-500/40';
    return 'bg-slate-800 text-slate-300 border-slate-700';
  };

  return (
    <div className="space-y-5">
      {/* CIO Final Synthesis Banner */}
      <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5 sm:p-6 shadow-xl space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/40 text-cyan-300 text-[10px] font-mono font-bold">
                CIO SYNTHESIS • {decision.auditId}
              </span>
              <span className="px-2.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-mono font-bold">
                REGIME: {decision.regime}
              </span>
              <span className="px-2.5 py-0.5 rounded bg-purple-500/15 border border-purple-500/30 text-purple-300 text-[10px] font-mono">
                {decision.llmProvider}
              </span>
              <span className="px-2.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-mono font-bold">
                PLAN: {planTier}
              </span>
            </div>
            <h2 className="text-lg sm:text-xl font-black text-white flex items-center gap-2 flex-wrap">
              <Bot className="w-5 h-5 text-cyan-400" />
              {decision.symbol} — CIO Decision:{' '}
              <span className={`px-3 py-0.5 rounded-lg border text-sm font-mono ${actionStyle}`}>
                {decision.action}
              </span>
            </h2>
            <p className="text-xs text-slate-300 leading-relaxed max-w-4xl">{decision.executiveSummary}</p>
          </div>

          <div
            className={`px-4 py-3 rounded-xl border text-xs shrink-0 ${
              decision.vetoedByRiskGuardian
                ? 'bg-rose-950/60 border-rose-500/50 text-rose-200'
                : 'bg-emerald-950/50 border-emerald-500/40 text-emerald-200'
            }`}
          >
            <div className="font-black flex items-center gap-1.5">
              {decision.vetoedByRiskGuardian ? (
                <ShieldAlert className="w-4 h-4 text-rose-400" />
              ) : (
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
              )}
              RISK GUARDIAN: {decision.vetoedByRiskGuardian ? 'VETOED' : 'PASSED'}
            </div>
            <div className="text-[10px] font-mono mt-1">
              Weighted Score: {decision.weightedConsensusScore} • {decision.bullCount}B / {decision.bearCount}S / {decision.neutralCount}N • Conf {(decision.confidence * 100).toFixed(0)}%
            </div>
          </div>
        </div>

        {/* Trade Blueprint & Broker Execution Mode Controls */}
        <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 items-center text-xs font-mono">
          <div>
            <span className="text-[10px] text-slate-400 block">Strategy & Holding</span>
            <span className="text-white font-bold block">{decision.recommendedStrategyName}</span>
            <span className="text-[10px] text-cyan-400">{decision.expectedHoldingPeriod}</span>
          </div>
          <div>
            <span className="text-[10px] text-slate-400 block">Entry Ref & Stop Loss</span>
            <span className="text-cyan-300 font-bold">₹{decision.entryPrice.toLocaleString('en-IN')}</span>
            <span className="text-rose-400 block">SL ₹{decision.stopLoss}</span>
          </div>
          <div>
            <span className="text-[10px] text-slate-400 block">Target 1 & Target 2</span>
            <span className="text-emerald-400 font-bold block">T1: ₹{decision.targetPrice1}</span>
            <span className="text-emerald-300">T2: ₹{decision.targetPrice2} ({decision.riskRewardRatio})</span>
          </div>
          <div>
            <span className="text-[10px] text-slate-400 block">Risk-Sized Qty</span>
            <span className="text-white font-bold block">{decision.suggestedQty} Units</span>
            <span className="text-[10px] text-slate-400">Risk ₹{decision.riskAmountInr.toLocaleString('en-IN')}</span>
          </div>
          <div className="col-span-2 flex flex-wrap items-center justify-end gap-2">
            <select
              value={brokerChoice}
              onChange={(e) => onBrokerChoiceChange(e.target.value as IndiaBrokerOption)}
              className="px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
            >
              <option value="OPENALGO">OpenAlgo Bridge</option>
              <option value="UPSTOX">Upstox v2/v3</option>
              <option value="ZERODHA">Zerodha Kite v3</option>
              <option value="ANGELONE">Angel One SmartAPI</option>
              <option value="DHAN">DhanHQ v2</option>
            </select>
            <select
              value={executionMode}
              onChange={(e) => onExecutionModeChange(e.target.value as ExecutionModeOption)}
              className="px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-cyan-300"
            >
              <option value="PAPER">Paper Sandbox (Default)</option>
              <option value="MANUAL_APPROVAL">Manual Approval Mode</option>
              <option value="SEMI_AUTO">Semi-Auto (PREMIUM+)</option>
              <option value="AUTO_EXECUTION">Fully Automated Mode (PREMIUM+)</option>
            </select>
            <button
              type="button"
              disabled={executing || isBlocked}
              onClick={onExecutePaperDecision}
              className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center gap-1.5 disabled:opacity-40 transition-all"
            >
              <Play className="w-3.5 h-3.5 fill-slate-950" />
              {executing ? 'Routing...' : `Execute (${executionMode})`}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[11px] font-mono">
          <div className="px-3.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-slate-300">
            <strong className="text-cyan-300">Entry Trigger:</strong> {decision.entryCondition}
          </div>
          <div className="px-3.5 py-2 rounded-lg bg-purple-500/10 border border-purple-500/30 text-purple-200">
            <strong>F&O Desk Guidance:</strong> {decision.optionsPlay}
          </div>
          <div className="px-3.5 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-200">
            <strong>{workspaceMode} • ₹1–5L Allocation:</strong> {decision.capitalAllocationNote}
          </div>
        </div>

        {execFeedback && (
          <div
            className={`px-4 py-2.5 rounded-xl border text-xs font-mono flex items-center gap-2 ${
              execFeedback.ok
                ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/40 text-rose-300'
            }`}
          >
            {execFeedback.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
            <span>{execFeedback.msg}</span>
          </div>
        )}
      </div>

      {/* Inter-Agent Communication & Challenge Bus (Section 4 Requirement) */}
      {decision.agentMessages.length > 0 && (
        <div className="p-4 rounded-2xl bg-slate-900 border border-amber-500/30 space-y-2.5">
          <h3 className="text-xs font-black text-amber-300 uppercase flex items-center gap-2">
            <MessageSquareWarning className="w-4 h-4" />
            Inter-Agent Communication, Challenge & Data Integrity Bus
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {decision.agentMessages.map((msg) => (
              <div
                key={msg.id}
                className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs space-y-1"
              >
                <div className="flex items-center justify-between font-mono text-[10px]">
                  <span className="text-cyan-300 font-bold">
                    {msg.fromAgent} → {msg.toAgent}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded font-bold ${
                      msg.type === 'VETO_LOCK'
                        ? 'bg-rose-500/20 text-rose-300'
                        : msg.type === 'CHALLENGE' || msg.type === 'DATA_FLAG'
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-emerald-500/20 text-emerald-300'
                    }`}
                  >
                    {msg.type}
                  </span>
                </div>
                <p className="text-slate-300 text-[11px]">{msg.message}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Decision Audit: Reasons for Entering vs Rejecting Alternatives */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="p-4 rounded-xl bg-slate-900 border border-emerald-500/30 space-y-2">
          <h4 className="text-xs font-black text-emerald-300 uppercase flex items-center gap-1.5">
            <TrendingUp className="w-4 h-4" />
            Why CIO Selected Action ({decision.action})
          </h4>
          <ul className="space-y-1 text-xs text-slate-300 list-disc pl-4">
            {decision.reasonsForEntering.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        </div>

        <div className="p-4 rounded-xl bg-slate-900 border border-rose-500/30 space-y-2">
          <h4 className="text-xs font-black text-rose-300 uppercase flex items-center gap-1.5">
            <TrendingDown className="w-4 h-4" />
            Why Alternatives Were Rejected / Counter-Arguments
          </h4>
          {decision.reasonsForRejectingAlternatives.length === 0 ? (
            <p className="text-xs text-slate-400">All counter-risks cleared threshold constraints.</p>
          ) : (
            <ul className="space-y-1 text-xs text-slate-300 list-disc pl-4">
              {decision.reasonsForRejectingAlternatives.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* The 10 Collaborative Agents Grid */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-black text-white flex items-center gap-2">
            <Cpu className="w-4 h-4 text-cyan-400" />
            10-Agent Collaborative AI Quant Team (Reliability-Weighted Evidence)
          </h3>
          <span className="text-[10px] font-mono text-slate-400">
            Not simple majority vote — weighted by data quality, historical PF & regime fit
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3">
          {decision.agents.map((ag) => (
            <div
              key={ag.agentNumber}
              className={`p-4 rounded-xl bg-slate-900 border flex flex-col justify-between gap-3 ${
                ag.vetoTriggered
                  ? 'border-rose-500/60 bg-rose-950/20'
                  : ag.agentNumber === 10
                    ? 'border-cyan-500/50 bg-cyan-950/15'
                    : 'border-slate-800'
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-700 text-[10px] font-mono font-bold text-slate-300">
                    #{ag.agentNumber} • {ag.reliabilityWeight}x
                  </span>
                  <span className={`px-2 py-0.5 rounded border text-[9px] font-mono font-black uppercase ${stanceBadge(ag.stance)}`}>
                    {ag.vetoTriggered ? 'VETO' : ag.stance}
                  </span>
                </div>

                <div>
                  <h4 className="text-xs font-black text-white leading-snug">{ag.agentName}</h4>
                  <p className="text-[10px] text-slate-400">{ag.roleTitle}</p>
                </div>

                <ul className="space-y-1 text-[11px] text-slate-300 leading-snug">
                  {ag.evidence.map((ev, i) => (
                    <li key={i} className="flex items-start gap-1">
                      <span className="text-cyan-400">•</span>
                      <span>{ev}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="pt-2 border-t border-slate-800/80 space-y-1.5">
                {ag.risks[0] && (
                  <p className="text-[10px] text-amber-300/90 leading-tight">
                    Risk: {ag.risks[0]}
                  </p>
                )}
                <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                  <span>{ag.dataQuality} • {(ag.confidence * 100).toFixed(0)}%</span>
                  <span>
                    Wt {ag.weightedScore >= 0 ? `+${ag.weightedScore}` : ag.weightedScore}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
