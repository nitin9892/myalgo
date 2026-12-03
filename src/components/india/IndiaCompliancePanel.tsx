'use client';

import { CheckCircle2, Lock, Scale, ShieldCheck } from 'lucide-react';

interface IndiaCompliancePanelProps {
  currentPlanTier: string;
}

const PLAN_TIERS = [
  {
    name: 'BASIC',
    price: '₹1,499 / mo',
    features: [
      'Live Market Overview Dashboard (NIFTY, BANKNIFTY, VIX)',
      '10-Agent Council Executive Verdict Summary',
      'Live Financial News & Macro Catalysts',
      'No Custom Backtesting or Live Broker Routing',
    ],
  },
  {
    name: 'PRO',
    price: '₹3,999 / mo',
    features: [
      'Full 10-Agent Debate Bus & Challenge Telemetry',
      'NSE Options Chain, Greeks & OI Analytics',
      'Walk-Forward OOS + 250-Run Monte Carlo Backtester',
      'Paper Sandbox Simulator Included',
    ],
  },
  {
    name: 'PREMIUM',
    price: '₹7,999 / mo',
    features: [
      'All PRO Features + Personalized Risk Limits',
      'Authorised Broker Integrations (Zerodha, Upstox, Dhan, Angel One, OpenAlgo)',
      'Manual Approval & Semi-Auto Execution Modes',
      'Statutory Charge & Margin Analytics',
    ],
  },
  {
    name: 'INSTITUTIONAL',
    price: 'Custom Desk License',
    features: [
      'Multi-User Tenant Access Administration',
      'Custom Strategy Registry & Governance Approvals',
      'Immutable Decision Audit Exports & Compliance Logs',
      'Dedicated Static IP & Vault Key Isolation',
    ],
  },
];

export function IndiaCompliancePanel({ currentPlanTier }: IndiaCompliancePanelProps) {
  return (
    <div className="space-y-5">
      {/* SEBI & NSE Regulatory Framework Breakdown */}
      <div className="p-5 rounded-xl bg-[#07090f] border border-[#ffb020]/40 space-y-4">
        <div className="flex items-start gap-3">
          <Scale className="w-6 h-6 text-[#ffb020] shrink-0 mt-0.5" />
          <div>
            <h3 className="text-base font-black text-white">
              SEBI &amp; NSE Algorithmic Compliance Architecture Checklist
            </h3>
            <p className="text-xs text-zinc-300 mt-1 leading-relaxed">
              Calling a platform &ldquo;AI&rdquo; or &ldquo;software&rdquo; does not create exemption under Indian securities law. Before commercial public onboarding or automated client execution, complete formal review with specialized Indian securities counsel.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="p-3.5 rounded-xl bg-[#030508] border border-[#1b2232] space-y-1.5">
            <div className="font-black text-[#60a5fa]">1. Legal Classification Separation</div>
            <ul className="space-y-1 text-zinc-300 text-[11px]">
              <li>• <strong>Personal Prop Trading:</strong> Own capital on authorized API</li>
              <li>• <strong>SaaS Tooling:</strong> Neutral software without advisory claims</li>
              <li>• <strong>RA / IA Signals:</strong> Requires SEBI RA/IA registration if selling curated calls</li>
            </ul>
          </div>
          <div className="p-3.5 rounded-xl bg-[#030508] border border-[#1b2232] space-y-1.5">
            <div className="font-black text-[#00e676]">2. Exchange &amp; Broker Order Controls</div>
            <ul className="space-y-1 text-zinc-300 text-[11px]">
              <li>• Static IP whitelisting &amp; unique Exchange Algo ID tagging per SEBI retail algo norms</li>
              <li>• Broker empanelment / white-box vs black-box algo registration</li>
              <li>• Daily OAuth session renewal &amp; encrypted server-side secrets</li>
            </ul>
          </div>
          <div className="p-3.5 rounded-xl bg-[#030508] border border-[#1b2232] space-y-1.5">
            <div className="font-black text-[#ffb020]">3. Built-In Technical Safeguards</div>
            <ul className="space-y-1 text-zinc-300 text-[11px]">
              <li>• Live routing disabled by default (<code className="text-white">LIVE_TRADING_ENABLED=false</code>)</li>
              <li>• Non-overridable deterministic Risk Guardian + Kill Switch</li>
              <li>• Multi-tenant data isolation &amp; zero synthetic market data</li>
            </ul>
          </div>
        </div>
      </div>

      {/* Commercial SaaS Plan Structure */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-black text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#00e676]" />
            Commercial Multi-Tier SaaS Licensing Matrix
          </h3>
          <span className="text-xs font-mono text-[#ffb020] font-bold">Active License Tier: {currentPlanTier}</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          {PLAN_TIERS.map((tier) => {
            const isCurrent = tier.name === currentPlanTier;
            return (
              <div
                key={tier.name}
                className={`p-4 rounded-xl border flex flex-col justify-between gap-4 ${
                  isCurrent
                    ? 'bg-[#2962ff]/12 border-[#2962ff] shadow-[0_0_24px_-6px_rgba(41,98,255,0.45)]'
                    : 'bg-[#07090f] border-[#1b2232]'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-white">{tier.name}</span>
                    {isCurrent ? (
                      <span className="px-2 py-0.5 rounded bg-[#2962ff] text-white text-[10px] font-mono font-black">
                        ACTIVE
                      </span>
                    ) : (
                      <Lock className="w-3.5 h-3.5 text-zinc-500" />
                    )}
                  </div>
                  <div className="text-lg font-black font-mono text-[#00e676]">{tier.price}</div>
                  <ul className="space-y-1.5 text-[11px] text-slate-300 pt-2 border-t border-slate-800">
                    {tier.features.map((f, i) => (
                      <li key={i} className="flex items-start gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
