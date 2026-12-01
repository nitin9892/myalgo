'use client';

import { useState } from 'react';
import {
  Activity,
  AlertOctagon,
  Lock,
  Pause,
  Play,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  Zap,
} from 'lucide-react';
import {
  AccessCodeRecord,
  StrategyId,
  TerminalDemoState,
} from '@/lib/rbac-demo/types';
import { isStrategyPermittedForActor } from '@/lib/rbac-demo/rbacEngine';

interface TradingTerminalPanelProps {
  state: TerminalDemoState;
  actor: AccessCodeRecord;
  ticksPaused: boolean;
  onToggleTicks: () => void;
  onToggleStrategy: (strategyId: StrategyId) => void;
  onPlaceSimulatedOrder: (order: {
    symbol: string;
    strategyId: StrategyId;
    side: 'LONG' | 'SHORT';
    lots: number;
  }) => { ok: boolean; error?: string; overLimit?: boolean; estimatedNotional?: number };
  onManualExitPosition: (positionId: string) => { ok: boolean; error?: string };
  onTriggerPanicKillSwitch: () => { ok: boolean; error?: string };
  onRequestOverride: (requestedLots: number, estimatedNotional: number) => void;
}

export function TradingTerminalPanel({
  state,
  actor,
  ticksPaused,
  onToggleTicks,
  onToggleStrategy,
  onPlaceSimulatedOrder,
  onManualExitPosition,
  onTriggerPanicKillSwitch,
  onRequestOverride,
}: TradingTerminalPanelProps) {
  const allowedMarkets =
    actor.role === 'OWNER' || actor.role === 'SUPER_ADMIN'
      ? state.markets
      : state.markets.filter((m) => actor.scopes.allowedMarkets.includes(m.market));

  const selectableMarkets = allowedMarkets.length > 0 ? allowedMarkets : state.markets;
  const [orderSymbol, setOrderSymbol] = useState(selectableMarkets[0]?.symbol || 'BTCUSD');
  const [orderStrategy, setOrderStrategy] = useState<StrategyId>(
    actor.scopes.allowedStrategies[0] || 'STRAT_NY_FVG'
  );
  const [orderSide, setOrderSide] = useState<'LONG' | 'SHORT'>('LONG');
  const [orderLots, setOrderLots] = useState<number>(Math.min(2, actor.scopes.maxLotSize));
  const [orderAlert, setOrderAlert] = useState<{
    type: 'ok' | 'err';
    msg: string;
    overLimit?: boolean;
    notional?: number;
  } | null>(null);

  const openPositions = state.positions.filter((p) => p.status === 'OPEN');
  const closedPositions = state.positions.filter((p) => p.status === 'CLOSED').slice(0, 6);

  const getTickPrice = (symbol: string) =>
    state.markets.find((m) => m.symbol === symbol)?.price ?? 0;

  const getPositionLivePnl = (pos: (typeof state.positions)[number]) => {
    const px = pos.status === 'OPEN' ? getTickPrice(pos.symbol) : pos.exitPrice || pos.entryPrice;
    if (!px || !pos.entryPrice) return 0;
    const pctMove =
      pos.side === 'LONG'
        ? (px - pos.entryPrice) / pos.entryPrice
        : (pos.entryPrice - px) / pos.entryPrice;
    return Number((pos.notionalUsd * pctMove).toFixed(2));
  };

  const handleOrder = (e: React.FormEvent) => {
    e.preventDefault();
    const res = onPlaceSimulatedOrder({
      symbol: orderSymbol,
      strategyId: orderStrategy,
      side: orderSide,
      lots: orderLots,
    });
    if (res.ok) {
      setOrderAlert({ type: 'ok', msg: `Simulated ${orderSide} ${orderLots} lots ${orderSymbol} filled.` });
    } else {
      setOrderAlert({
        type: 'err',
        msg: res.error || 'Order rejected by RBAC guard.',
        overLimit: res.overLimit,
        notional: res.estimatedNotional,
      });
    }
  };

  return (
    <div className="space-y-5">
      {/* Global Kill Switch Frozen Banner */}
      {state.systemConfig.globalKillSwitchActive && (
        <div className="p-4 rounded-2xl bg-rose-950/70 border border-rose-500 flex flex-wrap items-center justify-between gap-3 shadow-lg shadow-rose-950/50">
          <div className="flex items-center gap-3">
            <AlertOctagon className="w-6 h-6 text-rose-400 animate-pulse shrink-0" />
            <div>
              <div className="text-sm font-black text-white uppercase tracking-wide">
                GLOBAL KILL SWITCH ARMED — NEW EXECUTION FROZEN
              </div>
              <p className="text-xs text-rose-200 font-mono">
                Triggered by {state.systemConfig.killSwitchTriggeredBy || 'OWNER'}. All automated strategy modules halted.
              </p>
            </div>
          </div>
          <span className="px-3 py-1 rounded-lg bg-rose-500/20 border border-rose-400 text-rose-200 text-xs font-mono font-bold">
            Requires Owner Disarm Approval
          </span>
        </div>
      )}

      {/* Simulated Real-Time Market Tick Strip */}
      <div className="rounded-2xl bg-[#0b111c] border border-slate-800 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-black text-white">
            <Activity className="w-4 h-4 text-cyan-400" />
            LIVE INSTITUTIONAL MARKET TICKS (SIMULATED)
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleTicks}
              className={`px-3 py-1 rounded-lg text-[11px] font-bold border flex items-center gap-1.5 transition-all ${
                ticksPaused
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                  : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
              }`}
            >
              {ticksPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
              {ticksPaused ? 'Resume Ticks' : '1s Live Ticks'}
            </button>

            <button
              type="button"
              onClick={() => {
                const res = onTriggerPanicKillSwitch();
                if (!res.ok) {
                  setOrderAlert({ type: 'err', msg: res.error || 'Panic trigger blocked by scope.' });
                } else {
                  setOrderAlert({
                    type: 'ok',
                    msg:
                      state.systemConfig.globalKillSwitchActive
                        ? 'Submitted DISARM_KILL_SWITCH request for Owner Maker-Checker Approval.'
                        : 'Submitted GLOBAL_PANIC_KILL request to Owner Approval Queue.',
                  });
                }
              }}
              className="px-3.5 py-1 rounded-lg text-[11px] font-black bg-rose-600 hover:bg-rose-500 text-white flex items-center gap-1.5 shadow-lg shadow-rose-600/20 transition-all"
            >
              <AlertOctagon className="w-3.5 h-3.5" />
              {state.systemConfig.globalKillSwitchActive ? 'Request Kill Disarm' : 'Panic / Kill Switch'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          {state.markets.map((m) => {
            const isUp = m.price >= m.prevPrice;
            const permittedMarket =
              actor.role === 'OWNER' ||
              actor.role === 'SUPER_ADMIN' ||
              actor.scopes.allowedMarkets.includes(m.market);

            return (
              <div
                key={m.symbol}
                className={`p-3 rounded-xl border transition-colors ${
                  permittedMarket
                    ? 'bg-slate-950/90 border-slate-800'
                    : 'bg-slate-950/40 border-slate-900 opacity-55'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] font-bold">
                  <span className="text-slate-300 font-mono">{m.symbol}</span>
                  <span className={isUp ? 'text-emerald-400 flex items-center gap-0.5' : 'text-rose-400 flex items-center gap-0.5'}>
                    {isUp ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                    {m.changePct24h >= 0 ? '+' : ''}
                    {m.changePct24h.toFixed(2)}%
                  </span>
                </div>
                <div className="mt-1 text-base font-black font-mono text-white">
                  {m.unitPrefix}
                  {m.price.toFixed(m.decimals)}
                </div>
                <div className="mt-0.5 text-[9px] font-mono text-slate-500 flex justify-between">
                  <span>B: {m.bid.toFixed(m.decimals)}</span>
                  <span>A: {m.ask.toFixed(m.decimals)}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Strategy Toggles & Scoped Order Execution */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Left: Strategy Execution Modules */}
        <div className="lg:col-span-2 rounded-2xl bg-[#0b111c] border border-slate-800 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black text-white flex items-center gap-2">
              <Zap className="w-4 h-4 text-emerald-400" />
              Strategy Engine Toggles (Scoped by Access Code)
            </h3>
            <span className="text-[10px] font-mono text-slate-400">
              Max Cap: ${actor.scopes.maxCapitalUsd.toLocaleString()} • {actor.scopes.maxLotSize} Lots
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {state.strategies.map((st) => {
              const permitted = isStrategyPermittedForActor(actor, st.id);
              const frozen = state.systemConfig.globalKillSwitchActive;
              return (
                <div
                  key={st.id}
                  className={`p-4 rounded-xl border transition-all ${
                    !permitted
                      ? 'bg-slate-950/40 border-slate-900 opacity-60'
                      : st.enabled
                        ? 'bg-emerald-950/20 border-emerald-500/40'
                        : 'bg-slate-950 border-slate-800'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-black text-white">{st.name}</div>
                      <div className="text-[10px] font-mono text-cyan-400 mt-0.5">
                        {st.codeName} • {st.timeframe}
                      </div>
                    </div>

                    {permitted ? (
                      <button
                        type="button"
                        disabled={frozen}
                        onClick={() => onToggleStrategy(st.id)}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-black border transition-all disabled:opacity-40 ${
                          st.enabled
                            ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                            : 'bg-slate-800 text-slate-300 border-slate-700 hover:border-slate-500'
                        }`}
                      >
                        {st.enabled ? 'RUNNING' : 'PAUSED'}
                      </button>
                    ) : (
                      <span className="px-2 py-1 rounded-lg bg-slate-900 border border-slate-800 text-slate-500 text-[10px] font-bold flex items-center gap-1">
                        <Lock className="w-3 h-3" />
                        LOCKED
                      </span>
                    )}
                  </div>

                  <div className="mt-3 pt-2.5 border-t border-slate-800/80 grid grid-cols-3 gap-2 text-[10px] font-mono">
                    <div>
                      <span className="text-slate-500 block">Target</span>
                      <span className="text-slate-200 font-bold">{st.rrTarget}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Win Rate</span>
                      <span className="text-emerald-400 font-bold">{st.winRatePct}%</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Signals</span>
                      <span className="text-slate-200 font-bold">{st.todaySignals} today</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Simulated Execution Ticket with Scope Guards */}
        <form
          onSubmit={handleOrder}
          className="rounded-2xl bg-[#0b111c] border border-slate-800 p-5 space-y-3.5"
        >
          <h3 className="text-sm font-black text-white flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-cyan-400" />
            Scoped Execution Ticket
          </h3>

          <div>
            <label className="text-[11px] font-bold text-slate-400 block mb-1">Instrument</label>
            <select
              value={orderSymbol}
              onChange={(e) => setOrderSymbol(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono text-xs"
            >
              {selectableMarkets.map((m) => (
                <option key={m.symbol} value={m.symbol}>
                  {m.symbol} — {m.unitPrefix}
                  {m.price.toFixed(m.decimals)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-[11px] font-bold text-slate-400 block mb-1">Strategy Engine</label>
            <select
              value={orderStrategy}
              onChange={(e) => setOrderStrategy(e.target.value as StrategyId)}
              className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white text-xs"
            >
              {state.strategies.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} {!isStrategyPermittedForActor(actor, s.id) ? '(LOCKED SCOPE)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-bold text-slate-400 block mb-1">Direction</label>
              <div className="grid grid-cols-2 gap-1">
                {(['LONG', 'SHORT'] as const).map((side) => (
                  <button
                    key={side}
                    type="button"
                    onClick={() => setOrderSide(side)}
                    className={`py-2 rounded-lg text-xs font-black border ${
                      orderSide === side
                        ? side === 'LONG'
                          ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                          : 'bg-rose-500 text-white border-rose-400'
                        : 'bg-slate-950 text-slate-400 border-slate-800'
                    }`}
                  >
                    {side}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-400 block mb-1">
                Lot Size (Cap: {actor.scopes.maxLotSize})
              </label>
              <input
                type="number"
                min={1}
                max={200}
                value={orderLots}
                onChange={(e) => setOrderLots(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono text-xs"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={state.systemConfig.globalKillSwitchActive}
            className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black text-xs uppercase tracking-wider disabled:opacity-40 transition-all"
          >
            Execute Scoped Order
          </button>

          {orderAlert && (
            <div
              className={`p-3 rounded-xl border text-[11px] font-mono space-y-2 ${
                orderAlert.type === 'ok'
                  ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300'
                  : 'bg-rose-500/10 border-rose-500/40 text-rose-300'
              }`}
            >
              <div>{orderAlert.msg}</div>
              {orderAlert.overLimit && orderAlert.notional && (
                <button
                  type="button"
                  onClick={() => {
                    onRequestOverride(orderLots, orderAlert.notional || 50000);
                    setOrderAlert({
                      type: 'ok',
                      msg: `Maker-Checker Override requested (${orderLots} lots) → Routed to Owner Approval Queue.`,
                    });
                  }}
                  className="w-full py-1.5 rounded-lg bg-amber-500 text-slate-950 font-black text-[10px]"
                >
                  Request Owner Capital/Lot Override Approval
                </button>
              )}
            </div>
          )}
        </form>
      </div>

      {/* Live Open Positions */}
      <div className="rounded-2xl bg-[#0b111c] border border-slate-800 overflow-hidden shadow-xl">
        <div className="px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-black text-white">
            Live Active Positions ({openPositions.length})
          </h3>
          <span className="text-[11px] font-mono text-slate-400">
            Manual Exit Permission:{' '}
            <strong className={actor.scopes.canManualExit || actor.role === 'OWNER' || actor.role === 'SUPER_ADMIN' ? 'text-emerald-400' : 'text-rose-400'}>
              {actor.scopes.canManualExit || actor.role === 'OWNER' || actor.role === 'SUPER_ADMIN' ? 'GRANTED' : 'RESTRICTED'}
            </strong>
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950 text-[10px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
              <tr>
                <th className="py-3 px-4">ID / Code</th>
                <th className="py-3 px-4">Instrument</th>
                <th className="py-3 px-4">Side / Lots</th>
                <th className="py-3 px-4">Entry</th>
                <th className="py-3 px-4">SL / TP</th>
                <th className="py-3 px-4">Live Mark P&L</th>
                <th className="py-3 px-4 text-right">Control</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {openPositions.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500 font-mono">
                    No open positions. Use Scoped Execution Ticket above to open a simulated trade.
                  </td>
                </tr>
              ) : (
                openPositions.map((pos) => {
                  const pnl = getPositionLivePnl(pos);
                  const canExit =
                    actor.role === 'OWNER' ||
                    actor.role === 'SUPER_ADMIN' ||
                    actor.scopes.canManualExit;
                  return (
                    <tr key={pos.id} className="hover:bg-slate-900/40">
                      <td className="py-3 px-4 font-mono">
                        <div className="font-bold text-white">{pos.id}</div>
                        <div className="text-[10px] text-slate-400">{pos.ownerCode}</div>
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-cyan-300">{pos.symbol}</td>
                      <td className="py-3 px-4 font-mono">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-black ${
                            pos.side === 'LONG' ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300'
                          }`}
                        >
                          {pos.side}
                        </span>{' '}
                        <span className="text-slate-300 ml-1">{pos.lots}L (${pos.notionalUsd.toLocaleString()})</span>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-300">{pos.entryPrice}</td>
                      <td className="py-3 px-4 font-mono text-[10px]">
                        <span className="text-rose-400">SL {pos.stopLoss}</span>
                        <span className="text-slate-600 mx-1">/</span>
                        <span className="text-emerald-400">TP {pos.takeProfit}</span>
                      </td>
                      <td className={`py-3 px-4 font-mono font-black ${pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {pnl >= 0 ? '+' : ''}${pnl.toFixed(2)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {canExit ? (
                          <button
                            type="button"
                            onClick={() => {
                              const res = onManualExitPosition(pos.id);
                              if (!res.ok) setOrderAlert({ type: 'err', msg: res.error || 'Exit blocked' });
                            }}
                            className="px-3 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300 text-[10px] font-bold"
                          >
                            Manual Exit
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-slate-500 text-[10px]">
                            <Lock className="w-3 h-3" />
                            Exit Locked
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {closedPositions.length > 0 && (
          <div className="px-5 py-3 bg-slate-950/70 border-t border-slate-800 flex flex-wrap gap-3 text-[11px] font-mono">
            <span className="text-slate-400 font-bold">Recent Exits:</span>
            {closedPositions.map((cp) => {
              const pnl = getPositionLivePnl(cp);
              return (
                <span key={cp.id} className="text-slate-300">
                  {cp.id} ({cp.symbol}){' '}
                  <strong className={pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                    {pnl >= 0 ? '+' : ''}${pnl.toFixed(2)}
                  </strong>
                </span>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
