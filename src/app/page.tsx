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
      <div className="p-6 max-w-2xl mx-auto my-12 rounded-2xl bg-slate-900 border border-rose-500/40 text-center space-y-3">
        <ShieldAlert className="w-10 h-10 text-rose-400 mx-auto" />
        <h2 className="text-lg font-black text-white">Indian NSE Quant Suite Not Licensed on This Access Code</h2>
        <p className="text-xs text-slate-300">
          Your current Access Token does not include Indian NSE permissions. Contact Admin to enable Indian NSE Equity & Derivatives modules.
        </p>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 max-w-[1600px] mx-auto space-y-5">
      {/* Top Hero & Controls */}
      <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-4 shadow-xl">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[10px] font-mono font-bold">
                NSE & BSE INSTITUTIONAL QUANT
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/40 text-cyan-300 text-[10px] font-mono font-bold">
                ZERODHA • UPSTOX • DHAN • ANGEL • OPENALGO
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] font-mono font-bold">
                TIER: {planTier}
              </span>
              {candleSource && <span className="text-[10px] font-mono text-slate-400">Feed: {candleSource}</span>}
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-white mt-1.5 flex items-center gap-2">
              <Cpu className="w-6 h-6 text-cyan-400" />
              AI Quant India — 10-Agent Council & Institutional Research Desk
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              10 specialized research, technical, news, options, volume, sentiment & deterministic veto agents collaborating over weighted evidence.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              disabled={autoRunning}
              onClick={handleRunAutoCycle}
              className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-cyan-500/40 text-cyan-300 font-black text-xs flex items-center gap-2 disabled:opacity-50"
            >
              <Activity className={`w-4 h-4 ${autoRunning ? 'animate-spin' : ''}`} />
              {autoRunning ? 'Running Auto-Cycle...' : 'Run Auto-Cycle (Eq + F&O)'}
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => runCouncil(symbol, timeframe)}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 text-slate-950 font-black text-xs flex items-center gap-2 shadow-lg shadow-cyan-500/20 disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              {loading ? 'Analyzing 10 Agents...' : 'Run 10-Agent Council'}
            </button>
          </div>
        </div>

        {/* Live NSE + BSE Watchlist Strip */}
        {snapshot && snapshot.quotes.length > 0 && (
          <div className="pt-3 border-t border-slate-800 space-y-2">
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
              <span>LIVE NSE & BSE SNAPSHOT</span>
              <span>
                Bluechips: <strong className="text-emerald-400">{snapshot.advances} Adv</strong> /{' '}
                <strong className="text-rose-400">{snapshot.declines} Dec</strong> ({snapshot.breadthPct}% Bullish)
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
              {snapshot.quotes.slice(0, 8).map((q) => (
                <button
                  key={q.symbol}
                  type="button"
                  onClick={() => {
                    const next = q.symbol === 'INDIAVIX' ? 'NIFTY' : q.symbol;
                    setSymbol(next);
                    if (q.symbol !== 'INDIAVIX') runCouncil(next, timeframe);
                  }}
                  className={`p-2.5 rounded-xl border text-left transition-all ${
                    symbol === q.symbol
                      ? 'bg-cyan-500/15 border-cyan-500/60'
                      : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px] font-mono">
                    <span className="font-bold text-slate-300">{q.symbol}</span>
                    <span className={q.change >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                      {q.change >= 0 ? '+' : ''}
                      {q.changePct}%
                    </span>
                  </div>
                  <div className="text-xs font-black font-mono text-white mt-0.5">
                    {q.symbol === 'INDIAVIX' ? q.price.toFixed(2) : `₹${q.price.toLocaleString('en-IN')}`}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Symbol, Timeframes (1m -> 1wk), Capital & Risk */}
        <div className="pt-2 flex flex-wrap items-center gap-3 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-slate-400 font-bold">Ticker:</span>
            <select
              value={symbol}
              onChange={(e) => {
                setSymbol(e.target.value);
                runCouncil(e.target.value, timeframe);
              }}
              className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono font-bold"
            >
              {WATCH_SYMBOLS.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1 flex-wrap">
            <span className="text-slate-400 font-bold mr-1">Timeframe:</span>
            {SUPPORTED_TFS.map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => {
                  setTimeframe(tf);
                  runCouncil(symbol, tf);
                }}
                className={`px-2 py-1 rounded-lg font-mono font-bold border ${
                  timeframe === tf
                    ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500'
                    : 'bg-slate-950 text-slate-400 border-slate-800'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-slate-400 font-bold">Capital (₹1–5L):</span>
            {[100_000, 250_000, 500_000].map((amt) => (
              <button
                key={amt}
                type="button"
                onClick={() => setCapital(amt)}
                className={`px-2 py-1 rounded-lg font-mono font-bold border ${
                  capital === amt
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500'
                    : 'bg-slate-950 text-slate-400 border-slate-800'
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
              className="w-24 px-2 py-1 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
            />
          </div>

          <div className="flex items-center gap-2">
            <span className="text-slate-400 font-bold">Workspace:</span>
            <select
              value={workspaceMode}
              onChange={(e) => setWorkspaceMode(e.target.value as WorkspaceModeOption)}
              className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-amber-300 font-bold"
            >
              <option value="PERSONAL_PROP">Personal Prop (Eq + F&O)</option>
              <option value="SAAS_TENANT">Commercial SaaS Tenant</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-slate-400 font-bold">Risk (%):</span>
            <input
              type="number"
              min={0.1}
              max={2.5}
              step={0.1}
              value={riskPerTradePct}
              onChange={(e) => setRiskPerTradePct(Number(e.target.value))}
              className="w-16 px-2 py-1 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
            />
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/40 text-xs font-mono text-rose-300">{error}</div>
      )}

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 flex-wrap border-b border-slate-800 pb-3">
        {[
          { id: 'COUNCIL' as TabKey, label: '10-Agent AI War Room', icon: Bot },
          { id: 'OPTIONS' as TabKey, label: 'Options Intelligence & Greeks', icon: Layers },
          { id: 'NEWS' as TabKey, label: `Live News & Macro (${news?.items.length ?? 0})`, icon: Newspaper },
          { id: 'BACKTEST' as TabKey, label: 'Quant Lab (Walk-Forward & Monte Carlo)', icon: TrendingUp },
          { id: 'COMPLIANCE' as TabKey, label: 'SEBI Compliance & SaaS Tiers', icon: Scale },
        ].map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 border transition-all ${
                active
                  ? 'bg-cyan-500 text-slate-950 border-cyan-400 shadow-lg shadow-cyan-500/20'
                  : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-700 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {loading && !decision ? (
        <div className="p-12 rounded-2xl bg-slate-900 border border-slate-800 flex flex-col items-center justify-center gap-3 text-slate-400">
          <Activity className="w-8 h-8 animate-pulse text-cyan-400" />
          <p className="text-xs font-mono">
            Orchestrating 10 Agents across NSE/BSE Candles, Live Option Chain Feeds, RBI/Market RSS Wire & Walk-Forward Quant Models...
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
