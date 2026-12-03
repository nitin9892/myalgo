'use client';

import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Cpu,
  Play,
  ShieldAlert,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { CouncilDecision } from '@/lib/india/types';

interface AgentCouncilPanelProps {
  decision: CouncilDecision;
  executing: boolean;
  execFeedback: { ok: boolean; msg: string } | null;
  brokerChoice: 'OPENALGO' | 'UPSTOX';
  onBrokerChoiceChange: (b: 'OPENALGO' | 'UPSTOX') => void;
  onExecutePaperDecision: () => void;
}

export function AgentCouncilPanel({
  decision,
  executing,
  execFeedback,
  brokerChoice,
  onBrokerChoiceChange,
  onExecutePaperDecision,
}: AgentCouncilPanelProps) {
  const actionStyle =
    decision.vetoedByRiskGuardian || decision.action === 'NO_TRADE'
      ? 'bg-slate-800 text-slate-300 border-slate-700'
      : decision.action === 'BUY' || decision.action === 'BULL_PUT_SPREAD'
        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
        : decision.action === 'SELL' || decision.action === 'BEAR_CALL_SPREAD'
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
            </div>
            <h2 className="text-lg sm:text-xl font-black text-white flex items-center gap-2">
              <Bot className="w-5 h-5 text-cyan-400" />
              {decision.symbol} — Council Verdict:{' '}
              <span className={`px-3 py-0.5 rounded-lg border text-sm font-mono ${actionStyle}`}>
                {decision.action}
              </span>
            </h2>
            <p className="text-xs text-slate-300 leading-relaxed max-w-4xl">
              {decision.executiveSummary}
            </p>
          </div>

          {/* Risk Guardian Stamp */}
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
              Votes: {decision.bullCount} Bull / {decision.bearCount} Bear / {decision.neutralCount} Neutral • Conf {(decision.confidence * 100).toFixed(0)}%
            </div>
          </div>
        </div>

        {/* Trade Blueprint & Paper Execute Bar */}
        <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 items-center text-xs font-mono">
          <div>
            <span className="text-[10px] text-slate-400 block">Selected Strategy</span>
            <span className="text-white font-bold">{decision.recommendedStrategyName}</span>
          </div>
          <div>
            <span className="text-[10px] text-slate-400 block">Entry Reference</span>
            <span className="text-cyan-300 font-bold">₹{decision.entryPrice.toLocaleString('en-IN')}</span>
          </div>
          <div>
            <span className="text-[10px] text-slate-400 block">Stop Loss / Target</span>
            <span className="text-rose-400">₹{decision.stopLoss}</span>
            <span className="text-slate-600 mx-1">/</span>
            <span className="text-emerald-400">₹{decision.targetPrice}</span>
          </div>
          <div>
            <span className="text-[10px] text-slate-400 block">Risk-Sized Qty</span>
            <span className="text-white font-bold">
              {decision.suggestedQty} Units (Risk ₹{decision.riskAmountInr.toLocaleString('en-IN')})
            </span>
          </div>
          <div className="col-span-2 flex flex-wrap items-center justify-end gap-2">
            <select
              value={brokerChoice}
              onChange={(e) => onBrokerChoiceChange(e.target.value as 'OPENALGO' | 'UPSTOX')}
              className="px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
            >
              <option value="OPENALGO">OpenAlgo MIS (Paper Guard)</option>
              <option value="UPSTOX">Upstox v2 (Research Sandbox)</option>
            </select>
            <button
              type="button"
              disabled={
                executing || decision.vetoedByRiskGuardian || decision.action === 'NO_TRADE'
              }
              onClick={onExecutePaperDecision}
              className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center gap-1.5 disabled:opacity-40 transition-all"
            >
              <Play className="w-3.5 h-3.5 fill-slate-950" />
              {executing ? 'Routing...' : 'Paper Execute Verdict'}
            </button>
          </div>
        </div>

        <div className="px-3.5 py-2 rounded-lg bg-purple-500/10 border border-purple-500/30 text-[11px] font-mono text-purple-200">
          <strong>Options Desk Guidance:</strong> {decision.optionsPlay}
        </div>

        {execFeedback && (
          <div
            className={`px-4 py-2.5 rounded-xl border text-xs font-mono flex items-center gap-2 ${
              execFeedback.ok
                ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/40 text-rose-300'
            }`}
          >
            {execFeedback.ok ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{execFeedback.msg}</span>
          </div>
        )}
      </div>

      {/* Bull vs Bear Debate Summary */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="p-4 rounded-xl bg-slate-900 border border-emerald-500/30 space-y-2">
          <h4 className="text-xs font-black text-emerald-300 uppercase flex items-center gap-1.5">
            <TrendingUp className="w-4 h-4" />
            Bull Case Evidence
          </h4>
          {decision.bullCase.length === 0 ? (
            <p className="text-xs text-slate-400">No strong bullish consensus factors flagged.</p>
          ) : (
            <ul className="space-y-1 text-xs text-slate-300 list-disc pl-4">
              {decision.bullCase.map((b, idx) => (
                <li key={idx}>{b}</li>
              ))}
            </ul>
          )}
        </div>

        <div className="p-4 rounded-xl bg-slate-900 border border-rose-500/30 space-y-2">
          <h4 className="text-xs font-black text-rose-300 uppercase flex items-center gap-1.5">
            <TrendingDown className="w-4 h-4" />
            Bear / Caution Evidence
          </h4>
          {decision.bearCase.length === 0 ? (
            <p className="text-xs text-slate-400">No strong bearish counter-evidence flagged.</p>
          ) : (
            <ul className="space-y-1 text-xs text-slate-300 list-disc pl-4">
              {decision.bearCase.map((b, idx) => (
                <li key={idx}>{b}</li>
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
            10-Agent AI Quant Council Assessments
          </h3>
          <span className="text-[10px] font-mono text-slate-400">
            Agents analyze & score independently — Risk Guardian enforces deterministic veto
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
                <div className="flex items-center justify-between gap-2">
                  <span className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-700 text-[10px] font-mono font-bold text-slate-300">
                    AGENT #{ag.agentNumber}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded border text-[9px] font-mono font-black uppercase ${stanceBadge(
                      ag.stance
                    )}`}
                  >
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
                  <span>Conf {(ag.confidence * 100).toFixed(0)}%</span>
                  <span>
                    Score {ag.scoreContribution >= 0 ? `+${ag.scoreContribution}` : ag.scoreContribution}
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
