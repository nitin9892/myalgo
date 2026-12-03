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
    ? 'bg-[#0e131e] text-zinc-300 border-[#263147]'
    : decision.action === 'BUY' || decision.action === 'BULL_PUT_SPREAD'
      ? 'bg-[#00e676]/20 text-[#00e676] border-[#00e676]/60'
      : decision.action === 'SELL' || decision.action === 'BEAR_CALL_SPREAD' || decision.action === 'EXIT_POSITION'
        ? 'bg-[#ff3b5c]/20 text-[#ff3b5c] border-[#ff3b5c]/60'
        : 'bg-[#2962ff]/20 text-[#60a5fa] border-[#2962ff]/60';

  const stanceBadge = (stance: string) => {
    if (stance === 'bullish') return 'bg-[#00e676]/15 text-[#00e676] border-[#00e676]/40';
    if (stance === 'bearish') return 'bg-[#ff3b5c]/15 text-[#ff3b5c] border-[#ff3b5c]/40';
    return 'bg-[#0c1018] text-zinc-400 border-[#1b2232]';
  };

  return (
    <div className="space-y-5">
      {/* CIO Final Synthesis Banner */}
      <div className="rounded-xl bg-[#07090f] border border-[#1b2232] p-5 sm:p-6 shadow-2xl space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-0.5 rounded bg-[#2962ff]/15 border border-[#2962ff]/50 text-[#60a5fa] text-[10px] font-mono font-bold">
                CIO SYNTHESIS • {decision.auditId}
              </span>
              <span className="px-2.5 py-0.5 rounded bg-[#0c1018] border border-[#263147] text-zinc-300 text-[10px] font-mono font-bold">
                REGIME: {decision.regime}
              </span>
              <span className="px-2.5 py-0.5 rounded bg-violet-500/15 border border-violet-500/40 text-violet-300 text-[10px] font-mono">
                {decision.llmProvider}
              </span>
              <span className="px-2.5 py-0.5 rounded bg-[#ffb020]/15 border border-[#ffb020]/40 text-[#ffb020] text-[10px] font-mono font-bold">
                PLAN: {planTier}
              </span>
            </div>
            <h2 className="text-lg sm:text-xl font-black text-white flex items-center gap-2 flex-wrap">
              <Bot className="w-5 h-5 text-[#60a5fa]" />
              {decision.symbol} — CIO Decision:{' '}
              <span className={`px-3 py-0.5 rounded-lg border text-sm font-mono font-black ${actionStyle}`}>
                {decision.action}
              </span>
            </h2>
            <p className="text-xs text-zinc-300 leading-relaxed max-w-4xl">{decision.executiveSummary}</p>
          </div>

          <div
            className={`px-4 py-3 rounded-xl border text-xs shrink-0 ${
              decision.vetoedByRiskGuardian
                ? 'bg-[#ff3b5c]/10 border-[#ff3b5c]/60 text-rose-200 shadow-[0_0_20px_-6px_rgba(255,59,92,0.5)]'
                : 'bg-[#00e676]/10 border-[#00e676]/50 text-emerald-200 shadow-[0_0_20px_-6px_rgba(0,230,118,0.45)]'
            }`}
          >
            <div className="font-black flex items-center gap-1.5">
              {decision.vetoedByRiskGuardian ? (
                <ShieldAlert className="w-4 h-4 text-[#ff3b5c]" />
              ) : (
                <ShieldCheck className="w-4 h-4 text-[#00e676]" />
              )}
              RISK GUARDIAN: {decision.vetoedByRiskGuardian ? 'VETOED' : 'PASSED'}
            </div>
            <div className="text-[10px] font-mono mt-1">
              Weighted Score: {decision.weightedConsensusScore} • {decision.bullCount}B / {decision.bearCount}S / {decision.neutralCount}N • Conf {(decision.confidence * 100).toFixed(0)}%
            </div>
          </div>
        </div>

        {/* Trade Execution Ticket Strip */}
        <div className="p-4 rounded-xl bg-[#030508] border border-[#1b2232] grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 items-center text-xs font-mono">
          <div>
            <span className="text-[10px] text-zinc-500 block">STRATEGY &amp; HOLDING</span>
            <span className="text-white font-black block">{decision.recommendedStrategyName}</span>
            <span className="text-[10px] text-[#60a5fa]">{decision.expectedHoldingPeriod}</span>
          </div>
          <div>
            <span className="text-[10px] text-zinc-500 block">ENTRY REF &amp; STOP LOSS</span>
            <span className="text-[#ffb020] font-black">₹{decision.entryPrice.toLocaleString('en-IN')}</span>
            <span className="text-[#ff3b5c] font-bold block">SL ₹{decision.stopLoss}</span>
          </div>
          <div>
            <span className="text-[10px] text-zinc-500 block">TARGET 1 &amp; TARGET 2</span>
            <span className="text-[#00e676] font-black block">T1: ₹{decision.targetPrice1}</span>
            <span className="text-emerald-300">T2: ₹{decision.targetPrice2} ({decision.riskRewardRatio})</span>
          </div>
          <div>
            <span className="text-[10px] text-zinc-500 block">RISK-SIZED QTY</span>
            <span className="text-white font-black block">{decision.suggestedQty} Units</span>
            <span className="text-[10px] text-zinc-400">Risk ₹{decision.riskAmountInr.toLocaleString('en-IN')}</span>
          </div>
          <div className="col-span-2 flex flex-wrap items-center justify-end gap-2">
            <select
              value={brokerChoice}
              onChange={(e) => onBrokerChoiceChange(e.target.value as IndiaBrokerOption)}
              className="px-2.5 py-2 rounded-lg bg-[#090c14] border border-[#222c42] text-xs text-white focus:border-[#2962ff] focus:outline-none"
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
              className="px-2.5 py-2 rounded-lg bg-[#090c14] border border-[#222c42] text-xs text-[#ffb020] focus:border-[#2962ff] focus:outline-none"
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
              className={`px-4 py-2 rounded-lg font-mono font-black text-xs flex items-center gap-1.5 disabled:opacity-35 transition-all ${
                decision.action === 'SELL' || decision.action === 'BEAR_CALL_SPREAD' || decision.action === 'EXIT_POSITION'
                  ? 'bg-[#ff3b5c] hover:bg-rose-500 text-white shadow-[0_0_20px_rgba(255,59,92,0.4)]'
                  : 'bg-[#00e676] hover:bg-emerald-400 text-black shadow-[0_0_20px_rgba(0,230,118,0.4)]'
              }`}
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              {executing ? 'ROUTING...' : `EXECUTE (${executionMode})`}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[11px] font-mono">
          <div className="px-3.5 py-2.5 rounded-lg bg-[#030508] border border-[#1b2232] text-zinc-300">
            <strong className="text-[#60a5fa]">ENTRY TRIGGER:</strong> {decision.entryCondition}
          </div>
          <div className="px-3.5 py-2.5 rounded-lg bg-violet-500/10 border border-violet-500/35 text-violet-200">
            <strong className="text-violet-300">F&amp;O DESK GUIDANCE:</strong> {decision.optionsPlay}
          </div>
          <div className="px-3.5 py-2.5 rounded-lg bg-[#ffb020]/10 border border-[#ffb020]/35 text-amber-100">
            <strong className="text-[#ffb020]">{workspaceMode} • ₹1–5L ALLOCATION:</strong> {decision.capitalAllocationNote}
          </div>
        </div>

        {execFeedback && (
          <div
            className={`px-4 py-2.5 rounded-lg border text-xs font-mono flex items-center gap-2 ${
              execFeedback.ok
                ? 'bg-[#00e676]/10 border-[#00e676]/50 text-[#00e676]'
                : 'bg-[#ff3b5c]/10 border-[#ff3b5c]/50 text-[#ff3b5c]'
            }`}
          >
            {execFeedback.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
            <span>{execFeedback.msg}</span>
          </div>
        )}
      </div>

      {/* Inter-Agent Communication & Challenge Bus */}
      {decision.agentMessages.length > 0 && (
        <div className="p-4 rounded-xl bg-[#07090f] border border-[#ffb020]/40 space-y-2.5">
          <h3 className="text-xs font-mono font-black text-[#ffb020] uppercase flex items-center gap-2">
            <MessageSquareWarning className="w-4 h-4" />
            Inter-Agent Communication, Challenge &amp; Data Integrity Bus
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {decision.agentMessages.map((msg) => (
              <div
                key={msg.id}
                className="p-3 rounded-lg bg-[#030508] border border-[#1b2232] text-xs space-y-1"
              >
                <div className="flex items-center justify-between font-mono text-[10px]">
                  <span className="text-[#60a5fa] font-bold">
                    {msg.fromAgent} → {msg.toAgent}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded font-bold ${
                      msg.type === 'VETO_LOCK'
                        ? 'bg-[#ff3b5c]/20 text-[#ff3b5c]'
                        : msg.type === 'CHALLENGE' || msg.type === 'DATA_FLAG'
                          ? 'bg-[#ffb020]/20 text-[#ffb020]'
                          : 'bg-[#00e676]/20 text-[#00e676]'
                    }`}
                  >
                    {msg.type}
                  </span>
                </div>
                <p className="text-zinc-300 text-[11px]">{msg.message}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Decision Audit: Reasons for Entering vs Rejecting Alternatives */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="p-4 rounded-xl bg-[#07090f] border border-[#00e676]/35 space-y-2">
          <h4 className="text-xs font-mono font-black text-[#00e676] uppercase flex items-center gap-1.5">
            <TrendingUp className="w-4 h-4" />
            Why CIO Selected Action ({decision.action})
          </h4>
          <ul className="space-y-1 text-xs text-zinc-300 list-disc pl-4">
            {decision.reasonsForEntering.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        </div>

        <div className="p-4 rounded-xl bg-[#07090f] border border-[#ff3b5c]/35 space-y-2">
          <h4 className="text-xs font-mono font-black text-[#ff3b5c] uppercase flex items-center gap-1.5">
            <TrendingDown className="w-4 h-4" />
            Why Alternatives Were Rejected / Counter-Arguments
          </h4>
          {decision.reasonsForRejectingAlternatives.length === 0 ? (
            <p className="text-xs text-zinc-400">All counter-risks cleared threshold constraints.</p>
          ) : (
            <ul className="space-y-1 text-xs text-zinc-300 list-disc pl-4">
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
            <Cpu className="w-4 h-4 text-[#2962ff]" />
            10-Agent Collaborative AI Quant Team (Reliability-Weighted Evidence)
          </h3>
          <span className="text-[10px] font-mono text-zinc-400">
            Weighted by data quality, historical PF &amp; regime fit
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3">
          {decision.agents.map((ag) => (
            <div
              key={ag.agentNumber}
              className={`p-4 rounded-xl bg-[#07090f] border flex flex-col justify-between gap-3 relative overflow-hidden ${
                ag.vetoTriggered
                  ? 'border-[#ff3b5c]/70 bg-[#ff3b5c]/5'
                  : ag.agentNumber === 10
                    ? 'border-[#2962ff]/70 bg-[#2962ff]/5'
                    : 'border-[#1b2232]'
              }`}
            >
              <div
                className={`absolute top-0 left-0 right-0 h-[2px] ${
                  ag.vetoTriggered || ag.stance === 'bearish'
                    ? 'bg-[#ff3b5c]'
                    : ag.stance === 'bullish'
                      ? 'bg-[#00e676]'
                      : 'bg-[#2962ff]'
                }`}
              />
              <div className="space-y-2 pt-0.5">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="px-1.5 py-0.5 rounded bg-[#030508] border border-[#222c42] text-[10px] font-mono font-bold text-zinc-300">
                    #{ag.agentNumber} • {ag.reliabilityWeight}x
                  </span>
                  <span className={`px-2 py-0.5 rounded border text-[9px] font-mono font-black uppercase ${stanceBadge(ag.stance)}`}>
                    {ag.vetoTriggered ? 'VETO' : ag.stance}
                  </span>
                </div>

                <div>
                  <h4 className="text-xs font-black text-white leading-snug">{ag.agentName}</h4>
                  <p className="text-[10px] text-zinc-400">{ag.roleTitle}</p>
                </div>

                <ul className="space-y-1 text-[11px] text-zinc-300 leading-snug">
                  {ag.evidence.map((ev, i) => (
                    <li key={i} className="flex items-start gap-1">
                      <span className="text-[#60a5fa]">•</span>
                      <span>{ev}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="pt-2 border-t border-[#161c2a] space-y-1.5">
                {ag.risks[0] && (
                  <p className="text-[10px] text-[#ffb020] leading-tight">
                    Risk: {ag.risks[0]}
                  </p>
                )}
                <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400">
                  <span>{ag.dataQuality} • {(ag.confidence * 100).toFixed(0)}%</span>
                  <span className="font-bold text-white">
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
