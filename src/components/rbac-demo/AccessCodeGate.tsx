'use client';

import { useState } from 'react';
import {
  KeyRound,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Cpu,
  Wifi,
  AlertTriangle,
  ArrowRight,
  RotateCcw,
} from 'lucide-react';
import { QUICK_FILL_CODES } from '@/lib/rbac-demo/seedData';
import { GateValidationResult } from '@/lib/rbac-demo/rbacEngine';

interface AccessCodeGateProps {
  onValidateAndEnter: (code: string) => GateValidationResult;
  onResetDemoState: () => void;
  lockNotice?: string | null;
}

export function AccessCodeGate({
  onValidateAndEnter,
  onResetDemoState,
  lockNotice,
}: AccessCodeGateProps) {
  const [codeInput, setCodeInput] = useState('');
  const [rejection, setRejection] = useState<GateValidationResult | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = onValidateAndEnter(codeInput);
    if (!res.allowed) {
      setRejection(res);
    } else {
      setRejection(null);
    }
  };

  const handleQuickFill = (demoCode: string) => {
    setCodeInput(demoCode);
    const res = onValidateAndEnter(demoCode);
    if (!res.allowed) {
      setRejection(res);
    } else {
      setRejection(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#06090f] text-slate-100 flex flex-col items-center justify-center p-4 sm:p-6 relative overflow-hidden">
      {/* Subtle institutional grid background */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.06]"
        style={{
          backgroundImage:
            'linear-gradient(to right, #38bdf8 1px, transparent 1px), linear-gradient(to bottom, #38bdf8 1px, transparent 1px)',
          backgroundSize: '42px 42px',
        }}
      />

      <div className="relative z-10 w-full max-w-2xl space-y-5">
        {/* Top Institutional Banner */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-slate-900/90 border border-slate-800 text-[11px] font-mono">
          <div className="flex items-center gap-2 text-emerald-400 font-bold">
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            RBAC CRYPTOGRAPHIC GATEWAY • ZERO-LOGIN PROTOCOL
          </div>
          <div className="flex items-center gap-3 text-slate-400">
            <span className="flex items-center gap-1">
              <Wifi className="w-3.5 h-3.5 text-cyan-400" />
              TLS 1.3 Session Binding
            </span>
            <button
              type="button"
              onClick={onResetDemoState}
              className="flex items-center gap-1 text-slate-300 hover:text-cyan-300 transition-colors"
              title="Reset all demo access codes, approvals, and ledger state"
            >
              <RotateCcw className="w-3 h-3" />
              Reset Seed
            </button>
          </div>
        </div>

        {/* Main Access Code Entry Card */}
        <div className="rounded-2xl bg-[#0b111c] border border-slate-800/90 shadow-2xl overflow-hidden">
          <div className="p-6 sm:p-8 border-b border-slate-800/80 bg-gradient-to-b from-slate-900/60 to-transparent">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-11 h-11 rounded-xl bg-cyan-500/15 border border-cyan-500/40 flex items-center justify-center">
                <Terminal className="w-6 h-6 text-cyan-400" />
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white">
                  Institutional Algo Terminal Gate
                </h1>
                <p className="text-xs text-slate-400">
                  Access Codes define identity, session binding, authority tier, and execution scopes.
                </p>
              </div>
            </div>

            {lockNotice && (
              <div className="mt-4 px-3.5 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>{lockNotice}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                  Enter Terminal Access Code
                </label>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <div className="relative flex-1">
                    <KeyRound className="w-4 h-4 text-cyan-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={codeInput}
                      onChange={(e) => {
                        setCodeInput(e.target.value.toUpperCase());
                        if (rejection) setRejection(null);
                      }}
                      placeholder="e.g. OWNER-ROOT-01"
                      autoFocus
                      className="w-full pl-10 pr-4 py-3.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-cyan-400 focus:outline-none text-white font-mono font-bold tracking-widest text-sm uppercase placeholder:text-slate-600"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-6 py-3.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-all shadow-lg shadow-cyan-500/20 active:scale-[0.98]"
                  >
                    Bind Session
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Gate Rejection Diagnostics */}
              {rejection && !rejection.allowed && (
                <div className="p-4 rounded-xl bg-rose-950/50 border border-rose-500/50 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-rose-300 font-bold text-xs">
                      <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
                      {rejection.errorTitle}
                    </div>
                    {rejection.rejectedStatus && (
                      <span className="px-2 py-0.5 rounded bg-rose-500/20 border border-rose-500/40 text-rose-300 text-[10px] font-mono font-bold">
                        STATUS: {rejection.rejectedStatus}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-rose-200/90 font-mono leading-relaxed">
                    {rejection.errorMessage}
                  </p>
                </div>
              )}
            </form>
          </div>

          {/* Quick-Fill Role & Edge-State Keys */}
          <div className="p-6 bg-slate-950/70 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Quick-Fill Institutional Test Keys
              </span>
              <span className="text-[10px] font-mono text-slate-500">
                Click any key to validate & enter immediately
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {QUICK_FILL_CODES.map((item) => {
                const badgeStyle =
                  item.role === 'OWNER'
                    ? 'border-amber-500/40 hover:border-amber-400 bg-amber-500/10 text-amber-300'
                    : item.role === 'SUPER_ADMIN'
                      ? 'border-purple-500/40 hover:border-purple-400 bg-purple-500/10 text-purple-300'
                      : item.role === 'ADMIN'
                        ? 'border-cyan-500/40 hover:border-cyan-400 bg-cyan-500/10 text-cyan-300'
                        : item.role === 'USER'
                          ? 'border-emerald-500/40 hover:border-emerald-400 bg-emerald-500/10 text-emerald-300'
                          : 'border-rose-500/40 hover:border-rose-400 bg-rose-500/10 text-rose-300';

                return (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => handleQuickFill(item.code)}
                    className={`p-3 rounded-xl border text-left transition-all active:scale-[0.98] ${badgeStyle}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-xs tracking-wide">{item.code}</span>
                      <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-slate-950/60">
                        {item.role}
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-300/80 mt-1">{item.hint}</p>
                  </button>
                );
              })}
            </div>

            {/* Extra status codes for complete lifecycle testing */}
            <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-slate-500 font-semibold flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                  Lifecycle Edge Tests:
                </span>
                <button
                  type="button"
                  onClick={() => handleQuickFill('SUSPENDED-CODE')}
                  className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 hover:border-amber-500/50 text-amber-300 font-mono text-[10px]"
                >
                  SUSPENDED-CODE
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickFill('EXPIRED-CODE')}
                  className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 hover:border-slate-500 text-slate-300 font-mono text-[10px]"
                >
                  EXPIRED-CODE
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickFill('USER-SCALP-02')}
                  className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 hover:border-emerald-500/50 text-emerald-300 font-mono text-[10px]"
                >
                  USER-SCALP-02 (Locked Exit)
                </button>
              </div>
              <span className="flex items-center gap-1 text-[10px] font-mono text-slate-500">
                <Cpu className="w-3 h-3" />
                4-Tier Governance Active
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
