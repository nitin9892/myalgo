'use client';

import { useState } from 'react';
import { AlertTriangle, Download, Lock, Play, RefreshCw, ShieldCheck, TrendingUp } from 'lucide-react';
import { DEFAULT_NSE_PARAMS, NSE_STRATEGY_META } from '@/lib/india/strategies';
import { NseBacktestResult, NseStrategyId, NseStrategyParams } from '@/lib/india/types';

interface NseBacktestPanelProps {
  defaultSymbol: string;
  planTier: string;
  initialResult: NseBacktestResult | null;
  adminHeaders?: Record<string, string>;
}

const SYMBOLS = [
  'NIFTY',
  'BANKNIFTY',
  'FINNIFTY',
  'MIDCPNIFTY',
  'SENSEX',
  'RELIANCE',
  'HDFCBANK',
  'ICICIBANK',
  'TCS',
  'INFY',
  'SBIN',
  'TATAMOTORS',
  'BAJFINANCE',
];

export function NseBacktestPanel({ defaultSymbol, planTier, initialResult, adminHeaders }: NseBacktestPanelProps) {
  const [strategyId, setStrategyId] = useState<NseStrategyId>('NSE_EMA_MOMENTUM');
  const [instrumentSegment, setInstrumentSegment] =
    useState<NseStrategyParams['instrumentSegment']>('EQUITY_INTRADAY');
  const [symbol, setSymbol] = useState(defaultSymbol || 'RELIANCE');
  const [timeframe, setTimeframe] = useState<NseStrategyParams['timeframe']>('5m');
  const [days, setDays] = useState(20);
  const [capital, setCapital] = useState(DEFAULT_NSE_PARAMS.capital);
  const [riskPerTradePct, setRiskPerTradePct] = useState(DEFAULT_NSE_PARAMS.riskPerTradePct);
  const [stopAtrMult, setStopAtrMult] = useState(DEFAULT_NSE_PARAMS.stopAtrMult);
  const [trailAtrMult, setTrailAtrMult] = useState(DEFAULT_NSE_PARAMS.trailAtrMult);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<NseBacktestResult | null>(initialResult);

  const tierRestricted = planTier === 'BASIC';

  const handleRunBacktest = async (e: React.FormEvent) => {
    e.preventDefault();
    setRunning(true);
    setError(null);
    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('myalgo_access_token') || '' : '';
      const res = await fetch('/api/india/backtest', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(adminHeaders || {}),
          ...(!adminHeaders && token ? { 'x-access-token': token } : {}),
        },
        body: JSON.stringify({
          strategyId,
          instrumentSegment,
          symbol,
          timeframe,
          days,
          capital,
          riskPerTradePct,
          stopAtrMult,
          trailAtrMult,
        }),
      });
      const data = await res.json();
      if (!data.success) {
        setError(data.error || 'Backtest returned insufficient historical bars.');
      } else {
        setResult(data);
      }
    } catch (err: any) {
      setError(err?.message || 'Backtest request failed');
    } finally {
      setRunning(false);
    }
  };

  const handleExportCsv = () => {
    if (!result || result.trades.length === 0) return;
    const headers = ['id', 'entryTime', 'exitTime', 'side', 'qty', 'entryPrice', 'exitPrice', 'grossPnl', 'stt', 'brokerage', 'gst', 'totalCosts', 'netPnl', 'reason'];
    const lines = [
      headers.join(','),
      ...result.trades.map((t) =>
        [
          t.id,
          `"${t.entryTime}"`,
          `"${t.exitTime}"`,
          t.side,
          t.qty,
          t.entryPrice,
          t.exitPrice,
          t.grossPnl,
          t.costBreakdown?.stt ?? 0,
          t.costBreakdown?.brokerage ?? 0,
          t.costBreakdown?.gst ?? 0,
          t.costs,
          t.netPnl,
          t.reason,
        ].join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nse_backtest_${result.symbol}_${result.strategyId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderEquityCurve = () => {
    if (!result || result.equityCurve.length < 2) return null;
    const pts = result.equityCurve;
    const vals = pts.map((p) => p.equity);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const range = max - min || 1;
    const w = 680;
    const h = 140;
    const polyPoints = pts
      .map((p, i) => {
        const x = (i / (pts.length - 1)) * w;
        const y = h - 10 - ((p.equity - min) / range) * (h - 20);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
    const isPositive = vals[vals.length - 1] >= vals[0];

    return (
      <div className="p-4 rounded-xl bg-[#030508] border border-[#1b2232]">
        <div className="flex items-center justify-between text-[11px] font-mono text-zinc-400 mb-2">
          <span>Honest Equity Curve (₹{vals[0].toLocaleString('en-IN')} → ₹{vals[vals.length - 1].toLocaleString('en-IN')})</span>
          <span className={isPositive ? 'text-[#00e676] font-bold' : 'text-[#ff3b5c] font-bold'}>
            Max Drawdown {result.maxDrawdownPct}% • Recovery Factor {result.recoveryFactor}
          </span>
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-36 overflow-visible">
          <polyline fill="none" stroke={isPositive ? '#00e676' : '#ff3b5c'} strokeWidth="2.5" points={polyPoints} />
        </svg>
      </div>
    );
  };

  if (tierRestricted) {
    return (
      <div className="p-8 rounded-xl bg-[#07090f] border border-[#ffb020]/50 text-center space-y-3">
        <Lock className="w-8 h-8 text-[#ffb020] mx-auto" />
        <h3 className="text-base font-black text-white">Walk-Forward &amp; Monte Carlo Quant Lab Locked (BASIC Plan)</h3>
        <p className="text-xs text-zinc-300">
          Upgrade your Access Token from BASIC to PRO / PREMIUM / INSTITUTIONAL in Admin to run custom NSE Backtesting, Sortino, and Monte Carlo simulations.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="p-3.5 rounded-xl bg-[#2962ff]/10 border border-[#2962ff]/40 text-xs text-blue-100 flex items-center gap-2.5">
        <ShieldCheck className="w-4 h-4 text-[#60a5fa] shrink-0" />
        <span>
          <strong className="text-white">Institutional Validation Rules:</strong> Zero peeking (bar-close → next-bar open), Stop-wins-ties, exact Indian statutory taxes (Brokerage, STT, Exchange Txn, GST 18%, SEBI Fees, Stamp Duty), 70/30 Walk-Forward Out-of-Sample check &amp; 250-run Monte Carlo resampling.
        </span>
      </div>

      <form onSubmit={handleRunBacktest} className="p-5 rounded-xl bg-[#07090f] border border-[#1b2232] space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          {(Object.keys(NSE_STRATEGY_META) as NseStrategyId[]).map((id) => {
            const meta = NSE_STRATEGY_META[id];
            const active = strategyId === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setStrategyId(id)}
                className={`p-3.5 rounded-xl border text-left transition-all ${active
                    ? 'bg-[#2962ff]/15 border-[#2962ff] text-white shadow-[0_0_20px_-6px_rgba(41,98,255,0.5)]'
                    : 'bg-[#030508] border-[#1b2232] text-zinc-300 hover:border-[#2a3650]'
                  }`}
              >
                <div className="text-xs font-black">{meta.name}</div>
                <p className="text-[10px] text-zinc-400 mt-1 line-clamp-2">{meta.tagline}</p>
                <div className="mt-2 text-[9px] font-mono text-[#ffb020] font-bold">{meta.targetRr}</div>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-9 gap-2.5 text-xs">
          <div>
            <label className="text-[10px] font-mono font-bold text-zinc-400 block mb-1">SYMBOL</label>
            <select value={symbol} onChange={(e) => setSymbol(e.target.value)} className="w-full px-2 py-2 rounded-lg bg-[#030508] border border-[#222c42] text-white font-mono focus:border-[#2962ff] focus:outline-none">
              {SYMBOLS.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div>
            <label className="text-[10px] font-mono font-bold text-zinc-400 block mb-1">SEGMENT</label>
            <select value={instrumentSegment} onChange={(e) => setInstrumentSegment(e.target.value as any)} className="w-full px-2 py-2 rounded-lg bg-[#030508] border border-[#222c42] text-white font-mono focus:border-[#2962ff] focus:outline-none">
              <option value="EQUITY_INTRADAY">Equity MIS</option>
              <option value="INDEX_FUTURES">Index Futures</option>
              <option value="OPTIONS">Options</option>
            </select>
          </div>
          <div>
            <label className="text-[10px] font-mono font-bold text-zinc-400 block mb-1">TF</label>
            <select value={timeframe} onChange={(e) => setTimeframe(e.target.value as any)} className="w-full px-2 py-2 rounded-lg bg-[#030508] border border-[#222c42] text-white font-mono focus:border-[#2962ff] focus:outline-none">
              {['1m', '3m', '5m', '15m', '30m', '1h', '1d', '1wk'].map((tf) => (
                <option key={tf} value={tf}>{tf}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[10px] font-mono font-bold text-zinc-400 block mb-1">DAYS</label>
            <input type="number" min={5} max={55} value={days} onChange={(e) => setDays(Number(e.target.value))} className="w-full px-2 py-2 rounded-lg bg-[#030508] border border-[#222c42] text-white font-mono focus:border-[#2962ff] focus:outline-none" />
          </div>
          <div>
            <label className="text-[10px] font-mono font-bold text-zinc-400 block mb-1">CAPITAL (₹)</label>
            <input type="number" min={50000} step={50000} value={capital} onChange={(e) => setCapital(Number(e.target.value))} className="w-full px-2 py-2 rounded-lg bg-[#030508] border border-[#222c42] text-white font-mono focus:border-[#2962ff] focus:outline-none" />
          </div>
          <div>
            <label className="text-[10px] font-mono font-bold text-zinc-400 block mb-1">RISK (%)</label>
            <input type="number" min={0.1} max={3} step={0.1} value={riskPerTradePct} onChange={(e) => setRiskPerTradePct(Number(e.target.value))} className="w-full px-2 py-2 rounded-lg bg-[#030508] border border-[#222c42] text-white font-mono focus:border-[#2962ff] focus:outline-none" />
          </div>
          <div>
            <label className="text-[10px] font-mono font-bold text-zinc-400 block mb-1">STOP ATR</label>
            <input type="number" min={0.5} max={4} step={0.1} value={stopAtrMult} onChange={(e) => setStopAtrMult(Number(e.target.value))} className="w-full px-2 py-2 rounded-lg bg-[#030508] border border-[#222c42] text-white font-mono focus:border-[#2962ff] focus:outline-none" />
          </div>
          <div>
            <label className="text-[10px] font-mono font-bold text-zinc-400 block mb-1">TRAIL ATR</label>
            <input type="number" min={0.5} max={5} step={0.1} value={trailAtrMult} onChange={(e) => setTrailAtrMult(Number(e.target.value))} className="w-full px-2 py-2 rounded-lg bg-[#030508] border border-[#222c42] text-white font-mono focus:border-[#2962ff] focus:outline-none" />
          </div>
          <div className="flex items-end">
            <button type="submit" disabled={running} className="w-full py-2 rounded-lg bg-[#00e676] hover:bg-emerald-400 text-black font-mono font-black text-xs flex items-center justify-center gap-1 disabled:opacity-50 shadow-[0_0_20px_rgba(0,230,118,0.35)]">
              {running ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4 fill-black" />}
              RUN TEST
            </button>
          </div>
        </div>
      </form>

      {error && (
        <div className="p-3.5 rounded-xl bg-[#ff3b5c]/10 border border-[#ff3b5c]/50 text-xs font-mono text-rose-300">{error}</div>
      )}

      {result && (
        <div className="space-y-4">
          {result.strategyRejected && (
            <div className="p-3.5 rounded-xl bg-[#ff3b5c]/10 border border-[#ff3b5c]/60 text-xs font-mono text-rose-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#ff3b5c] shrink-0" />
              <span><strong>OVERFIT / EDGE REJECTION:</strong> {result.rejectionReason}</span>
            </div>
          )}

          {/* Institutional Quant Scorecard */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
            {[
              { label: 'Net P&L', val: `₹${result.netPnl.toLocaleString('en-IN')}`, pos: result.netPnl >= 0 },
              { label: 'Statutory Tax', val: `-₹${result.totalStatutoryCosts}`, pos: false },
              { label: 'Win Rate', val: `${result.winRatePct}%`, pos: result.winRatePct >= 45 },
              { label: 'Profit Factor', val: `${result.profitFactor}`, pos: result.profitFactor >= 1.2 },
              { label: 'Sharpe (Ann.)', val: `${result.sharpeDailyAnnualised}`, pos: result.sharpeDailyAnnualised >= 0.8 },
              { label: 'Sortino (Ann.)', val: `${result.sortinoAnnualised}`, pos: result.sortinoAnnualised >= 1.0 },
              { label: 'Avg R:R', val: `1:${result.avgRiskRewardRealized}`, pos: result.avgRiskRewardRealized >= 1.3 },
              { label: 'Recovery Fac.', val: `${result.recoveryFactor}`, pos: result.recoveryFactor >= 1.0 },
            ].map((m) => (
              <div key={m.label} className="p-3 rounded-xl bg-[#07090f] border border-[#1b2232]">
                <span className="text-[10px] text-zinc-500 uppercase font-mono font-bold block">{m.label}</span>
                <span className={`text-sm font-black font-mono mt-0.5 block ${m.pos ? 'text-[#00e676]' : 'text-[#ff3b5c]'}`}>{m.val}</span>
              </div>
            ))}
          </div>

          {/* Walk-Forward OOS & Monte Carlo Validation Strip */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl bg-[#07090f] border border-[#1b2232] text-xs font-mono space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-black text-white">70/30 Walk-Forward Out-of-Sample Check</span>
                <span className={`px-2 py-0.5 rounded text-[10px] font-black ${result.walkForward.passedWalkForward ? 'bg-[#00e676]/20 text-[#00e676]' : 'bg-[#ff3b5c]/20 text-[#ff3b5c]'}`}>
                  {result.walkForward.overfittingRisk} OVERFIT RISK
                </span>
              </div>
              <div className="text-zinc-300">
                In-Sample: {result.walkForward.inSampleTrades} trades (PF {result.walkForward.inSampleProfitFactor}, {result.walkForward.inSampleReturnPct}%) | OOS: {result.walkForward.outOfSampleTrades} trades (PF {result.walkForward.outOfSampleProfitFactor}, {result.walkForward.outOfSampleReturnPct}%)
              </div>
              <p className="text-[11px] text-zinc-400">{result.walkForward.notes}</p>
            </div>

            <div className="p-4 rounded-xl bg-[#07090f] border border-[#1b2232] text-xs font-mono space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-black text-white">Monte Carlo Simulation ({result.monteCarlo.runs} Runs)</span>
                <span className="text-[#ffb020] font-black">Median {result.monteCarlo.medianReturnPct}%</span>
              </div>
              <div className="text-zinc-300">
                5th %ile Worst: <span className="text-[#ff3b5c] font-bold">{result.monteCarlo.p5WorstReturnPct}%</span> | 95th %ile Best: <span className="text-[#00e676] font-bold">{result.monteCarlo.p95BestReturnPct}%</span>
              </div>
              <p className="text-[11px] text-zinc-400">
                Median Max DD: {result.monteCarlo.medianMaxDrawdownPct}% | P(Drawdown &gt; 10%): {result.monteCarlo.probDrawdownOver10Pct}%
              </p>
            </div>
          </div>

          {renderEquityCurve()}

          <div className="rounded-xl bg-[#07090f] border border-[#1b2232] overflow-hidden shadow-2xl">
            <div className="px-5 py-3 border-b border-[#1b2232] flex items-center justify-between">
              <h4 className="text-xs font-black text-white flex items-center gap-2 font-mono">
                <TrendingUp className="w-4 h-4 text-[#60a5fa]" />
                Statutory-Adjusted Trade Log ({result.trades.length} Trades • {result.dataSource})
              </h4>
              {result.trades.length > 0 && (
                <button type="button" onClick={handleExportCsv} className="px-3 py-1 rounded bg-[#0c1018] hover:bg-[#141c2c] border border-[#222c42] text-[#ffb020] text-[11px] font-mono font-bold flex items-center gap-1">
                  <Download className="w-3.5 h-3.5" />
                  EXPORT CSV
                </button>
              )}
            </div>
            <div className="overflow-x-auto max-h-80">
              <table className="w-full text-left text-xs font-mono">
                <thead className="bg-[#030508] text-[10px] uppercase text-zinc-400 border-b border-[#1b2232] sticky top-0">
                  <tr>
                    <th className="py-2.5 px-4">Entry → Exit</th>
                    <th className="py-2.5 px-3">Side / Qty</th>
                    <th className="py-2.5 px-3">Fill Prices</th>
                    <th className="py-2.5 px-3">Statutory Charges</th>
                    <th className="py-2.5 px-4 text-right">Net P&amp;L</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#161c2a]">
                  {result.trades.map((tr) => (
                    <tr key={tr.id} className="hover:bg-[#0c1018]">
                      <td className="py-2 px-4 text-[10px] text-zinc-300">
                        <div>{tr.entryTime}</div>
                        <div className="text-zinc-500">{tr.exitTime} ({tr.reason})</div>
                      </td>
                      <td className="py-2 px-3">
                        <span className={tr.side === 'LONG' ? 'text-[#00e676] font-bold' : 'text-[#ff3b5c] font-bold'}>{tr.side}</span>{' '}
                        <span className="text-zinc-400">x{tr.qty}</span>
                      </td>
                      <td className="py-2 px-3 text-zinc-300">₹{tr.entryPrice} → ₹{tr.exitPrice}</td>
                      <td className="py-2 px-3 text-[10px] text-[#ffb020]">
                        Total ₹{tr.costs} (STT ₹{tr.costBreakdown?.stt}, Brok ₹{tr.costBreakdown?.brokerage})
                      </td>
                      <td className={`py-2 px-4 text-right font-black ${tr.netPnl >= 0 ? 'text-[#00e676]' : 'text-[#ff3b5c]'}`}>
                        {tr.netPnl >= 0 ? '+' : ''}₹{tr.netPnl.toLocaleString('en-IN')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
