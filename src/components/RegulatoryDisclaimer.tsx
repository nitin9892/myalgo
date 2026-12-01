import { AlertTriangle, Shield } from 'lucide-react';

export function RegulatoryDisclaimer() {
  return (
    <footer className="mt-8 pt-6 border-t border-slate-800/80 text-slate-500 space-y-3 pb-4">
      <div className="p-4 sm:p-5 rounded-2xl bg-slate-900/60 border border-slate-800/80 space-y-2.5 text-[11px] leading-relaxed">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-slate-800/70">
          <div className="flex items-center gap-2 text-amber-400 font-bold tracking-wide uppercase">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Statutory Risk Disclosure, Software License &amp; Legal Disclaimer</span>
          </div>
          <span className="text-[10px] font-mono text-slate-400">
            TERMINAL v2.4 • NON-ADVISORY QUANT ENGINE
          </span>
        </div>

        <p className="text-slate-400">
          <strong className="text-slate-300">1. High Risk Trading Warning:</strong> Trading in leveraged financial instruments (Crypto Perpetual Futures, NSE/BSE Equity &amp; Derivatives, Forex, Commodities &amp; Index CFDs) involves a high degree of risk and is not suitable for all investors. Leverage amplifies both potential gains and losses. Forward-simulated metrics are hypothetical and do not guarantee future profits.
        </p>

        <p className="text-slate-400">
          <strong className="text-slate-300">2. Software-as-a-Service &amp; Non-Advisory Disclaimer:</strong> This platform is strictly an automated technical software interface operating exclusively via your own API keys and user-defined parameters. The platform and its administrators are <strong className="text-slate-300">NOT</strong> SEBI-registered investment advisors, portfolio managers, or fiduciaries. No trade signals or configurations constitute financial advice.
        </p>

        <p className="text-slate-400">
          <strong className="text-slate-300">3. Limitation of Liability &amp; API Execution:</strong> Live orders execute directly on third-party exchange/broker infrastructure under your credentials. The platform accepts no liability for slippage, API rate-limits, exchange downtime, or market gaps. Always verify Daily Risk Limits before enabling live autonomous execution.
        </p>

        <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
          <span>© 2026 Phantom Quant Terminal. All Rights Reserved.</span>
          <span className="flex items-center gap-1 text-emerald-500 font-semibold">
            <Shield className="w-3 h-3" /> Isolated Access Control • 35% Trailing Capital Protection
          </span>
        </div>
      </div>
    </footer>
  );
}
