'use client';

import Link from 'next/link';
import { Layers, ShieldAlert, Target, Wallet } from 'lucide-react';
import { OptionChainSnapshot } from '@/lib/india/types';

interface OptionsChainPanelProps {
  chain: OptionChainSnapshot;
  onSelectSymbol: (sym: 'NIFTY' | 'BANKNIFTY' | 'FINNIFTY' | 'MIDCPNIFTY') => void;
}

export function OptionsChainPanel({ chain, onSelectSymbol }: OptionsChainPanelProps) {
  const maxOi = Math.max(1, ...chain.rows.map((r) => Math.max(r.callOi, r.putOi)));

  return (
    <div className="space-y-5">
      {/* Header & Index Toggle */}
      <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-black text-white flex items-center gap-2">
            <Layers className="w-4 h-4 text-cyan-400" />
            NSE Index Options Chain, OI Flows & Black-Scholes Greeks
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Expiry: <span className="font-mono text-white">{chain.expiryDate}</span> • Source:{' '}
            <span
              className={`font-mono font-bold ${
                chain.available ? 'text-emerald-400' : 'text-amber-300'
              }`}
            >
              {chain.dataSource}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {(['NIFTY', 'BANKNIFTY', 'FINNIFTY', 'MIDCPNIFTY'] as const).map((sym) => (
            <button
              key={sym}
              type="button"
              onClick={() => onSelectSymbol(sym)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-mono font-bold border transition-all ${
                chain.symbol === sym
                  ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                  : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700'
              }`}
            >
              {sym}
            </button>
          ))}
        </div>
      </div>

      {!chain.available ? (
        <div className="p-8 rounded-2xl bg-slate-900 border border-amber-500/40 text-center space-y-4">
          <ShieldAlert className="w-10 h-10 text-amber-400 mx-auto" />
          <div className="space-y-1.5 max-w-2xl mx-auto">
            <h4 className="text-base font-black text-white">
              Live NSE Option Chain Feed Requires Authorized Broker API Connection
            </h4>
            <p className="text-xs text-slate-300 leading-relaxed font-mono">
              {chain.diagnosticMessage}
            </p>
            {chain.spotPrice > 0 && (
              <p className="text-xs text-cyan-300 font-mono pt-1">
                Verified Live Spot: {chain.symbol} = {chain.spotPrice.toLocaleString('en-IN')} | ATM Strike ~ {chain.atmStrike} | India VIX Proxy = {chain.atmIvPct}%
              </p>
            )}
          </div>
          <Link
            href="/brokers"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black text-xs transition-all"
          >
            <Wallet className="w-4 h-4" />
            Connect Upstox or DhanHQ Token in Brokers Vault
          </Link>
        </div>
      ) : (
        <>
          {/* Institutional Options KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800">
              <span className="text-[10px] font-bold text-slate-400 uppercase">Spot / ATM</span>
              <div className="text-base font-black font-mono text-white mt-0.5">
                {chain.spotPrice.toLocaleString('en-IN')}
              </div>
              <div className="text-[10px] font-mono text-cyan-400">ATM {chain.atmStrike}</div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800">
              <span className="text-[10px] font-bold text-slate-400 uppercase">PCR & Buildup</span>
              <div className={`text-base font-black font-mono mt-0.5 ${chain.pcr >= 1.15 ? 'text-emerald-400' : chain.pcr <= 0.85 ? 'text-rose-400' : 'text-amber-300'}`}>
                {chain.pcr}
              </div>
              <div className="text-[10px] font-mono text-slate-300">{chain.oiActivityRegime}</div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800">
              <span className="text-[10px] font-bold text-slate-400 uppercase">Max Pain</span>
              <div className="text-base font-black font-mono text-purple-300 mt-0.5 flex items-center gap-1">
                <Target className="w-4 h-4" />
                {chain.maxPainStrike}
              </div>
              <div className="text-[10px] font-mono text-slate-400">{chain.daysToExpiry}d to Expiry</div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-900 border border-rose-500/30">
              <span className="text-[10px] font-bold text-rose-300 uppercase">Call OI Wall</span>
              <div className="text-base font-black font-mono text-white mt-0.5">{chain.callWallStrike}</div>
              <div className="text-[10px] font-mono text-rose-400">CE Resistance</div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-900 border border-emerald-500/30">
              <span className="text-[10px] font-bold text-emerald-300 uppercase">Put OI Wall</span>
              <div className="text-base font-black font-mono text-white mt-0.5">{chain.putWallStrike}</div>
              <div className="text-[10px] font-mono text-emerald-400">PE Support</div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800">
              <span className="text-[10px] font-bold text-slate-400 uppercase">Straddle & IV%ile</span>
              <div className="text-base font-black font-mono text-amber-300 mt-0.5">₹{chain.atmStraddlePrice}</div>
              <div className="text-[10px] font-mono text-slate-400">
                IV {chain.atmIvPct}% ({chain.ivPercentile}%ile)
              </div>
            </div>
          </div>

          {/* Strike Matrix with Black-Scholes Greeks */}
          <div className="rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden shadow-xl">
            <div className="overflow-x-auto">
              <table className="w-full text-xs font-mono">
                <thead className="bg-slate-950 text-[10px] uppercase text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="py-3 px-2.5 text-right">Call OI (ΔOI)</th>
                    <th className="py-3 px-2.5 text-right">CE Δ / Θ</th>
                    <th className="py-3 px-2.5 text-right text-cyan-300">CE LTP</th>
                    <th className="py-3 px-3 text-center bg-slate-900 text-white font-black">STRIKE</th>
                    <th className="py-3 px-2.5 text-left text-emerald-300">PE LTP</th>
                    <th className="py-3 px-2.5 text-left">PE Δ / Θ</th>
                    <th className="py-3 px-2.5 text-left">Put OI (ΔOI)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {chain.rows.map((r) => {
                    const callBarPct = Math.round((r.callOi / maxOi) * 100);
                    const putBarPct = Math.round((r.putOi / maxOi) * 100);
                    const isMaxPain = r.strike === chain.maxPainStrike;

                    return (
                      <tr
                        key={r.strike}
                        className={
                          r.isAtm ? 'bg-cyan-500/10' : isMaxPain ? 'bg-purple-500/10' : 'hover:bg-slate-800/40'
                        }
                      >
                        <td className="py-2.5 px-2.5 text-right relative">
                          <div className="absolute right-0 top-1 bottom-1 bg-rose-500/15 pointer-events-none" style={{ width: `${callBarPct}%` }} />
                          <span className="relative z-10 text-slate-200">
                            {(r.callOi / 100_000).toFixed(2)}L{' '}
                            <span className="text-[10px] text-rose-400">({r.callChangeOi >= 0 ? '+' : ''}{(r.callChangeOi / 100_000).toFixed(1)}L)</span>
                          </span>
                        </td>
                        <td className="py-2.5 px-2.5 text-right text-[10px] text-slate-400">
                          {r.callDelta} / {r.callTheta}
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-bold text-cyan-300">₹{r.callLtp}</td>

                        <td className="py-2.5 px-3 text-center font-black bg-slate-950/70 text-white">
                          {r.strike}
                          {r.isAtm && <span className="ml-1 text-[9px] px-1 rounded bg-cyan-500 text-slate-950">ATM</span>}
                          {isMaxPain && <span className="ml-1 text-[9px] px-1 rounded bg-purple-500 text-white">MP</span>}
                        </td>

                        <td className="py-2.5 px-2.5 text-left font-bold text-emerald-300">₹{r.putLtp}</td>
                        <td className="py-2.5 px-2.5 text-left text-[10px] text-slate-400">
                          {r.putDelta} / {r.putTheta}
                        </td>
                        <td className="py-2.5 px-2.5 text-left relative">
                          <div className="absolute left-0 top-1 bottom-1 bg-emerald-500/15 pointer-events-none" style={{ width: `${putBarPct}%` }} />
                          <span className="relative z-10 text-slate-200">
                            {(r.putOi / 100_000).toFixed(2)}L{' '}
                            <span className="text-[10px] text-emerald-400">({r.putChangeOi >= 0 ? '+' : ''}{(r.putChangeOi / 100_000).toFixed(1)}L)</span>
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
