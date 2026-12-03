'use client';

import { useEffect, useState } from 'react';
import {
  Activity,
  Bot,
  Cpu,
  Layers,
  Newspaper,
  RefreshCw,
  Scale,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import {
  CouncilDecision,
  IndiaMarketSnapshot,
  NewsFeedSummary,
  NseBacktestResult,
  OptionChainSnapshot,
} from '@/lib/india/types';
import {
  AgentCouncilPanel,
  ExecutionModeOption,
  IndiaBrokerOption,
  WorkspaceModeOption,
} from '@/components/india/AgentCouncilPanel';
import { OptionsChainPanel } from '@/components/india/OptionsChainPanel';
import { NewsIntelligencePanel } from '@/components/india/NewsIntelligencePanel';
import { NseBacktestPanel } from '@/components/india/NseBacktestPanel';
import { IndiaCompliancePanel } from '@/components/india/IndiaCompliancePanel';
import { RegulatoryDisclaimer } from '@/components/RegulatoryDisclaimer';

type TabKey = 'COUNCIL' | 'OPTIONS' | 'NEWS' | 'BACKTEST' | 'COMPLIANCE';

const WATCH_SYMBOLS = [
  'NIFTY',
  'BANKNIFTY',
  'FINNIFTY',
  'MIDCPNIFTY',
  'SENSEX',
  'RELIANCE',
  'HDFCBANK',
  'ICICIBANK',
  'INFY',
  'TCS',
  'SBIN',
  'TATAMOTORS',
  'BAJFINANCE',
];

const SUPPORTED_TFS = ['1m', '3m', '5m', '15m', '30m', '1h', '1d', '1wk'] as const;

export default function QuantIndiaPage() {
  const [symbol, setSymbol] = useState('NIFTY');
  const [timeframe, setTimeframe] = useState<(typeof SUPPORTED_TFS)[number]>('5m');
  const [capital, setCapital] = useState(300_000);
  const [riskPerTradePct, setRiskPerTradePct] = useState(0.5);
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceModeOption>('PERSONAL_PROP');
  const [activeTab, setActiveTab] = useState<TabKey>('COUNCIL');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [brokerAllowedIndia, setBrokerAllowedIndia] = useState(true);
  const [planTier, setPlanTier] = useState<string>('PRO');

  const [snapshot, setSnapshot] = useState<IndiaMarketSnapshot | null>(null);
  const [optionChain, setOptionChain] = useState<OptionChainSnapshot | null>(null);
  const [news, setNews] = useState<NewsFeedSummary | null>(null);
  const [decision, setDecision] = useState<CouncilDecision | null>(null);
  const [bestBacktest, setBestBacktest] = useState<NseBacktestResult | null>(null);
  const [candleSource, setCandleSource] = useState<string>('');

  const [brokerChoice, setBrokerChoice] = useState<IndiaBrokerOption>('OPENALGO');
  const [executionMode, setExecutionMode] = useState<ExecutionModeOption>('AUTO_EXECUTION');
  const [executing, setExecuting] = useState(false);
  const [autoRunning, setAutoRunning] = useState(false);
  const [execFeedback, setExecFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  useEffect(() => {
    const syncPerms = () => {
      try {
        const raw = localStorage.getItem('myalgo_access_permissions');
        if (!raw) {
          setBrokerAllowedIndia(true);
          return;
        }
        const parsed = JSON.parse(raw);
        if (parsed.plan_tier) setPlanTier(parsed.plan_tier);
        const brokers: string[] = Array.isArray(parsed.allowed_brokers) ? parsed.allowed_brokers : [];
        if (
          brokers.length > 0 &&
          !brokers.includes('DHAN') &&
          !brokers.includes('UPSTOX') &&
          !brokers.includes('OPENALGO') &&
          !brokers.includes('ZERODHA') &&
          !brokers.includes('ANGELONE')
        ) {
          setBrokerAllowedIndia(false);
        } else {
          setBrokerAllowedIndia(true);
        }
      } catch {
        setBrokerAllowedIndia(true);
      }
    };
    syncPerms();
    window.addEventListener('myalgo-permissions-updated', syncPerms);
    return () => window.removeEventListener('myalgo-permissions-updated', syncPerms);
  }, []);

  const runCouncil = async (targetSym = symbol, targetTf = timeframe) => {
    setLoading(true);
    setError(null);
    setExecFeedback(null);
    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('myalgo_access_token') || '' : '';
      const res = await fetch('/api/india/council', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'x-access-token': token } : {}),
        },
        body: JSON.stringify({
          symbol: targetSym,
          timeframe: targetTf,
          days: targetTf === '1d' ? 365 : targetTf === '1wk' ? 730 : 20,
          capital,
          riskPerTradePct,
        }),
      });
      const data = await res.json();
      if (!data.success) {
        setError(data.error || 'Failed to run 10-Agent NSE Council');
      } else {
        if (data.planTier) setPlanTier(data.planTier);
        setSnapshot(data.snapshot);
        setOptionChain(data.optionChain);
        setNews(data.news);
        setDecision(data.decision);
        setBestBacktest(data.bestBacktest);
        setCandleSource(data.candleSource || 'Yahoo NSE');
      }
    } catch (err: any) {
      setError(err?.message || 'Network error calling 10-Agent Council');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runCouncil(symbol, timeframe);
  }, []);

  const handleExecuteDecision = async () => {
    if (!decision) return;
    setExecuting(true);
    setExecFeedback(null);
    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('myalgo_access_token') || '' : '';
      const res = await fetch('/api/india/execute', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'x-access-token': token } : {}),
        },
        body: JSON.stringify({
          symbol: decision.symbol,
          action: decision.action,
          entryPrice: decision.entryPrice,
          stopLoss: decision.stopLoss,
          targetPrice: decision.targetPrice1,
          quantity: decision.suggestedQty,
          strategyName: decision.recommendedStrategyName,
          brokerType: brokerChoice,
          executionMode,
          workspaceMode,
          paperTrade: executionMode === 'PAPER',
          vetoedByRiskGuardian: decision.vetoedByRiskGuardian,
          auditId: decision.auditId,
          idempotencyKey: decision.auditId,
        }),
      });
      const data = await res.json();
      if (!data.success) {
        setExecFeedback({ ok: false, msg: data.error || 'Execution rejected' });
      } else {
        setExecFeedback({
          ok: true,
          msg: `${data.isPaper ? 'PAPER' : 'LIVE'} (${data.executionMode} • ${data.workspaceMode} • Tag ${data.algoTag}) via ${data.broker} @ ₹${data.order?.price}${
            data.preFlightNotice ? ` — ${data.preFlightNotice}` : ''
          }`,
        });
      }
    } catch (err: any) {
      setExecFeedback({ ok: false, msg: err?.message || 'Execution error' });
    } finally {
      setExecuting(false);
    }
  };

  const handleRunAutoCycle = async () => {
    setAutoRunning(true);
    setExecFeedback(null);
    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('myalgo_access_token') || '' : '';
      const res = await fetch('/api/india/auto-cycle', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'x-access-token': token } : {}),
        },
        body: JSON.stringify({
          capital,
          riskPerTradePct,
          workspaceMode,
          brokerType: brokerChoice,
          symbols: ['RELIANCE', 'HDFCBANK', 'NIFTY'],
        }),
      });
      const data = await res.json();
      if (!data.success) {
        setExecFeedback({ ok: false, msg: data.error || data.reason || 'Auto-cycle aborted' });
      } else {
        const summary = (data.results || [])
          .map((r: any) => `${r.symbol}: ${r.action} (${r.routedStatus})`)
          .join(' | ');
        setExecFeedback({
          ok: true,
          msg: `Auto-Cycle [${data.workspaceMode} • ₹${(data.capitalInr / 100_000).toFixed(1)}L • ${data.istTime} IST]: ${summary}`,
        });
      }
    } catch (err: any) {
      setExecFeedback({ ok: false, msg: err?.message || 'Auto-cycle error' });
    } finally {
      setAutoRunning(false);
    }
  };

  if (!brokerAllowedIndia) {
    return (
      <div className="p-6 max-w-2xl mx-auto my-12 rounded-xl bg-[#07090f] border border-[#ff3b5c]/50 text-center space-y-3 shadow-2xl">
        <ShieldAlert className="w-10 h-10 text-[#ff3b5c] mx-auto" />
        <h2 className="text-lg font-black text-white">Indian NSE Quant Suite Not Licensed on This Access Code</h2>
        <p className="text-xs text-zinc-300">
          Your current Access Token does not include Indian NSE permissions. Contact Admin to enable Indian NSE Equity & Derivatives modules.
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      {/* Top Terminal Command Bar */}
      <div className="p-5 rounded-xl bg-[#07090f] border border-[#1b2232] space-y-4 shadow-2xl relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-[#2962ff] via-[#ffb020] to-[#00e676]" />

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-0.5 rounded bg-[#2962ff]/15 border border-[#2962ff]/50 text-[#60a5fa] text-[10px] font-mono font-black tracking-wide">
                NSE & BSE INSTITUTIONAL QUANT
              </span>
              <span className="px-2.5 py-0.5 rounded bg-[#ffb020]/15 border border-[#ffb020]/40 text-[#ffb020] text-[10px] font-mono font-bold">
                ZERODHA • UPSTOX • DHAN • ANGEL • OPENALGO
              </span>
              <span className="px-2.5 py-0.5 rounded bg-[#00e676]/15 border border-[#00e676]/40 text-[#00e676] text-[10px] font-mono font-black">
                TIER: {planTier}
              </span>
              {candleSource && <span className="text-[10px] font-mono text-zinc-400">Feed: {candleSource}</span>}
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-white mt-2 flex items-center gap-2.5 tracking-tight">
              <Cpu className="w-6 h-6 text-[#60a5fa]" />
              AI Quant India — 10-Agent Council &amp; Execution Desk
            </h1>
            <p className="text-xs text-zinc-400 mt-0.5">
              10 specialized research, technical, news, options, order-flow, sentiment &amp; deterministic Risk Guardian veto agents.
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              disabled={autoRunning}
              onClick={handleRunAutoCycle}
              className="px-4 py-2.5 rounded-lg bg-[#ffb020]/10 hover:bg-[#ffb020]/20 border border-[#ffb020]/50 text-[#ffb020] font-mono font-black text-xs flex items-center gap-2 disabled:opacity-50 transition-all"
            >
              <Activity className={`w-4 h-4 ${autoRunning ? 'animate-spin' : ''}`} />
              {autoRunning ? 'RUNNING AUTO-CYCLE...' : 'AUTO-CYCLE (EQ + F&O)'}
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => runCouncil(symbol, timeframe)}
              className="px-5 py-2.5 rounded-lg bg-[#2962ff] hover:bg-blue-500 text-white font-mono font-black text-xs flex items-center gap-2 shadow-[0_0_24px_rgba(41,98,255,0.45)] disabled:opacity-50 transition-all"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              {loading ? 'ANALYZING 10 AGENTS...' : 'RUN 10-AGENT COUNCIL'}
            </button>
          </div>
        </div>

        {/* Live NSE + BSE Quote Matrix */}
        {snapshot && snapshot.quotes.length > 0 && (
          <div className="pt-3 border-t border-[#1b2232] space-y-2">
            <div className="flex items-center justify-between text-[11px] font-mono text-zinc-400">
              <span className="font-bold tracking-wider text-zinc-300">LIVE NSE &amp; BSE TAPE</span>
              <span>
                Breadth: <strong className="text-[#00e676]">{snapshot.advances} ADV</strong> /{' '}
                <strong className="text-[#ff3b5c]">{snapshot.declines} DEC</strong>{' '}
                <span className="text-[#ffb020]">({snapshot.breadthPct}% Bullish)</span>
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
              {snapshot.quotes.slice(0, 8).map((q) => {
                const up = q.change >= 0;
                const active = symbol === q.symbol;
                return (
                  <button
                    key={q.symbol}
                    type="button"
                    onClick={() => {
                      const next = q.symbol === 'INDIAVIX' ? 'NIFTY' : q.symbol;
                      setSymbol(next);
                      if (q.symbol !== 'INDIAVIX') runCouncil(next, timeframe);
                    }}
                    className={`p-2.5 rounded-lg border text-left transition-all relative overflow-hidden ${
                      active
                        ? 'bg-[#0f172a] border-[#2962ff] shadow-[0_0_16px_-4px_rgba(41,98,255,0.55)]'
                        : 'bg-[#030508] border-[#1b2232] hover:border-[#2a3650]'
                    }`}
                  >
                    <div
                      className={`absolute left-0 top-0 bottom-0 w-[3px] ${
                        up ? 'bg-[#00e676]' : 'bg-[#ff3b5c]'
                      }`}
                    />
                    <div className="flex items-center justify-between text-[10px] font-mono pl-1">
                      <span className="font-black text-zinc-200">{q.symbol}</span>
                      <span className={`font-bold ${up ? 'text-[#00e676]' : 'text-[#ff3b5c]'}`}>
                        {up ? '+' : ''}
                        {q.changePct}%
                      </span>
                    </div>
                    <div className="text-xs font-black font-mono text-white mt-0.5 pl-1">
                      {q.symbol === 'INDIAVIX' ? q.price.toFixed(2) : `₹${q.price.toLocaleString('en-IN')}`}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Symbol, Timeframes (1m -> 1wk), Capital & Risk */}
        <div className="pt-2 border-t border-[#161c2a] flex flex-wrap items-center gap-3 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-zinc-400 font-mono font-bold text-[11px]">SYMBOL:</span>
            <select
              value={symbol}
              onChange={(e) => {
                setSymbol(e.target.value);
                runCouncil(e.target.value, timeframe);
              }}
              className="px-3 py-1.5 rounded-lg bg-[#030508] border border-[#222c42] text-white font-mono font-black focus:border-[#2962ff] focus:outline-none"
            >
              {WATCH_SYMBOLS.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1 flex-wrap bg-[#030508] p-1 rounded-lg border border-[#1b2232]">
            {SUPPORTED_TFS.map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => {
                  setTimeframe(tf);
                  runCouncil(symbol, tf);
                }}
                className={`px-2.5 py-1 rounded font-mono font-bold text-[11px] transition-all ${
                  timeframe === tf
                    ? 'bg-[#2962ff] text-white shadow-[0_0_12px_rgba(41,98,255,0.5)]'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-zinc-400 font-mono font-bold text-[11px]">CAPITAL:</span>
            {[100_000, 250_000, 500_000].map((amt) => (
              <button
                key={amt}
                type="button"
                onClick={() => setCapital(amt)}
                className={`px-2.5 py-1 rounded-lg font-mono font-bold border text-[11px] transition-all ${
                  capital === amt
                    ? 'bg-[#ffb020]/20 text-[#ffb020] border-[#ffb020]'
                    : 'bg-[#030508] text-zinc-400 border-[#1b2232] hover:text-white'
                }`}
              >
                ₹{(amt / 100_000).toFixed(amt === 250_000 ? 1 : 0)}L
              </button>
            ))}
            <input
              type="number"
              min={50000}
              step={50000}
              value={capital}
              onChange={(e) => setCapital(Number(e.target.value))}
              className="w-24 px-2 py-1 rounded-lg bg-[#030508] border border-[#222c42] text-white font-mono focus:border-[#2962ff] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2">
            <span className="text-zinc-400 font-mono font-bold text-[11px]">MODE:</span>
            <select
              value={workspaceMode}
              onChange={(e) => setWorkspaceMode(e.target.value as WorkspaceModeOption)}
              className="px-2.5 py-1 rounded-lg bg-[#030508] border border-[#222c42] text-[#ffb020] font-mono font-bold focus:outline-none"
            >
              <option value="PERSONAL_PROP">Personal Prop (Eq + F&amp;O)</option>
              <option value="SAAS_TENANT">Commercial SaaS Tenant</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-zinc-400 font-mono font-bold text-[11px]">RISK %:</span>
            <input
              type="number"
              min={0.1}
              max={2.5}
              step={0.1}
              value={riskPerTradePct}
              onChange={(e) => setRiskPerTradePct(Number(e.target.value))}
              className="w-16 px-2 py-1 rounded-lg bg-[#030508] border border-[#222c42] text-white font-mono focus:border-[#2962ff] focus:outline-none"
            />
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-[#ff3b5c]/10 border border-[#ff3b5c]/50 text-xs font-mono text-rose-300">{error}</div>
      )}

      {/* Pro Workspace Module Tabs */}
      <div className="flex items-center gap-2 flex-wrap border-b border-[#1b2232] pb-3">
        {[
          { id: 'COUNCIL' as TabKey, label: '10-Agent AI War Room', icon: Bot },
          { id: 'OPTIONS' as TabKey, label: 'Options Chain & Greeks', icon: Layers },
          { id: 'NEWS' as TabKey, label: `Live News Wire (${news?.items.length ?? 0})`, icon: Newspaper },
          { id: 'BACKTEST' as TabKey, label: 'Walk-Forward & Monte Carlo', icon: TrendingUp },
          { id: 'COMPLIANCE' as TabKey, label: 'SEBI & SaaS Licensing', icon: Scale },
        ].map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-4 py-2 rounded-lg text-xs font-mono font-bold flex items-center gap-2 border transition-all ${
                active
                  ? 'bg-[#2962ff] text-white border-blue-400 shadow-[0_0_20px_rgba(41,98,255,0.45)]'
                  : 'bg-[#07090f] text-zinc-400 border-[#1b2232] hover:border-[#2c3852] hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {loading && !decision ? (
        <div className="p-12 rounded-xl bg-[#07090f] border border-[#1b2232] flex flex-col items-center justify-center gap-3 text-zinc-400">
          <Activity className="w-8 h-8 animate-spin text-[#2962ff]" />
          <p className="text-xs font-mono text-zinc-300">
            ORCHESTRATING 10 AGENTS ACROSS NSE/BSE CANDLES, OPTION CHAIN, RSS WIRE &amp; QUANT MODELS...
          </p>
        </div>
      ) : (
        <>
          {activeTab === 'COUNCIL' && decision && (
            <AgentCouncilPanel
              decision={decision}
              planTier={planTier}
              workspaceMode={workspaceMode}
              executing={executing}
              execFeedback={execFeedback}
              brokerChoice={brokerChoice}
              executionMode={executionMode}
              onBrokerChoiceChange={setBrokerChoice}
              onExecutionModeChange={setExecutionMode}
              onExecutePaperDecision={handleExecuteDecision}
            />
          )}

          {activeTab === 'OPTIONS' && optionChain && (
            <OptionsChainPanel
              chain={optionChain}
              onSelectSymbol={(ocSym) => {
                setSymbol(ocSym);
                runCouncil(ocSym, timeframe);
              }}
            />
          )}

          {activeTab === 'NEWS' && news && <NewsIntelligencePanel news={news} />}

          {activeTab === 'BACKTEST' && (
            <NseBacktestPanel defaultSymbol={symbol} planTier={planTier} initialResult={bestBacktest} />
          )}

          {activeTab === 'COMPLIANCE' && <IndiaCompliancePanel currentPlanTier={planTier} />}
        </>
      )}

      <RegulatoryDisclaimer />
    </div>
  );
}
