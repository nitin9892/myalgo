import { AlertTriangle, Shield } from 'lucide-react';

export function RegulatoryDisclaimer() {
  return (
    <footer className="mt-8 pt-5 border-t border-[#1b2232] text-zinc-500 space-y-3 pb-4">
      <div className="p-4 sm:p-5 rounded-xl bg-[#06080d] border border-[#1b2232] space-y-2.5 text-[11px] leading-relaxed">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-[#161c2a]">
          <div className="flex items-center gap-2 text-[#ffb020] font-mono font-black tracking-wide uppercase">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Statutory Risk Disclosure, SaaS License &amp; SEBI Compliance Notice</span>
          </div>
          <span className="text-[10px] font-mono text-zinc-400">
            AI QUANT INDIA DESK v3.0 • NON-ADVISORY QUANT ENGINE
          </span>
        </div>

        <p className="text-zinc-400">
          <strong className="text-zinc-200">1. High Risk Derivatives Warning:</strong> Trading NSE &amp; BSE Equities, Index Futures, and Options (NIFTY, BANKNIFTY, FINNIFTY, MIDCPNIFTY) involves substantial risk of capital loss. Backtested results apply statutory Indian charges but do not guarantee future returns.
        </p>

        <p className="text-zinc-400">
          <strong className="text-zinc-200">2. Software-as-a-Service &amp; Non-Advisory Disclaimer:</strong> This terminal is strictly an automated quantitative research and execution interface operating over user-configured Indian broker credentials. The platform and its operators are <strong className="text-zinc-200">NOT</strong> SEBI-registered investment advisors or portfolio managers.
        </p>

        <p className="text-zinc-400">
          <strong className="text-zinc-200">3. Limitation of Liability &amp; API Controls:</strong> Live automated orders execute directly via authorised Indian broker APIs (OpenAlgo, Upstox, Zerodha, DhanHQ, Angel One) with paper-sandbox safety interlocked unless explicitly armed.
        </p>

        <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-[10px] text-zinc-500 font-mono">
          <span>© 2026 AI Quant India Terminal. All Rights Reserved.</span>
          <span className="flex items-center gap-1 text-[#00e676] font-bold">
            <Shield className="w-3 h-3" /> Isolated Access Control • Deterministic Risk Guardian &amp; Kill Switch
          </span>
        </div>
      </div>
    </footer>
  );
}
