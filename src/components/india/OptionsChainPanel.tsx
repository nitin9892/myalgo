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
      <div className="p-5 rounded-xl bg-[#07090f] border border-[#1b2232] flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-black text-white flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#ffb020]" />
            NSE Index Options Chain, OI Flows &amp; Black-Scholes Greeks
          </h3>
          <p className="text-xs text-zinc-400 mt-0.5">
            Expiry: <span className="font-mono text-white font-bold">{chain.expiryDate}</span> • Source:{' '}
            <span
              className={`font-mono font-bold ${
                chain.available ? 'text-[#00e676]' : 'text-[#ffb020]'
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
              className={`px-3.5 py-1.5 rounded-lg text-xs font-mono font-black border transition-all ${
                chain.symbol === sym
                  ? 'bg-[#2962ff] text-white border-blue-400 shadow-[0_0_16px_rgba(41,98,255,0.4)]'
                  : 'bg-[#030508] text-zinc-400 border-[#1b2232] hover:text-white'
              }`}
            >
              {sym}
            </button>
          ))}
        </div>
      </div>

      {!chain.available ? (
        <div className="p-8 rounded-xl bg-[#07090f] border border-[#ffb020]/40 text-center space-y-4">
          <ShieldAlert className="w-10 h-10 text-[#ffb020] mx-auto" />
          <div className="space-y-1.5 max-w-2xl mx-auto">
            <h4 className="text-base font-black text-white">
              Live NSE Option Chain Feed Requires Authorized Broker API Connection
            </h4>
            <p className="text-xs text-zinc-300 leading-relaxed font-mono">
              {chain.diagnosticMessage}
            </p>
            {chain.spotPrice > 0 && (
              <p className="text-xs text-[#60a5fa] font-mono pt-1 font-bold">
                Verified Live Spot: {chain.symbol} = {chain.spotPrice.toLocaleString('en-IN')} | ATM Strike ~ {chain.atmStrike} | India VIX Proxy = {chain.atmIvPct}%
              </p>
            )}
          </div>
          <Link
            href="/brokers"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#2962ff] hover:bg-blue-500 text-white font-mono font-black text-xs transition-all shadow-[0_0_20px_rgba(41,98,255,0.4)]"
          >
            <Wallet className="w-4 h-4" />
            Connect Upstox or DhanHQ Token in Brokers Vault
          </Link>
        </div>
      ) : (
        <>
          {/* Institutional Options KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="p-3.5 rounded-xl bg-[#07090f] border border-[#1b2232]">
              <span className="text-[10px] font-bold text-zinc-500 uppercase">Spot / ATM</span>
              <div className="text-base font-black font-mono text-white mt-0.5">
                {chain.spotPrice.toLocaleString('en-IN')}
              </div>
              <div className="text-[10px] font-mono text-[#60a5fa] font-bold">ATM {chain.atmStrike}</div>
            </div>
            <div className="p-3.5 rounded-xl bg-[#07090f] border border-[#1b2232]">
              <span className="text-[10px] font-bold text-zinc-500 uppercase">PCR &amp; Buildup</span>
              <div className={`text-base font-black font-mono mt-0.5 ${chain.pcr >= 1.15 ? 'text-[#00e676]' : chain.pcr <= 0.85 ? 'text-[#ff3b5c]' : 'text-[#ffb020]'}`}>
                {chain.pcr}
              </div>
              <div className="text-[10px] font-mono text-zinc-300">{chain.oiActivityRegime}</div>
            </div>
            <div className="p-3.5 rounded-xl bg-[#07090f] border border-[#1b2232]">
              <span className="text-[10px] font-bold text-zinc-500 uppercase">Max Pain</span>
              <div className="text-base font-black font-mono text-violet-400 mt-0.5 flex items-center gap-1">
                <Target className="w-4 h-4" />
                {chain.maxPainStrike}
              </div>
              <div className="text-[10px] font-mono text-zinc-400">{chain.daysToExpiry}d to Expiry</div>
            </div>
            <div className="p-3.5 rounded-xl bg-[#07090f] border border-[#ff3b5c]/40">
              <span className="text-[10px] font-bold text-[#ff3b5c] uppercase">Call OI Wall</span>
              <div className="text-base font-black font-mono text-white mt-0.5">{chain.callWallStrike}</div>
              <div className="text-[10px] font-mono text-rose-400">CE Resistance</div>
            </div>
            <div className="p-3.5 rounded-xl bg-[#07090f] border border-[#00e676]/40">
              <span className="text-[10px] font-bold text-[#00e676] uppercase">Put OI Wall</span>
              <div className="text-base font-black font-mono text-white mt-0.5">{chain.putWallStrike}</div>
              <div className="text-[10px] font-mono text-emerald-400">PE Support</div>
            </div>
            <div className="p-3.5 rounded-xl bg-[#07090f] border border-[#ffb020]/40">
              <span className="text-[10px] font-bold text-[#ffb020] uppercase">Straddle &amp; IV%ile</span>
              <div className="text-base font-black font-mono text-[#ffb020] mt-0.5">₹{chain.atmStraddlePrice}</div>
              <div className="text-[10px] font-mono text-zinc-400">
                IV {chain.atmIvPct}% ({chain.ivPercentile}%ile)
              </div>
            </div>
          </div>

          {/* Strike Matrix with Black-Scholes Greeks */}
          <div className="rounded-xl bg-[#07090f] border border-[#1b2232] overflow-hidden shadow-2xl">
            <div className="overflow-x-auto">
              <table className="w-full text-xs font-mono">
                <thead className="bg-[#030508] text-[10px] uppercase text-zinc-400 border-b border-[#1b2232]">
                  <tr>
                    <th className="py-3 px-2.5 text-right">Call OI (ΔOI)</th>
                    <th className="py-3 px-2.5 text-right">CE Δ / Θ</th>
                    <th className="py-3 px-2.5 text-right text-[#ff3b5c]">CE LTP</th>
                    <th className="py-3 px-3 text-center bg-[#0c1018] text-[#ffb020] font-black">STRIKE</th>
                    <th className="py-3 px-2.5 text-left text-[#00e676]">PE LTP</th>
                    <th className="py-3 px-2.5 text-left">PE Δ / Θ</th>
                    <th className="py-3 px-2.5 text-left">Put OI (ΔOI)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#161c2a]">
                  {chain.rows.map((r) => {
                    const callBarPct = Math.round((r.callOi / maxOi) * 100);
                    const putBarPct = Math.round((r.putOi / maxOi) * 100);
                    const isMaxPain = r.strike === chain.maxPainStrike;

                    return (
                      <tr
                        key={r.strike}
                        className={
                          r.isAtm ? 'bg-[#ffb020]/10' : isMaxPain ? 'bg-violet-500/10' : 'hover:bg-[#0e131e]'
                        }
                      >
                        <td className="py-2.5 px-2.5 text-right relative">
                          <div className="absolute right-0 top-1 bottom-1 bg-[#ff3b5c]/20 pointer-events-none" style={{ width: `${callBarPct}%` }} />
                          <span className="relative z-10 text-zinc-200">
                            {(r.callOi / 100_000).toFixed(2)}L{' '}
                            <span className="text-[10px] text-[#ff3b5c]">({r.callChangeOi >= 0 ? '+' : ''}{(r.callChangeOi / 100_000).toFixed(1)}L)</span>
                          </span>
                        </td>
                        <td className="py-2.5 px-2.5 text-right text-[10px] text-zinc-400">
                          {r.callDelta} / {r.callTheta}
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-bold text-[#ff6b84]">₹{r.callLtp}</td>

                        <td className="py-2.5 px-3 text-center font-black bg-[#030508] text-white border-x border-[#1b2232]">
                          {r.strike}
                          {r.isAtm && <span className="ml-1 text-[9px] px-1 rounded bg-[#ffb020] text-black font-black">ATM</span>}
                          {isMaxPain && <span className="ml-1 text-[9px] px-1 rounded bg-violet-600 text-white font-black">MP</span>}
                        </td>

                        <td className="py-2.5 px-2.5 text-left font-bold text-[#00e676]">₹{r.putLtp}</td>
                        <td className="py-2.5 px-2.5 text-left text-[10px] text-zinc-400">
                          {r.putDelta} / {r.putTheta}
                        </td>
                        <td className="py-2.5 px-2.5 text-left relative">
                          <div className="absolute left-0 top-1 bottom-1 bg-[#00e676]/20 pointer-events-none" style={{ width: `${putBarPct}%` }} />
                          <span className="relative z-10 text-zinc-200">
                            {(r.putOi / 100_000).toFixed(2)}L{' '}
                            <span className="text-[10px] text-[#00e676]">({r.putChangeOi >= 0 ? '+' : ''}{(r.putChangeOi / 100_000).toFixed(1)}L)</span>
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
