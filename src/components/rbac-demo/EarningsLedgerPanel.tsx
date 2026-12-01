'use client';

import { DollarSign, Lock, ShieldAlert, TrendingUp, Wallet } from 'lucide-react';
import { AccessCodeRecord, TerminalDemoState } from '@/lib/rbac-demo/types';
import { canRoleViewLedger } from '@/lib/rbac-demo/rbacEngine';

interface EarningsLedgerPanelProps {
  state: TerminalDemoState;
  actor: AccessCodeRecord;
}

export function EarningsLedgerPanel({ state, actor }: EarningsLedgerPanelProps) {
  const canView = canRoleViewLedger(actor);

  // Strict enforcement: Admins & un-scoped Users NEVER see Client Earnings or Financial Ledger
  if (!canView) {
    return (
      <div className="p-8 rounded-2xl bg-[#0b111c] border border-rose-500/40 text-center space-y-3 max-w-2xl mx-auto my-6">
        <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/40 flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6 text-rose-400" />
        </div>
        <h3 className="text-base font-black text-white">
          Financial & Earnings Ledger Restricted ({actor.role})
        </h3>
        <p className="text-xs text-slate-300 leading-relaxed max-w-lg mx-auto">
          {actor.role === 'ADMIN'
            ? 'RBAC Compliance Rule: Tier-3 Admins are strictly prohibited from viewing Client Earnings, Platform Fee Shares, Net Client P&L, or confidential client vault data. Only Owner and Super Admins hold Treasury visibility.'
            : 'Your Access Code does not carry explicit Own-Ledger visibility scope. Request scope review from your Admin or Super Admin.'}
        </p>
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-[11px] font-mono text-rose-300">
          <ShieldAlert className="w-3.5 h-3.5" />
          POLICY: DENY_CLIENT_FINANCIAL_LEDGER
        </div>
      </div>
    );
  }

  const isGlobalLead = actor.role === 'OWNER' || actor.role === 'SUPER_ADMIN';
  const rows = isGlobalLead
    ? state.ledger
    : state.ledger.filter((r) => r.code === actor.code);

  // Compute live unrealized mark from open positions per access code
  const getOpenUnrealizedForCode = (code: string) => {
    return state.positions
      .filter((p) => p.status === 'OPEN' && p.ownerCode === code)
      .reduce((acc, pos) => {
        const tick = state.markets.find((m) => m.symbol === pos.symbol);
        if (!tick || !pos.entryPrice) return acc;
        const pctMove =
          pos.side === 'LONG'
            ? (tick.price - pos.entryPrice) / pos.entryPrice
            : (pos.entryPrice - tick.price) / pos.entryPrice;
        return acc + pos.notionalUsd * pctMove;
      }, 0);
  };

  const enriched = rows.map((row) => {
    const liveOpenPnl = getOpenUnrealizedForCode(row.code);
    const grossTotal = row.grossPnlUsd + liveOpenPnl;
    const netBeforeShare = grossTotal - row.chargesAndSlippageUsd;
    const platformShareUsd =
      netBeforeShare > 0 ? (netBeforeShare * row.platformSharePct) / 100 : 0;
    const netClientEarnings = netBeforeShare - platformShareUsd;
    return {
      ...row,
      liveOpenPnl,
      grossTotal,
      platformShareUsd,
      netClientEarnings,
    };
  });

  const totals = enriched.reduce(
    (acc, r) => ({
      gross: acc.gross + r.grossTotal,
      charges: acc.charges + r.chargesAndSlippageUsd,
      net: acc.net + r.netClientEarnings,
      platformFee: acc.platformFee + r.platformShareUsd,
    }),
    { gross: 0, charges: 0, net: 0, platformFee: 0 }
  );

  return (
    <div className="space-y-5">
      {/* Scope Notice Banner */}
      <div className="p-3.5 rounded-xl bg-purple-950/30 border border-purple-500/30 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-purple-200">
          <Wallet className="w-4 h-4 text-purple-400" />
          <span>
            {isGlobalLead
              ? `Full Client Data & Treasury Ledger Unlocked (${actor.role} Clearance)`
              : `Scoped Self-Ledger View (${actor.code} only)`}
          </span>
        </div>
        <span className="font-mono text-[11px] text-slate-400">
          Live Market Tick Accrual Active • Default Share: {state.systemConfig.defaultPlatformSharePct}%
        </span>
      </div>

      {/* KPI Totals Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-xl bg-[#0b111c] border border-slate-800">
          <span className="text-[10px] font-bold uppercase text-slate-400">Gross P&L (incl. Mark)</span>
          <div className={`text-xl font-black font-mono mt-1 ${totals.gross >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
            {totals.gross >= 0 ? '+' : ''}${totals.gross.toLocaleString(undefined, { maximumFractionDigits: 2 })}
          </div>
        </div>
        <div className="p-4 rounded-xl bg-[#0b111c] border border-slate-800">
          <span className="text-[10px] font-bold uppercase text-slate-400">Charges & Slippage</span>
          <div className="text-xl font-black font-mono text-amber-400 mt-1">
            -${totals.charges.toLocaleString(undefined, { maximumFractionDigits: 2 })}
          </div>
        </div>
        <div className="p-4 rounded-xl bg-[#0b111c] border border-slate-800">
          <span className="text-[10px] font-bold uppercase text-slate-400">Net Trader Earnings</span>
          <div className={`text-xl font-black font-mono mt-1 ${totals.net >= 0 ? 'text-white' : 'text-rose-400'}`}>
            {totals.net >= 0 ? '+' : ''}${totals.net.toLocaleString(undefined, { maximumFractionDigits: 2 })}
          </div>
        </div>
        <div className="p-4 rounded-xl bg-[#0b111c] border border-emerald-500/30">
          <span className="text-[10px] font-bold uppercase text-emerald-300 flex items-center gap-1">
            <DollarSign className="w-3 h-3" />
            Platform Share Revenue
          </span>
          <div className="text-xl font-black font-mono text-emerald-400 mt-1">
            +${totals.platformFee.toLocaleString(undefined, { maximumFractionDigits: 2 })}
          </div>
        </div>
      </div>

      {/* Per-Access-Code Ledger Table */}
      <div className="rounded-2xl bg-[#0b111c] border border-slate-800 overflow-hidden shadow-xl">
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-black text-white flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-400" />
            Financial & Earnings Ledger by Access Code
          </h3>
          <span className="text-[10px] font-mono text-slate-500">
            Hidden from Admins & Unscoped Users
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950 text-[10px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
              <tr>
                <th className="py-3 px-4">Access Code / Client Desk</th>
                <th className="py-3 px-4">Trades / Win%</th>
                <th className="py-3 px-4 text-right">Gross P&L</th>
                <th className="py-3 px-4 text-right">Charges & Slippage</th>
                <th className="py-3 px-4 text-right">Net Earnings</th>
                <th className="py-3 px-4 text-right">Platform Share</th>
                <th className="py-3 px-4 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {enriched.map((row) => (
                <tr key={row.code} className="hover:bg-slate-900/40">
                  <td className="py-3 px-4">
                    <div className="font-mono font-bold text-white">{row.code}</div>
                    <div className="text-[10px] text-slate-400">
                      {row.label} • <span className="text-cyan-400">{row.clientDesk}</span>
                    </div>
                  </td>
                  <td className="py-3 px-4 font-mono">
                    <span className="text-slate-200 font-bold">{row.tradesCount}</span>
                    <span className="text-slate-500 mx-1">/</span>
                    <span className="text-emerald-400">{row.winRatePct}%</span>
                  </td>
                  <td className={`py-3 px-4 font-mono font-bold text-right ${row.grossTotal >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {row.grossTotal >= 0 ? '+' : ''}${row.grossTotal.toFixed(2)}
                    {row.liveOpenPnl !== 0 && (
                      <div className="text-[9px] text-slate-400">
                        (Mark {row.liveOpenPnl >= 0 ? '+' : ''}${row.liveOpenPnl.toFixed(2)})
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-4 font-mono text-amber-400 text-right">
                    -${row.chargesAndSlippageUsd.toFixed(2)}
                  </td>
                  <td className={`py-3 px-4 font-mono font-black text-right ${row.netClientEarnings >= 0 ? 'text-white' : 'text-rose-400'}`}>
                    {row.netClientEarnings >= 0 ? '+' : ''}${row.netClientEarnings.toFixed(2)}
                  </td>
                  <td className="py-3 px-4 font-mono text-right">
                    <span className="text-emerald-300 font-bold">+${row.platformShareUsd.toFixed(2)}</span>
                    <span className="text-[10px] text-slate-500 ml-1">({row.platformSharePct}%)</span>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                        row.settlementStatus === 'SETTLED'
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                          : row.settlementStatus === 'FROZEN'
                            ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                            : 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300'
                      }`}
                    >
                      {row.settlementStatus}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
