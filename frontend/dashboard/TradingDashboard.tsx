export function TradingDashboardShell() {
  return (
    <section className="p-6 rounded-2xl bg-slate-900 border border-slate-800 text-white">
      <h2 className="text-lg font-bold">AI-QUANT-INDIA · Equity & F&O Execution Terminal</h2>
      <p className="text-xs text-slate-400">Connects to FastAPI /api/v1/system/status & /api/v1/council/evaluate</p>
    </section>
  );
}
