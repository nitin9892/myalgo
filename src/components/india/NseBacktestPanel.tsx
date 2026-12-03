'use client';

import { useState } from 'react';
import { Download, Play, RefreshCw, ShieldCheck, TrendingUp } from 'lucide-react';
import { DEFAULT_NSE_PARAMS, NSE_STRATEGY_META } from '@/lib/india/strategies';
import { NseBacktestResult, NseStrategyId } from '@/lib/india/types';

interface NseBacktestPanelProps {
  defaultSymbol: string;
  initialResult: NseBacktestResult | null;
}

const SYMBOLS = [
  'NIFTY',
  'BANKNIFTY',
  'RELIANCE',
  'HDFCBANK',
  'ICICIBANK',
  'TCS',
  'INFY',
  'SBIN',
  'TATAMOTORS',
  'BAJFINANCE',
];

export function NseBacktestPanel({ defaultSymbol, initialResult }: NseBacktestPanelProps) {
  const [strategyId, setStrategyId] = useState<NseStrategyId>('NSE_EMA_MOMENTUM');
  const [symbol, setSymbol] = useState(defaultSymbol || 'RELIANCE');
  const [timeframe, setTimeframe] = useState<'5m' | '15m' | '1h'>('5m');
  const [days, setDays] = useState(15);
  const [capital, setCapital] = useState(DEFAULT_NSE_PARAMS.capital);
  const [riskPerTradePct, setRiskPerTradePct] = useState(DEFAULT_NSE_PARAMS.riskPerTradePct);
  const [stopAtrMult, setStopAtrMult] = useState(DEFAULT_NSE_PARAMS.stopAtrMult);
  const [trailAtrMult, setTrailAtrMult] = useState(DEFAULT_NSE_PARAMS.trailAtrMult);
  const [targetRr, setTargetRr] = useState(DEFAULT_NSE_PARAMS.targetRr);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<NseBacktestResult | null>(initialResult);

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
          ...(token ? { 'x-access-token': token } : {}),
        },
        body: JSON.stringify({
          strategyId,
          symbol,
          timeframe,
          days,
          capital,
          riskPerTradePct,
          stopAtrMult,
          trailAtrMult,
          targetRr,
        }),
      });
      const data = await res.json();
      if (!data.success) {
        setError(data.error || 'Backtest returned no valid bars for this window.');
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
    const headers = ['id', 'entryTime', 'exitTime', 'side', 'qty', 'entryPrice', 'exitPrice', 'netPnl', 'reason', 'setupLabel'];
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
          t.netPnl,
          t.reason,
          `"${t.setupLabel}"`,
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

  // Equity SVG polyline helper
  const renderEquityCurve = () => {
    if (!result || result.equityCurve.length < 2) return null;
    const pts = result.equityCurve;
    const vals = pts.map((p) => p.equity);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const range = max - min || 1;
    const w = 680;
    const h = 150;
    const polyPoints = pts
      .map((p, i) => {
        const x = (i / (pts.length - 1)) * w;
        const y = h - 10 - ((p.equity - min) / range) * (h - 20);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
    const isPositive = vals[vals.length - 1] >= vals[0];

    return (
      <div className="p-4 rounded-xl bg-slate-950 border border-slate-800">
        <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 mb-2">
          <span>Honest Equity Curve (₹{vals[0].toLocaleString('en-IN')} → ₹{vals[vals.length - 1].toLocaleString('en-IN')})</span>
          <span className={isPositive ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
            Peak DD {result.maxDrawdownPct}%
          </span>
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-36 overflow-visible">
          <polyline
            fill="none"
            stroke={isPositive ? '#10b981' : '#f43f5e'}
            strokeWidth="2.5"
            points={polyPoints}
          />
        </svg>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Honest Execution Policy Banner */}
      <div className="p-3.5 rounded-xl bg-emerald-950/30 border border-emerald-500/30 text-xs text-emerald-200 flex items-center gap-2.5">
        <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
        <span>
          <strong>Honest NSE Backtester Rules:</strong> Zero lookahead (bar-close signal → next-bar open fill), conservative Stop-wins-ties inside bars, 0.03% brokerage + 0.02% slippage per side, mandatory 15:15 IST intraday square-off.
        </span>
      </div>

      {/* Strategy Selector Cards */}
      <form onSubmit={handleRunBacktest} className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          {(Object.keys(NSE_STRATEGY_META) as NseStrategyId[]).map((id) => {
            const meta = NSE_STRATEGY_META[id];
            const active = strategyId === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setStrategyId(id)}
                className={`p-3.5 rounded-xl border text-left transition-all ${
                  active
                    ? 'bg-cyan-500/15 border-cyan-500 text-white shadow-lg shadow-cyan-500/10'
                    : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                <div className="text-xs font-black">{meta.name}</div>
                <p className="text-[10px] text-slate-400 mt-1 line-clamp-2">{meta.tagline}</p>
                <div className="mt-2 text-[9px] font-mono text-cyan-300">{meta.targetRr}</div>
              </button>
            );
          })}
        </div>

        {/* Inputs Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 text-xs">
          <div>
            <label className="text-[10px] font-bold text-slate-400 block mb-1">NSE Symbol</label>
            <select
              value={symbol}
              onChange={(e) => setSymbol(e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
            >
              {SYMBOLS.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[10px] font-bold text-slate-400 block mb-1">Timeframe</label>
            <select
              value={timeframe}
              onChange={(e) => setTimeframe(e.target.value as '5m' | '15m' | '1h')}
              className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
            >
              <option value="5m">5m</option>
              <option value="15m">15m</option>
              <option value="1h">1h</option>
            </select>
          </div>
          <div>
            <label className="text-[10px] font-bold text-slate-400 block mb-1">Lookback Days</label>
            <input
              type="number"
              min={5}
              max={55}
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
              className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
            />
          </div>
          <div>
            <label className="text-[10px] font-bold text-slate-400 block mb-1">Capital (₹)</label>
            <input
              type="number"
              min={50000}
              step={50000}
              value={capital}
              onChange={(e) => setCapital(Number(e.target.value))}
              className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
            />
          </div>
          <div>
            <label className="text-[10px] font-bold text-slate-400 block mb-1">Risk/Trade (%)</label>
            <input
              type="number"
              min={0.1}
              max={3}
              step={0.1}
              value={riskPerTradePct}
              onChange={(e) => setRiskPerTradePct(Number(e.target.value))}
              className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
            />
          </div>
          <div>
            <label className="text-[10px] font-bold text-slate-400 block mb-1">Stop ATR (x)</label>
            <input
              type="number"
              min={0.5}
              max={4}
              step={0.1}
              value={stopAtrMult}
              onChange={(e) => setStopAtrMult(Number(e.target.value))}
              className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
            />
          </div>
          <div>
            <label className="text-[10px] font-bold text-slate-400 block mb-1">Trail ATR (x)</label>
            <input
              type="number"
              min={0.5}
              max={5}
              step={0.1}
              value={trailAtrMult}
              onChange={(e) => setTrailAtrMult(Number(e.target.value))}
              className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={running}
              className="w-full py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              {running ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4 fill-slate-950" />}
              {running ? 'Running...' : 'Backtest'}
            </button>
          </div>
        </div>
      </form>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/40 text-xs font-mono text-rose-300">
          {error}
        </div>
      )}

      {result && (
        <div className="space-y-4">
          {/* Metrics Scorecard */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
            {[
              { label: 'Net P&L', val: `₹${result.netPnl.toLocaleString('en-IN')}`, pos: result.netPnl >= 0 },
              { label: 'Return %', val: `${result.returnPct}%`, pos: result.returnPct >= 0 },
              { label: 'Trades', val: `${result.tradesCount}`, pos: true },
              { label: 'Win Rate', val: `${result.winRatePct}%`, pos: result.winRatePct >= 45 },
              { label: 'Profit Factor', val: `${result.profitFactor}`, pos: result.profitFactor >= 1.2 },
              { label: 'Sharpe (Ann.)', val: `${result.sharpeDailyAnnualised}`, pos: result.sharpeDailyAnnualised >= 0.8 },
              { label: 'Max DD', val: `${result.maxDrawdownPct}%`, pos: false },
            ].map((m) => (
              <div key={m.label} className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                <span className="text-[10px] text-slate-400 uppercase font-bold block">{m.label}</span>
                <span className={`text-sm font-black font-mono mt-0.5 block ${m.pos ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {m.val}
                </span>
              </div>
            ))}
          </div>

          {renderEquityCurve()}

          {/* Trade List Table */}
          <div className="rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden shadow-xl">
            <div className="px-5 py-3 border-b border-slate-800 flex items-center justify-between">
              <h4 className="text-xs font-black text-white flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-cyan-400" />
                Backtest Execution Log ({result.trades.length} Trades • {result.dataSource})
              </h4>
              {result.trades.length > 0 && (
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 text-[11px] font-bold flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export CSV
                </button>
              )}
            </div>
            <div className="overflow-x-auto max-h-96">
              <table className="w-full text-left text-xs font-mono">
                <thead className="bg-slate-950 text-[10px] uppercase text-slate-400 border-b border-slate-800 sticky top-0">
                  <tr>
                    <th className="py-2.5 px-4">Entry → Exit (IST)</th>
                    <th className="py-2.5 px-3">Side</th>
                    <th className="py-2.5 px-3">Qty</th>
                    <th className="py-2.5 px-3">Entry / Exit</th>
                    <th className="py-2.5 px-3">Setup / Reason</th>
                    <th className="py-2.5 px-4 text-right">Net P&L</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {result.trades.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-slate-400">
                        No signals met all risk/ADX filters inside this lookback window. Try widening Lookback Days to 25–30.
                      </td>
                    </tr>
                  ) : (
                    result.trades.map((tr) => (
                      <tr key={tr.id} className="hover:bg-slate-800/40">
                        <td className="py-2.5 px-4 text-[10px] text-slate-300">
                          <div>{tr.entryTime}</div>
                          <div className="text-slate-500">{tr.exitTime}</div>
                        </td>
                        <td className="py-2.5 px-3">
                          <span className={tr.side === 'LONG' ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                            {tr.side}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-slate-300">{tr.qty}</td>
                        <td className="py-2.5 px-3 text-slate-300">₹{tr.entryPrice} → ₹{tr.exitPrice}</td>
                        <td className="py-2.5 px-3 text-[10px]">
                          <div className="text-white">{tr.setupLabel}</div>
                          <div className="text-slate-400">Exit: {tr.reason} (Cost ₹{tr.costs})</div>
                        </td>
                        <td className={`py-2.5 px-4 text-right font-black ${tr.netPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {tr.netPnl >= 0 ? '+' : ''}₹{tr.netPnl.toLocaleString('en-IN')}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
