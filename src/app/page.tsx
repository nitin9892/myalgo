'use client';

import { useState, useEffect, useRef } from 'react';
import { 
  Play, 
  TrendingUp, 
  TrendingDown, 
  CheckCircle2, 
  AlertTriangle, 
  ArrowUpRight, 
  ArrowDownRight,
  RefreshCw,
  Zap,
  Sliders,
  ShieldCheck,
  ShieldAlert,
  Wallet,
  Clock,
  XOctagon,
  AlertOctagon,
  ArrowRight,
  Send,
  X,
  Check,
  Power,
  Rocket,
  Activity,
  Key,
  Coins,
  BarChart3,
  Radio,
  Cpu,
  Layers,
  Sparkles,
  Sun,
  Moon,
  LogOut,
  PlayCircle
} from 'lucide-react';
import Link from 'next/link';
import { useModal } from '@/context/ModalContext';
import { useTheme } from '@/context/ThemeContext';
import { LiveChartViewer } from '@/components/LiveChartViewer';

function formatDisplayBalance(brokerData: any): string {
  if (!brokerData) return 'Connected (Live)';
  const raw = brokerData.balanceDisplay || '';
  if (!raw) {
    if (brokerData.balance !== undefined) {
      return `₹${Number(brokerData.balance).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${brokerData.currency || 'INR'}`;
    }
    return 'Connected (Live)';
  }
  // Convert any existing REF_USD or USD display into INR (Delta India fixed conversion: 1 REF_USD = ₹85)
  if (raw.toUpperCase().includes('REF') || (raw.toUpperCase().includes('USD') && !raw.toUpperCase().includes('INR'))) {
    const match = raw.match(/[\d,.]+/);
    if (match) {
      const num = parseFloat(match[0].replace(/,/g, ''));
      if (!isNaN(num)) {
        const inrVal = num * 85;
        return `₹${inrVal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} INR`;
      }
    }
  }
  return raw;
}

export default function DashboardPage() {
  const { showConfirm, showAlert } = useModal();
  const { theme, toggleTheme } = useTheme();

  const handleSignOut = async () => {
    const confirmed = await showConfirm({
      title: 'Sign Out / Switch Access Code',
      message: 'Are you sure you want to sign out? You will be prompted to enter an access code to re-open the terminal.',
      type: 'warning',
      confirmText: 'Sign Out',
    });
    if (!confirmed) return;

    localStorage.removeItem('myalgo_access_token');
    localStorage.removeItem('myalgo_access_permissions');
    document.cookie = 'myalgo_access_token=; Path=/; Expires=Thu, 01 Jan 1970 00:00:01 GMT;';
    window.location.reload();
  };

  const [isRunningCycle, setIsRunningCycle] = useState(false);
  const [cycleResult, setCycleResult] = useState<any>(null);
  const [lastUpdated, setLastUpdated] = useState<string>('');
  const [squaringOffId, setSquaringOffId] = useState<string | null>(null);
  const hasHydratedConfig = useRef(false);

  const getRawToken = () => {
    if (typeof window === 'undefined') return '';
    return localStorage.getItem('myalgo_access_token') || '';
  };

  const getAuthHeaders = (json: boolean = false): Record<string, string> => {
    const h: Record<string, string> = { 'x-access-token': getRawToken() };
    if (json) h['Content-Type'] = 'application/json';
    return h;
  };

  // Live Stats State (100% Real from Supabase & Broker)
  const [stats, setStats] = useState({
    todayPnl: 0,
    winRate: 0,
    totalClosedToday: 0,
    openCount: 0,
  });

  const [activeStrategyInfo, setActiveStrategyInfo] = useState<{ name: string; symbols: string[] }>({
    name: 'Strategy C',
    symbols: ['BTC', 'ETH', 'SOL', 'XRP'],
  });

  const [activePositions, setActivePositions] = useState<any[]>([]);
  const [recentTrades, setRecentTrades] = useState<any[]>([]);
  const [killSwitchActive, setKillSwitchActive] = useState(false);
  const [killSwitchReason, setKillSwitchReason] = useState<string | null>(null);
  const [connectedBrokers, setConnectedBrokers] = useState<Record<string, any>>({});
  const [isSyncingBalance, setIsSyncingBalance] = useState(false);
  const [lastBalanceSyncTime, setLastBalanceSyncTime] = useState<string>('');

  // Master Algo ON / OFF Switch State
  const [algoActive, setAlgoActive] = useState<boolean>(true);
  const [isTogglingAlgo, setIsTogglingAlgo] = useState(false);

  // 4-Step Launch & Workflow Wizard State
  const [selectedBroker, setSelectedBroker] = useState<'DELTA' | 'DHAN' | 'METATRADER'>('DELTA');
  const [selectedStrategy, setSelectedStrategy] = useState<'Strategy B' | 'Strategy C' | 'Strategy A'>('Strategy C');
  const [selectedTimeframe, setSelectedTimeframe] = useState<'1m' | '3m' | '5m' | '10m' | '15m' | '1h'>('5m');
  const [selectedSymbols, setSelectedSymbols] = useState<string[]>(['BTC', 'ETH', 'SOL', 'XRP']);
  const [allocatedCapital, setAllocatedCapital] = useState<number>(100000);
  const [riskPerTrade, setRiskPerTrade] = useState<number>(2);
  const [leverageMode, setLeverageMode] = useState<'DYNAMIC' | 'MANUAL'>('DYNAMIC');
  const [selectedLeverage, setSelectedLeverage] = useState<number>(5);
  const [maxTradesDay, setMaxTradesDay] = useState<number>(5);
  const [maxDrawdownPct, setMaxDrawdownPct] = useState<number>(10);
  const [isLaunchingAlgo, setIsLaunchingAlgo] = useState(false);
  const [showQuickConnectBroker, setShowQuickConnectBroker] = useState(false);
  const [accessPermissions, setAccessPermissions] = useState<{
    allowed_brokers?: string[];
    allowed_strategies?: string[];
    allowed_timeframes?: string[];
    commission_rate?: number;
    label?: string;
  } | null>(null);

  // Compute Smart Auto Leverage based on strategy average SL and riskPerTrade
  const getSmartAutoLeverage = (risk = riskPerTrade, strat = selectedStrategy) => {
    let avgSlPct = 0.4; // 0.4% for Strategy B scalping
    if (strat === 'Strategy C') avgSlPct = 0.6;
    if (strat === 'Strategy A') avgSlPct = 1.2;
    const raw = Math.ceil(risk / avgSlPct);
    return Math.min(25, Math.max(1, raw));
  };

  useEffect(() => {
    if (leverageMode === 'DYNAMIC') {
      setSelectedLeverage(getSmartAutoLeverage());
    }
  }, [riskPerTrade, selectedStrategy, leverageMode]);

  // Quick credentials input for modal
  const [quickCreds, setQuickCreds] = useState<Record<string, string>>({
    clientId: '',
    accessToken: '',
    apiKey: '',
    apiSecret: '',
  });
  const [connectingBroker, setConnectingBroker] = useState(false);
  const [liveClock, setLiveClock] = useState<string>('');

  useEffect(() => {
    const updateTime = () => {
      setLiveClock(new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' }));
    };
    updateTime();
    const timer = setInterval(updateTime, 1000);
    return () => clearInterval(timer);
  }, []);

  // Load Granular License Permissions (Decided by Access Code)
  const applyPermissions = () => {
    try {
      const saved = localStorage.getItem('myalgo_access_permissions');
      if (saved) {
        const parsed = JSON.parse(saved);
        setAccessPermissions(parsed);

        if (parsed.allowed_brokers && parsed.allowed_brokers.length > 0) {
          const mapped = parsed.allowed_brokers.map((b: string) => (b === 'MT5' ? 'METATRADER' : b));
          setSelectedBroker((curr) => {
            if (mapped.includes(curr)) return curr;
            const firstAllowed = mapped[0] as 'DELTA' | 'DHAN' | 'METATRADER';
            if (firstAllowed === 'DHAN') {
              setSelectedSymbols(['NIFTY', 'BANKNIFTY', 'RELIANCE', 'HDFCBANK']);
            } else if (firstAllowed === 'DELTA') {
              setSelectedSymbols(['BTC', 'ETH', 'SOL', 'XRP']);
            } else {
              setSelectedSymbols(['EURUSD', 'XAUUSD', 'NAS100']);
            }
            return firstAllowed;
          });
        }

        if (parsed.allowed_strategies && parsed.allowed_strategies.length > 0) {
          setSelectedStrategy((curr) => (parsed.allowed_strategies.includes(curr) ? curr : parsed.allowed_strategies[0]));
        }

        if (parsed.allowed_timeframes && parsed.allowed_timeframes.length > 0) {
          setSelectedTimeframe((curr) => (parsed.allowed_timeframes.includes(curr) ? curr : parsed.allowed_timeframes[0]));
        }
      }
    } catch {}
  };

  useEffect(() => {
    applyPermissions();
    const handler = () => applyPermissions();
    window.addEventListener('myalgo-permissions-updated', handler);
    return () => window.removeEventListener('myalgo-permissions-updated', handler);
  }, []);

  const getUserTokenClean = () => {
    if (typeof window === 'undefined') return 'DEFAULT_TRADER';
    const raw = localStorage.getItem('myalgo_access_token') || 'DEFAULT_TRADER';
    return raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '_');
  };

  const getCredsStorageKey = () => `myalgo_broker_creds_${getUserTokenClean()}`;
  const getStatusStorageKey = () => `myalgo_broker_status_${getUserTokenClean()}`;

  // Live real-time balance auto-sync from broker API
  const syncLiveBrokerBalance = async () => {
    try {
      const token = getUserTokenClean();
      const savedCreds = localStorage.getItem(getCredsStorageKey());
      const savedStatus = localStorage.getItem(getStatusStorageKey());
      if (!savedCreds || !savedStatus) return;

      const creds = JSON.parse(savedCreds);
      const statusObj = JSON.parse(savedStatus);

      // Find active/connected broker
      const activeEntry = Object.entries(statusObj).find(([_, stat]: [string, any]) => stat?.success);
      if (!activeEntry) return;

      const [activeBroker] = activeEntry;
      const brokerCreds = creds[activeBroker];
      if (!brokerCreds) return;

      setIsSyncingBalance(true);
      const res = await fetch('/api/brokers/sync', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'x-access-token': token,
        },
        body: JSON.stringify({ broker: activeBroker, credentials: brokerCreds, userId: token }),
      });

      const data = await res.json();
      if (data.success) {
        const updatedStatus = {
          ...statusObj,
          [activeBroker]: {
            ...statusObj[activeBroker],
            success: true,
            balance: data.balance,
            currency: data.currency,
            balanceDisplay: data.balanceDisplay,
            accountStatus: 'CONNECTED',
            lastSynced: data.syncedAt,
          },
        };
        localStorage.setItem(getStatusStorageKey(), JSON.stringify(updatedStatus));
        setConnectedBrokers(updatedStatus);
        setLastBalanceSyncTime(new Date().toLocaleTimeString());
      }
    } catch (e) {
      console.warn('Auto balance sync error:', e);
    } finally {
      setIsSyncingBalance(false);
    }
  };

  const fetchDashboardData = async () => {
    try {
      const tokClean = getUserTokenClean();
      const killKey = `myalgo_kill_switch_${tokClean}`;
      const localKill = localStorage.getItem(killKey) || localStorage.getItem('myalgo_kill_switch');
      if (localKill) {
        try {
          const parsed = JSON.parse(localKill);
          if (parsed.active) {
            setKillSwitchActive(true);
            setKillSwitchReason(parsed.reason || 'Emergency Kill Switch engaged');
          }
        } catch {}
      }

      // 2. Fetch live user-scoped trades & stats
      const tradesRes = await fetch('/api/trades', { headers: getAuthHeaders() });
      const tradesData = await tradesRes.json();
      if (tradesData.success) {
        setActivePositions(tradesData.openPositions || []);
        setRecentTrades(tradesData.recentTrades || []);
        if (tradesData.stats) {
          setStats({
            todayPnl: tradesData.stats.todayPnl,
            winRate: tradesData.stats.winRate,
            totalClosedToday: tradesData.stats.totalClosedToday,
            openCount: tradesData.stats.openCount,
          });
        }
      }

      // 3. Fetch active user strategy & hydrate controls on first load
      const stratRes = await fetch('/api/strategies', { headers: getAuthHeaders() });
      const stratData = await stratRes.json();
      if (stratData.success && stratData.strategy) {
        const s = stratData.strategy;
        const params = s.parameters || s.params || {};
        if (s.is_active !== undefined) {
          setAlgoActive(Boolean(s.is_active));
        }
        const syms = params.symbols
          ? params.symbols.map((x: string) => x.replace('USD', ''))
          : (s.symbol ? s.symbol.split(',').map((x: string) => x.trim().replace('USD', '')) : ['BTC', 'ETH', 'SOL', 'XRP']);
        setActiveStrategyInfo({
          name: s.name || 'Strategy C',
          symbols: syms,
        });

        if (!hasHydratedConfig.current) {
          hasHydratedConfig.current = true;
          if (s.broker_name) setSelectedBroker(s.broker_name);
          if (s.name) setSelectedStrategy(s.name);
          if (s.timeframe) setSelectedTimeframe(s.timeframe);
          if (syms.length > 0) setSelectedSymbols(syms);
          if (params.per_trade_risk_pct) setRiskPerTrade(Number(params.per_trade_risk_pct));
          if (params.daily_loss_pct) setMaxDrawdownPct(Number(params.daily_loss_pct));
          if (params.max_trades_per_day) setMaxTradesDay(Number(params.max_trades_per_day));
          if (params.leverage_mode) setLeverageMode(params.leverage_mode === 'DYNAMIC' ? 'DYNAMIC' : 'MANUAL');
          if (params.leverage) setSelectedLeverage(Number(params.leverage));
        }
      }

      // 4. Fetch user-scoped risk & kill switch status from API
      const riskRes = await fetch('/api/risk', { headers: getAuthHeaders() });
      const riskData = await riskRes.json();
      if (riskData) {
        if (riskData.config?.maxDailyLossPct && !hasHydratedConfig.current) {
          setMaxDrawdownPct(Number(riskData.config.maxDailyLossPct));
        }
        const isServerActive = !!(riskData.isKillSwitchActive || riskData.config?.killSwitchActive);
        if (isServerActive) {
          setKillSwitchActive(true);
          setKillSwitchReason(riskData.killSwitchReason || 'Emergency Kill Switch engaged');
        } else {
          if (localKill) {
            try {
              const parsed = JSON.parse(localKill);
              if (parsed.reason?.toLowerCase().includes('daily loss')) {
                localStorage.removeItem(killKey);
                localStorage.removeItem('myalgo_kill_switch');
              }
            } catch {}
          }
          const freshLocal = localStorage.getItem(killKey) || localStorage.getItem('myalgo_kill_switch');
          if (!freshLocal) {
            setKillSwitchActive(false);
            setKillSwitchReason(null);
          }
        }
      }

      // 5. Read connected brokers from user-scoped storage & backend sync
      const savedBrokerStatus = localStorage.getItem(getStatusStorageKey());
      if (savedBrokerStatus) {
        setConnectedBrokers(JSON.parse(savedBrokerStatus));
      } else {
        try {
          const syncRes = await fetch('/api/brokers/sync', {
            headers: getAuthHeaders(),
          });
          const syncData = await syncRes.json();
          if (syncData.success && syncData.status) {
            setConnectedBrokers(syncData.status);
            try { localStorage.setItem(getStatusStorageKey(), JSON.stringify(syncData.status)); } catch {}
          }
        } catch {}
      }

      setLastUpdated(new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' }));
    } catch (err) {
      console.error('Failed to sync dashboard data:', err);
    }
  };

  useEffect(() => {
    fetchDashboardData();
    syncLiveBrokerBalance();

    const interval = setInterval(fetchDashboardData, 4000);
    // Background live broker balance auto-sync every 12 seconds
    const balanceInterval = setInterval(syncLiveBrokerBalance, 12000);

    return () => {
      clearInterval(interval);
      clearInterval(balanceInterval);
    };
  }, []);

  // Trigger one trade cycle manually
  const triggerCycleNow = async () => {
    setIsRunningCycle(true);
    try {
      const res = await fetch('/api/cron/trade-cycle', { headers: getAuthHeaders() });
      const data = await res.json();
      setCycleResult(data);
      await fetchDashboardData();
      await syncLiveBrokerBalance();
    } catch (err: any) {
      setCycleResult({ error: err.message });
    } finally {
      setIsRunningCycle(false);
    }
  };

  // Master Algo ON / OFF Switch Handler
  const handleToggleAlgoSwitch = async () => {
    const nextState = !algoActive;
    setIsTogglingAlgo(true);
    try {
      const res = await fetch('/api/strategies', {
        method: 'PATCH',
        headers: getAuthHeaders(true),
        body: JSON.stringify({ is_active: nextState }),
      });
      const data = await res.json();
      if (data.success) {
        setAlgoActive(data.is_active);
      }
      await fetchDashboardData();
    } catch (err) {
      console.error('Failed to toggle master algo switch:', err);
    } finally {
      setIsTogglingAlgo(false);
    }
  };

  // Emergency Kill Switch trigger from Dashboard
  const handleTriggerKillSwitch = async () => {
    const confirmed = await showConfirm({
      title: 'EMERGENCY KILL SWITCH',
      message: 'Immediately close all your open trades, square off active positions, and freeze your trading engine?',
      type: 'danger',
      confirmText: 'TRIGGER KILL SWITCH',
    });
    if (!confirmed) return;

    const reason = 'Manual emergency kill switch triggered from Dashboard';
    const tokClean = getUserTokenClean();
    try {
      localStorage.setItem(`myalgo_kill_switch_${tokClean}`, JSON.stringify({ active: true, reason, timestamp: Date.now() }));
      window.dispatchEvent(new Event('storage'));
    } catch {}
    setKillSwitchActive(true);
    setKillSwitchReason(reason);
    try {
      await fetch('/api/risk', {
        method: 'POST',
        headers: getAuthHeaders(true),
        body: JSON.stringify({ triggerEmergencyKill: true }),
      });
      await showAlert({
        title: 'Kill Switch Activated',
        message: 'All positions squared off & trading halted immediately.',
        type: 'danger',
      });
      await fetchDashboardData();
    } catch {}
  };

  // Emergency Kill Switch reset from Dashboard
  const handleResetKillSwitch = async () => {
    const confirmed = await showConfirm({
      title: 'Disarm Kill Switch',
      message: 'Are you sure you want to disarm the Kill Switch and resume normal trading?',
      type: 'warning',
      confirmText: 'Disarm Kill Switch',
    });
    if (!confirmed) return;

    const tokClean = getUserTokenClean();
    try {
      localStorage.removeItem(`myalgo_kill_switch_${tokClean}`);
      localStorage.removeItem('myalgo_kill_switch');
      window.dispatchEvent(new Event('storage'));
    } catch {}
    setKillSwitchActive(false);
    setKillSwitchReason(null);
    try {
      await fetch('/api/risk', {
        method: 'POST',
        headers: getAuthHeaders(true),
        body: JSON.stringify({ resetKillSwitch: true }),
      });
      await showAlert({
        title: 'Kill Switch Disarmed',
        message: 'Normal algorithmic trading has been resumed.',
        type: 'success',
      });
      await fetchDashboardData();
    } catch {}
  };

  // Emergency Square Off single position
  const handleSquareOff = async (pos: any) => {
    const confirmed = await showConfirm({
      title: 'Confirm Square Off',
      message: `Are you sure you want to Square Off position ${pos.side} ${pos.quantity} ${pos.symbol}?`,
      type: 'danger',
      confirmText: 'Square Off Position',
    });
    if (!confirmed) return;

    setSquaringOffId(pos.id);
    try {
      const savedCreds = localStorage.getItem(getCredsStorageKey());
      const creds = savedCreds ? JSON.parse(savedCreds) : {};

      const res = await fetch('/api/trades', {
        method: 'POST',
        headers: getAuthHeaders(true),
        body: JSON.stringify({
          action: 'SQUARE_OFF',
          tradeId: pos.id,
          broker: pos.broker_name || pos.broker,
          symbol: pos.symbol,
          side: pos.side,
          quantity: pos.quantity,
          exitPrice: pos.current_price || pos.entry_price || 0,
          credentials: creds[pos.broker_name || pos.broker],
        }),
      });

      const data = await res.json();
      await showAlert({
        title: data.success ? 'Position Squared Off' : 'Notice',
        message: data.message || 'Position squared off!',
        type: data.success ? 'success' : 'warning',
      });
      await fetchDashboardData();
      await syncLiveBrokerBalance();
    } catch (err: any) {
      await showAlert({
        title: 'Square-off Failed',
        message: `Square-off failed: ${err.message}`,
        type: 'danger',
      });
    } finally {
      setSquaringOffId(null);
    }
  };

  // Find active single broker
  const connectedEntry = Object.entries(connectedBrokers).find(([_, stat]) => stat?.success);
  const activeBrokerId = connectedEntry ? connectedEntry[0] : null;
  const activeBrokerData = connectedEntry ? connectedEntry[1] : null;

  const handleLaunchAlgo = async () => {
    const savedStatus = localStorage.getItem(getStatusStorageKey());
    const statusObj = savedStatus ? JSON.parse(savedStatus) : {};
    const isConnected = !!statusObj[selectedBroker]?.success;

    if (!isConnected) {
      const confirmOpen = await showConfirm({
        title: `${selectedBroker} Broker Not Connected`,
        message: `${selectedBroker} credentials need to be verified before running live trades. Would you like to enter credentials and connect now?`,
        type: 'warning',
        confirmText: 'Connect Now',
      });
      if (confirmOpen) {
        setShowQuickConnectBroker(true);
      }
      return;
    }

    setIsLaunchingAlgo(true);
    try {
      await fetch('/api/risk', {
        method: 'POST',
        headers: getAuthHeaders(true),
        body: JSON.stringify({
          maxDailyLossPct: maxDrawdownPct,
          perTradeRiskPct: riskPerTrade,
          maxOpenTrades: maxTradesDay,
          autoSyncWallet: true,
        }),
      });

      const res = await fetch('/api/strategies', {
        method: 'POST',
        headers: getAuthHeaders(true),
        body: JSON.stringify({
          name: selectedStrategy,
          broker_name: selectedBroker,
          symbols: selectedSymbols.map((s) => (selectedBroker === 'DELTA' && !s.endsWith('USD') ? `${s}USD` : s)),
          timeframe: selectedTimeframe,
          dailyLossPct: maxDrawdownPct,
          perTradeRiskPct: riskPerTrade,
          maxTradesPerDay: maxTradesDay,
          maxOpenTrades: maxTradesDay,
          leverageMode,
          leverage: selectedLeverage,
          risk_reward_ratio: selectedStrategy === 'Strategy B' ? 3.5 : 3,
          is_active: true,
        }),
      });
      const stratJson = await res.json();
      if (!stratJson.success) {
        throw new Error(stratJson.error || 'Failed to save strategy configuration');
      }

      setAlgoActive(true);
      await triggerCycleNow();

      await showAlert({
        title: 'Algo Successfully Launched! 🚀',
        message: `Algo engine is now LIVE and scanning ${selectedSymbols.join(', ')} (${selectedTimeframe}) with ${selectedStrategy} on ${selectedBroker}.\nRisk: ${riskPerTrade}%/trade • Max Daily Loss: ${maxDrawdownPct}% • Leverage: ${selectedLeverage}x (${leverageMode}) • Trailing SL: +35% per 100% move • Max Trades: ${maxTradesDay}/day.`,
        type: 'success',
      });
    } catch (err: any) {
      await showAlert({ title: 'Launch Failed', message: err.message, type: 'danger' });
    } finally {
      setIsLaunchingAlgo(false);
    }
  };

  const handleQuickConnect = async () => {
    setConnectingBroker(true);
    try {
      const rawTok = getRawToken();
      const credsToSend = selectedBroker === 'DHAN'
        ? { clientId: quickCreds.clientId, accessToken: quickCreds.accessToken }
        : selectedBroker === 'DELTA'
        ? { apiKey: quickCreds.apiKey, apiSecret: quickCreds.apiSecret, region: 'INDIA' }
        : {
            metaApiToken: quickCreds.metaApiToken,
            metaApiAccountId: quickCreds.metaApiAccountId,
            bridgeSecret: quickCreds.bridgeSecret,
          };

      const res = await fetch('/api/brokers/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-access-token': rawTok,
        },
        body: JSON.stringify({ broker: selectedBroker, credentials: credsToSend }),
      });
      const data = await res.json();
      if (data.success) {
        const savedCreds = localStorage.getItem(getCredsStorageKey());
        const credsObj = savedCreds ? JSON.parse(savedCreds) : {};
        credsObj[selectedBroker] = credsToSend;
        localStorage.setItem(getCredsStorageKey(), JSON.stringify(credsObj));

        const savedStatus = localStorage.getItem(getStatusStorageKey());
        const statusObj = savedStatus ? JSON.parse(savedStatus) : {};
        statusObj[selectedBroker] = {
          success: true,
          balance: data.balance,
          currency: data.currency,
          balanceDisplay: data.balanceDisplay,
          accountStatus: 'CONNECTED',
          lastSynced: data.syncedAt,
        };
        localStorage.setItem(getStatusStorageKey(), JSON.stringify(statusObj));
        setConnectedBrokers(statusObj);
        setShowQuickConnectBroker(false);

        await showAlert({
          title: `${selectedBroker} Connected!`,
          message: data.message || `Successfully connected to ${selectedBroker}! Available margin: ${data.balanceDisplay || data.balance}`,
          type: 'success',
        });
      } else {
        await showAlert({
          title: 'Connection Failed',
          message: data.message || 'Could not authenticate with broker. Check credentials.',
          type: 'danger',
        });
      }
    } catch (err: any) {
      await showAlert({ title: 'Error', message: err.message, type: 'danger' });
    } finally {
      setConnectingBroker(false);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* 🟢 TOP MARKET TELEMETRY RIBBON (High-frequency terminal header) */}
      <div className="rounded-2xl bg-slate-950/90 border border-slate-850 p-2.5 sm:px-4 sm:py-3 shadow-xl backdrop-blur-md flex flex-wrap items-center justify-between gap-3 text-xs">
        {/* Left: System Status & Clock */}
        <div className="flex items-center gap-3 sm:gap-4 flex-wrap">
          <div className="flex items-center gap-2">
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
            </span>
            <span className="font-mono font-bold text-slate-200 uppercase tracking-wider text-[11px]">
              QUANT ENGINE v4.2
            </span>
            <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-[10px] font-mono font-bold">
              11ms LATENCY
            </span>
          </div>

          <div className="h-3 w-px bg-slate-800 hidden sm:block" />

          {/* Clock */}
          <div className="flex items-center gap-1.5 font-mono text-slate-400 text-[11px]">
            <Clock className="w-3.5 h-3.5 text-cyan-400" />
            <span className="text-white font-semibold">{liveClock || '00:00:00'} IST</span>
            <span className="text-slate-500 text-[10px] hidden md:inline">• 24/7 Real-Time</span>
          </div>
        </div>

        {/* Right: Quick Market Status Feeds & Mode Controls */}
        <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap">
          {(!accessPermissions?.allowed_brokers || accessPermissions.allowed_brokers.includes('DELTA')) && (
            <div className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-900 border border-slate-800 text-[10px] font-mono">
              <span className="text-slate-400">CRYPTO:</span>
              <span className="text-emerald-400 font-bold">DELTA 24/7</span>
            </div>
          )}
          {(!accessPermissions?.allowed_brokers || accessPermissions.allowed_brokers.includes('DHAN')) && (
            <div className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-900 border border-slate-800 text-[10px] font-mono">
              <span className="text-slate-400">NSE:</span>
              <span className="text-cyan-400 font-bold">DHAN v2</span>
            </div>
          )}
          {(!accessPermissions?.allowed_brokers || accessPermissions.allowed_brokers.includes('MT5')) && (
            <div className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-900 border border-slate-800 text-[10px] font-mono">
              <span className="text-slate-400">FOREX:</span>
              <span className="text-purple-400 font-bold">MT5 READY</span>
            </div>
          )}
          <div className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-900 border border-slate-800 text-[10px] font-mono">
            <span className="text-slate-400">SYNC:</span>
            <span className="text-slate-300 font-bold">{lastUpdated || 'Live'}</span>
          </div>

          {/* Theme Toggle Button */}
          <button
            onClick={toggleTheme}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[11px] font-bold text-slate-300 hover:text-white transition-all active:scale-95 shadow-sm"
            title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          >
            {theme === 'dark' ? (
              <>
                <Sun className="w-3.5 h-3.5 text-amber-400" />
                <span className="hidden sm:inline">Light</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-cyan-400" />
                <span className="hidden sm:inline">Dark</span>
              </>
            )}
          </button>

          {/* Sign Out Button */}
          <button
            onClick={handleSignOut}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-rose-500/15 border border-slate-800 hover:border-rose-500/40 text-[11px] font-bold text-slate-300 hover:text-rose-300 transition-all active:scale-95 shadow-sm"
            title="Sign Out of Terminal / Switch Access Code"
          >
            <LogOut className="w-3.5 h-3.5 text-slate-400" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </div>

      {/* 🚀 TERMINAL HEADER & MASTER COCKPIT CONTROLS */}
      <div className="rounded-3xl bg-gradient-to-b from-slate-900/90 to-slate-950/90 border border-slate-800/80 p-5 sm:p-7 shadow-2xl backdrop-blur-xl relative overflow-hidden">
        <div className="absolute top-0 right-0 w-96 h-96 bg-cyan-500/5 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-0 w-96 h-96 bg-emerald-500/5 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          {/* Title & Platform Summary */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="px-2.5 py-1 rounded-md bg-gradient-to-r from-emerald-500/20 to-cyan-500/20 border border-emerald-500/30 text-emerald-300 text-[11px] font-black tracking-widest uppercase">
                INSTITUTIONAL SAAS TRADING TERMINAL
              </span>
              <span className="px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 border border-slate-700 text-[10px] font-mono">
                CYCLE RESETS AT 01:00 AM IST
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white flex items-center gap-3">
              <span>Phantom Quant Terminal</span>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/25 font-mono font-bold">
                {algoActive ? '● ENGINE ACTIVE' : '○ ENGINE STANDBY'}
              </span>
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 max-w-2xl">
              Fully autonomous multi-asset trading engine with institutional Smart Money Concepts (SMC), Liquidity Hunt detection, and automated risk allocation.
            </p>
            <div className="flex items-center gap-2 pt-1 flex-wrap">
              <Link
                href="/forward-test"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-xs font-bold transition-all shadow-sm"
              >
                <PlayCircle className="w-3.5 h-3.5 text-emerald-400" />
                <span>Forward Testing Simulator (₹10k Virtual)</span>
              </Link>
            </div>
          </div>

          {/* Header Action Badges & Switches */}
          <div className="flex flex-wrap items-center gap-3">
            {/* Active Live Broker Status Pill */}
            <div className="px-3.5 py-2 rounded-2xl bg-slate-950 border border-slate-800 flex items-center gap-2 shadow-inner">
              <Wallet className="w-4 h-4 text-emerald-400" />
              <div className="text-left">
                <div className="text-[10px] text-slate-500 uppercase font-semibold">Active Broker Margin</div>
                <div className="text-xs font-mono font-bold text-white flex items-center gap-1.5">
                  {activeBrokerId ? (
                    <>
                      <span className="text-emerald-400">{activeBrokerId}:</span>
                      <span>{formatDisplayBalance(activeBrokerData)}</span>
                    </>
                  ) : (
                    <span className="text-amber-400">No Broker Linked</span>
                  )}
                </div>
              </div>
              <button
                onClick={syncLiveBrokerBalance}
                disabled={isSyncingBalance}
                title="Click to force live margin auto-sync"
                className="ml-1 p-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-emerald-400 transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncingBalance ? 'animate-spin text-emerald-400' : ''}`} />
              </button>
            </div>

            {/* Master Algo ON/OFF Toggle Switch */}
            <button
              onClick={handleToggleAlgoSwitch}
              disabled={isTogglingAlgo}
              className={`flex items-center gap-3 px-4 py-2.5 rounded-2xl border font-mono text-xs font-black transition-all shadow-lg active:scale-95 disabled:opacity-50 ${
                algoActive
                  ? 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/40 shadow-emerald-500/10'
                  : 'bg-slate-950 hover:bg-slate-900 text-slate-400 border-slate-800'
              }`}
              title={algoActive ? 'Click to Pause Algo (Master Switch)' : 'Click to Turn Algo ON (Master Switch)'}
            >
              <div className={`w-9 h-5 rounded-full transition-colors relative flex items-center p-0.5 ${
                algoActive ? 'bg-emerald-500' : 'bg-slate-700'
              }`}>
                <div className={`w-4 h-4 rounded-full bg-white shadow-md transition-transform ${
                  algoActive ? 'translate-x-4' : 'translate-x-0'
                }`} />
              </div>
              <span>{algoActive ? 'ALGO RUNNING' : 'ALGO PAUSED'}</span>
            </button>

            {/* Emergency Kill Switch Button */}
            <button
              onClick={killSwitchActive ? handleResetKillSwitch : handleTriggerKillSwitch}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-bold transition-all shadow-lg active:scale-95 ${
                killSwitchActive
                  ? 'bg-rose-500 text-white shadow-rose-500/40 animate-pulse'
                  : 'bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 border border-rose-500/30'
              }`}
            >
              <AlertOctagon className="w-4 h-4" />
              <span>{killSwitchActive ? 'DISARM KILL' : 'KILL SWITCH'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* ⚡ 4-STEP AVIONICS LAUNCH COCKPIT (The Ultimate 1-Click Client Workflow) */}
      <div className="rounded-3xl bg-slate-900/90 border border-slate-800 p-5 sm:p-7 shadow-2xl backdrop-blur-xl relative overflow-hidden space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800/80">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-cyan-500 to-emerald-400 flex items-center justify-center text-slate-950 font-black shadow-md shadow-emerald-500/20">
                <Rocket className="w-4 h-4" />
              </div>
              <h2 className="text-lg font-bold text-white tracking-wide">
                Algo Launch & Execution Station
              </h2>
              {algoActive ? (
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 text-[10px] font-black flex items-center gap-1.5 animate-pulse">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  LIVE AUTONOMOUS EXECUTION
                </span>
              ) : (
                <span className="px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px] font-bold">
                  CONFIGURED & READY TO ENGAGE
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Select Broker &rarr; Choose Institutional Strategy &rarr; Set Risk Rules &rarr; Click Launch to execute autonomous cycles.
            </p>
            {accessPermissions && (
              <div className="flex items-center gap-2 mt-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[11px]">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span className="text-slate-400">License:</span>
                  <strong className="text-white font-mono">{accessPermissions.label || 'Active Client'}</strong>
                  {accessPermissions.allowed_brokers && (
                    <span className="text-emerald-300 font-mono text-[10px] ml-1">
                      [{accessPermissions.allowed_brokers.join(' • ')}]
                    </span>
                  )}
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            {algoActive && (
              <button
                type="button"
                onClick={triggerCycleNow}
                disabled={isRunningCycle}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white text-xs font-semibold border border-slate-700 transition-all active:scale-95 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRunningCycle ? 'animate-spin text-emerald-400' : 'text-slate-400'}`} />
                <span>{isRunningCycle ? 'Scanning Ticks...' : 'Scan Market Now'}</span>
              </button>
            )}
          </div>
        </div>

        {/* 3 Step Interactive Configuration Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* STEP 1: Select Broker */}
          <div className="p-4 sm:p-5 rounded-2xl bg-slate-950/80 border border-slate-800/90 space-y-4 shadow-inner">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-300 flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-cyan-500 text-slate-950 text-[10px] flex items-center justify-center font-bold">1</span>
                Select Broker
              </span>
              {connectedBrokers[selectedBroker]?.success ? (
                <span className="text-[10px] font-bold text-emerald-400 flex items-center gap-1 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                  <CheckCircle2 className="w-3 h-3" /> Live Synced
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowQuickConnectBroker(true)}
                  className="text-[11px] text-cyan-400 hover:text-cyan-300 hover:underline font-bold"
                >
                  + Connect Keys
                </button>
              )}
            </div>

            {(() => {
              const allBrokers = [
                { id: 'DELTA' as const, name: 'Delta India', tag: 'Crypto F&O', icon: '⚡' },
                { id: 'DHAN' as const, name: 'DhanHQ', tag: 'NSE / Stocks', icon: '🏛️' },
                { id: 'METATRADER' as const, name: 'MetaTrader 5', tag: 'Forex / Gold', icon: '🌍' },
              ];
              const allowedList = accessPermissions?.allowed_brokers?.map((b) => (b === 'MT5' ? 'METATRADER' : b));
              const visibleBrokers = allowedList && allowedList.length > 0
                ? allBrokers.filter((b) => allowedList.includes(b.id))
                : allBrokers;
              const gridCols = visibleBrokers.length === 1 ? 'grid-cols-1' : visibleBrokers.length === 2 ? 'grid-cols-2' : 'grid-cols-3';

              return (
                <div className={`grid ${gridCols} gap-2`}>
                  {visibleBrokers.map((b) => {
                    const isSelected = selectedBroker === b.id;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => {
                          setSelectedBroker(b.id as any);
                          if (b.id === 'DHAN') {
                            setSelectedSymbols(['NIFTY', 'BANKNIFTY', 'RELIANCE', 'TATAMOTORS']);
                          } else if (b.id === 'DELTA') {
                            setSelectedSymbols(['BTC', 'ETH', 'SOL', 'XRP']);
                          } else {
                            setSelectedSymbols(['EURUSD', 'XAUUSD', 'US30']);
                          }
                        }}
                        className={`p-3 rounded-xl text-center border transition-all ${
                          isSelected
                            ? 'bg-cyan-500/15 border-cyan-500/60 text-cyan-300 font-bold shadow-lg shadow-cyan-500/10'
                            : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white hover:bg-slate-850'
                        }`}
                      >
                        <div className="text-base mb-1">{b.icon}</div>
                        <div className="text-xs font-bold truncate">
                          {b.name}
                        </div>
                        <div className="text-[9px] text-slate-500 uppercase mt-0.5">
                          {b.tag}
                        </div>
                      </button>
                    );
                  })}
                </div>
              );
            })()}

            {/* Live Margin Indicator */}
            <div className="pt-3 border-t border-slate-900 flex items-center justify-between text-xs">
              <span className="text-slate-500 text-[11px]">Live Margin Balance:</span>
              <span className="font-mono font-bold text-slate-200">
                {connectedBrokers[selectedBroker]?.success
                  ? (connectedBrokers[selectedBroker]?.balanceDisplay || `₹${connectedBrokers[selectedBroker]?.balance} INR`)
                  : (
                    <button
                      type="button"
                      onClick={() => setShowQuickConnectBroker(true)}
                      className="text-amber-400 font-sans text-[11px] hover:underline"
                    >
                      Connect {selectedBroker} &rarr;
                    </button>
                  )}
              </span>
            </div>
          </div>

          {/* STEP 2: Select Institutional Strategy */}
          <div className="p-4 sm:p-5 rounded-2xl bg-slate-950/80 border border-slate-800/90 space-y-4 shadow-inner">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-300 flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-emerald-500 text-slate-950 text-[10px] flex items-center justify-center font-bold">2</span>
                Select Strategy
              </span>
              <span className="text-[10px] text-emerald-400 font-mono font-bold bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                {selectedStrategy === 'Strategy B' ? '1:3.5 Risk-Reward' : '1:3 Risk-Reward'}
              </span>
            </div>

            {(() => {
              const allStrategies = [
                {
                  id: 'Strategy B' as const,
                  title: 'Phantom AI Scalper',
                  tag: 'SMC + ICT Engine',
                  desc: 'BOS, Order Blocks & FVG confluences (1:3.5 RR)',
                },
                {
                  id: 'Strategy C' as const,
                  title: 'NY FVG Trend Bot',
                  tag: 'NY Killzone • FVG • 3-EMA',
                  desc: 'Fair Value Gaps, 20/50/200 EMA & ADX confluence (1:3 RR)',
                },
                {
                  id: 'Strategy A' as const,
                  title: 'Trend Momentum Pro',
                  tag: 'VWAP & SuperTrend',
                  desc: 'Multi-indicator trend rider & dynamic trailing (1:3 RR)',
                },
              ];
              const allowedStrats = accessPermissions?.allowed_strategies;
              const visibleStrategies = allowedStrats && allowedStrats.length > 0
                ? allStrategies.filter((s) => allowedStrats.includes(s.id))
                : allStrategies;
              const stratGridCols = visibleStrategies.length === 1 ? 'grid-cols-1' : visibleStrategies.length === 2 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1 sm:grid-cols-3';

              return (
                <div className={`grid ${stratGridCols} gap-2`}>
                  {visibleStrategies.map((s) => {
                    const isSelected = selectedStrategy === s.id;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setSelectedStrategy(s.id as any)}
                        className={`p-3 rounded-xl text-left border transition-all ${
                          isSelected
                            ? 'bg-emerald-500/15 border-emerald-500/60 text-emerald-300 font-bold shadow-lg shadow-emerald-500/10'
                            : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white hover:bg-slate-850'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <div className="text-xs font-bold text-white truncate">
                            {s.title}
                          </div>
                          {isSelected && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                        </div>
                        <div className="text-[10px] text-emerald-400 font-mono mt-0.5">{s.tag}</div>
                        <div className="text-[9px] text-slate-400 mt-1 line-clamp-2">{s.desc}</div>
                      </button>
                    );
                  })}
                </div>
              );
            })()}

            {/* Symbols toggle */}
            <div className="pt-2 border-t border-slate-900 space-y-1.5">
              <span className="text-slate-500 text-[10px] block font-semibold">Active Instruments / Pairs:</span>
              <div className="flex items-center gap-1.5 flex-wrap">
                {(selectedBroker === 'DHAN'
                  ? ['NIFTY', 'BANKNIFTY', 'RELIANCE', 'HDFCBANK', 'TATAMOTORS', 'INFY']
                  : selectedBroker === 'DELTA'
                  ? ['BTC', 'ETH', 'SOL', 'XRP']
                  : ['EURUSD', 'XAUUSD', 'NAS100', 'US30']
                ).map((sym) => {
                  const isSelected = selectedSymbols.includes(sym);
                  return (
                    <button
                      key={sym}
                      type="button"
                      onClick={() => {
                        if (isSelected && selectedSymbols.length > 1) {
                          setSelectedSymbols(selectedSymbols.filter((x) => x !== sym));
                        } else if (!isSelected) {
                          setSelectedSymbols([...selectedSymbols, sym]);
                        }
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold transition-all ${
                        isSelected
                          ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 shadow-sm'
                          : 'bg-slate-900 text-slate-500 border border-slate-800 hover:text-slate-300'
                      }`}
                    >
                      {sym}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Trading Timeframe Selection */}
            <div className="pt-2 border-t border-slate-900 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-slate-400 text-[10px] font-bold uppercase tracking-wider">Strategy Timeframe:</span>
                <span className="text-[10px] text-cyan-400 font-mono font-bold">
                  {selectedTimeframe === '5m' ? '5m (Standard SMC)' : selectedTimeframe === '1m' ? '1m (NyFVG Native)' : selectedTimeframe}
                </span>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-1">
                {[
                  { id: '1m', label: '1m', desc: 'NyFVG' },
                  { id: '3m', label: '3m', desc: 'Fast' },
                  { id: '5m', label: '5m', desc: 'Recommended', isRecommended: true },
                  { id: '10m', label: '10m', desc: 'Pullback' },
                  { id: '15m', label: '15m', desc: 'Structure' },
                  { id: '1h', label: '1h', desc: 'Macro' },
                ]
                  .filter((tf) => !accessPermissions?.allowed_timeframes?.length || accessPermissions.allowed_timeframes.includes(tf.id))
                  .map((tf) => {
                    const isSel = selectedTimeframe === tf.id;
                    return (
                      <button
                        key={tf.id}
                        type="button"
                        onClick={() => setSelectedTimeframe(tf.id as any)}
                        className={`p-1.5 rounded-lg text-center border transition-all ${
                          isSel
                            ? 'bg-cyan-500/20 border-cyan-500 text-cyan-300 font-bold shadow-sm'
                            : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white hover:bg-slate-850'
                        }`}
                      >
                        <div className="text-xs font-mono font-bold">{tf.label}</div>
                        <div className={`text-[8px] truncate ${tf.isRecommended ? 'text-emerald-400 font-semibold' : 'text-slate-500'}`}>
                          {tf.desc}
                        </div>
                      </button>
                    );
                  })}
              </div>
            </div>
          </div>

          {/* STEP 3: Risk Parameters & Guardrails */}
          <div className="p-4 sm:p-5 rounded-2xl bg-slate-950/80 border border-slate-800/90 space-y-4 shadow-inner">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-300 flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-amber-500 text-slate-950 text-[10px] flex items-center justify-center font-bold">3</span>
                Risk & Position Sizing
              </span>
              <span className="text-[10px] text-slate-400 font-mono">Circuit Shield</span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div>
                <label className="text-[10px] text-slate-400 block mb-1 font-semibold">Risk / Trade (%)</label>
                <select
                  value={riskPerTrade}
                  onChange={(e) => setRiskPerTrade(Number(e.target.value))}
                  className="w-full bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-2 text-white font-mono text-xs font-bold outline-none focus:border-emerald-500"
                >
                  <option value={0.5}>0.5%</option>
                  <option value={1}>1.0%</option>
                  <option value={2}>2.0% (Opt)</option>
                  <option value={3}>3.0%</option>
                  <option value={5}>5.0%</option>
                </select>
              </div>

              <div>
                <label className="text-[10px] text-slate-400 block mb-1 font-semibold">Overall Daily Risk (%)</label>
                <select
                  value={maxDrawdownPct}
                  onChange={(e) => setMaxDrawdownPct(Number(e.target.value))}
                  className="w-full bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-2 text-rose-300 font-mono text-xs font-bold outline-none focus:border-rose-500"
                >
                  <option value={3}>3% Daily Cap</option>
                  <option value={5}>5% Daily Cap</option>
                  <option value={10}>10% Daily Cap</option>
                  <option value={15}>15% Daily Cap</option>
                  <option value={20}>20% Daily Cap</option>
                </select>
              </div>

              <div>
                <label className="text-[10px] text-slate-400 block mb-1 font-semibold">Max Trades / Day</label>
                <select
                  value={maxTradesDay}
                  onChange={(e) => setMaxTradesDay(Number(e.target.value))}
                  className="w-full bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-2 text-white font-mono text-xs font-bold outline-none focus:border-emerald-500"
                >
                  <option value={1}>1 Trade</option>
                  <option value={2}>2 Trades</option>
                  <option value={3}>3 Trades</option>
                  <option value={5}>5 Trades (Opt)</option>
                  <option value={10}>10 Trades</option>
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[10px] text-slate-400 font-semibold">Leverage</label>
                  <button
                    type="button"
                    onClick={() => {
                      setLeverageMode('DYNAMIC');
                      setSelectedLeverage(getSmartAutoLeverage());
                    }}
                    className={`text-[9px] font-mono hover:underline ${leverageMode === 'DYNAMIC' ? 'text-emerald-400 font-bold' : 'text-amber-400'}`}
                    title="Smart Safe leverage calculated from SL distance"
                  >
                    Auto ({getSmartAutoLeverage()}x)
                  </button>
                </div>
                <select
                  value={selectedLeverage}
                  onChange={(e) => {
                    setLeverageMode('MANUAL');
                    setSelectedLeverage(Number(e.target.value));
                  }}
                  className="w-full bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-2 text-white font-mono text-xs font-bold outline-none focus:border-emerald-500"
                >
                  {Array.from(new Set([getSmartAutoLeverage(), 1, 3, 5, 10, 20])).sort((a, b) => a - b).map((lev) => (
                    <option key={lev} value={lev}>
                      {lev === getSmartAutoLeverage() ? `⚡ ${lev}x (Smart Auto)` : `${lev}x Leverage`}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-900 flex items-center justify-between text-xs">
              <span className="text-slate-500 text-[11px]">Daily Drawdown Circuit Breaker:</span>
              <span className="font-mono font-bold text-rose-400 bg-rose-500/10 px-2 py-0.5 rounded border border-rose-500/20">
                -{maxDrawdownPct}% Hard Stop
              </span>
            </div>

            <div className="pt-2 border-t border-slate-900/60 flex items-center justify-between text-xs">
              <span className="text-slate-400 text-[11px] flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Dynamic Trailing Rule:
              </span>
              <span className="font-mono font-bold text-[10px] text-emerald-300 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/30">
                ⚡ +35% SL trail per 100% favorable move
              </span>
            </div>
          </div>
        </div>

        {/* STEP 4: BIG GLOWING HOLOGRAPHIC LAUNCH BUTTON / LIVE RADAR STATION */}
        <div className="pt-2">
          {algoActive ? (
            <div className="p-5 rounded-2xl bg-gradient-to-r from-emerald-950/70 via-slate-900 to-cyan-950/70 border border-emerald-500/50 shadow-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-500/50 flex items-center justify-center text-emerald-400 shrink-0 shadow-lg shadow-emerald-500/20">
                  <Activity className="w-6 h-6 animate-pulse" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-base font-black text-white tracking-wide flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping shrink-0" />
                      ALGO ENGINE LIVE • AUTONOMOUSLY SCANNING ORDER BOOKS
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1">
                    Live Model: <strong className="text-emerald-400">{selectedStrategy}</strong> ({selectedTimeframe}) on <strong className="text-cyan-400">{selectedBroker}</strong> [{selectedSymbols.join(', ')}] • {riskPerTrade}% risk/trade • 35% Trailing SL @ 100% move • Max {maxTradesDay} trades/day.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 flex-wrap self-start sm:self-auto shrink-0">
                <button
                  type="button"
                  onClick={handleLaunchAlgo}
                  disabled={isLaunchingAlgo}
                  className="px-4 py-2.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 font-bold text-xs border border-cyan-500/40 transition-all active:scale-95 flex items-center gap-1.5"
                >
                  <Sliders className="w-4 h-4" /> Apply Config
                </button>

                <button
                  type="button"
                  onClick={handleToggleAlgoSwitch}
                  disabled={isTogglingAlgo}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold text-xs border border-amber-500/30 transition-all active:scale-95 flex items-center gap-1.5"
                >
                  <Power className="w-4 h-4" /> Pause Algo
                </button>

                <button
                  type="button"
                  onClick={handleTriggerKillSwitch}
                  className="px-4 py-2.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 font-bold text-xs border border-rose-500/40 transition-all active:scale-95 flex items-center gap-1.5"
                >
                  <AlertOctagon className="w-4 h-4" /> Kill Switch
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleLaunchAlgo}
              disabled={isLaunchingAlgo}
              className="w-full py-5 rounded-2xl bg-gradient-to-r from-emerald-500 via-teal-400 to-cyan-500 hover:from-emerald-400 hover:via-teal-300 hover:to-cyan-400 text-slate-950 font-black text-base sm:text-lg tracking-wider transition-all shadow-2xl shadow-emerald-500/30 active:scale-[0.99] flex items-center justify-center gap-3 disabled:opacity-50"
            >
              <Rocket className={`w-6 h-6 ${isLaunchingAlgo ? 'animate-bounce' : ''}`} />
              <span>
                {isLaunchingAlgo ? 'LAUNCHING LIVE QUANT ENGINE...' : '🚀 ENGAGE AUTONOMOUS ALGO ENGINE (Start Auto-Trading)'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Quick Connect Broker Modal */}
      {showQuickConnectBroker && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-slate-900 border border-slate-850 rounded-3xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Key className="w-5 h-5 text-cyan-400" />
                <h3 className="text-base font-bold text-white">Connect {selectedBroker} Credentials</h3>
              </div>
              <button
                onClick={() => setShowQuickConnectBroker(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              {selectedBroker === 'DHAN' ? (
                <>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-300">Dhan Client ID (10 Digits)</label>
                    <input
                      type="text"
                      value={quickCreds.clientId}
                      onChange={(e) => setQuickCreds({ ...quickCreds, clientId: e.target.value })}
                      placeholder="e.g. 1000123456"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono text-xs focus:border-cyan-500 outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-300">24-Hour Access Token (JWT)</label>
                    <input
                      type="password"
                      value={quickCreds.accessToken}
                      onChange={(e) => setQuickCreds({ ...quickCreds, accessToken: e.target.value })}
                      placeholder="eyJhbGciOi..."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono text-xs focus:border-cyan-500 outline-none"
                    />
                    <p className="text-[10px] text-slate-500">
                      Generated from Dhan Web &gt; My Profile &gt; DhanHQ Trading APIs.
                    </p>
                  </div>
                </>
              ) : selectedBroker === 'DELTA' ? (
                <>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-300">Delta API Key</label>
                    <input
                      type="text"
                      value={quickCreds.apiKey}
                      onChange={(e) => setQuickCreds({ ...quickCreds, apiKey: e.target.value })}
                      placeholder="delta_api_key_..."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono text-xs focus:border-cyan-500 outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-300">Delta API Secret</label>
                    <input
                      type="password"
                      value={quickCreds.apiSecret}
                      onChange={(e) => setQuickCreds({ ...quickCreds, apiSecret: e.target.value })}
                      placeholder="delta_secret_..."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono text-xs focus:border-cyan-500 outline-none"
                    />
                  </div>
                </>
              ) : (
                <div className="space-y-3">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-300">MetaApi Cloud Token (Optional)</label>
                    <input
                      type="password"
                      value={quickCreds.metaApiToken || ''}
                      onChange={(e) => setQuickCreds({ ...quickCreds, metaApiToken: e.target.value })}
                      placeholder="metaapi-token-..."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono text-xs focus:border-cyan-500 outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-300">MetaApi Account ID (Optional)</label>
                    <input
                      type="text"
                      value={quickCreds.metaApiAccountId || ''}
                      onChange={(e) => setQuickCreds({ ...quickCreds, metaApiAccountId: e.target.value })}
                      placeholder="account-uuid-..."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono text-xs focus:border-cyan-500 outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-300">MT5 Local Bridge Secret (Optional)</label>
                    <input
                      type="password"
                      value={quickCreds.bridgeSecret || ''}
                      onChange={(e) => setQuickCreds({ ...quickCreds, bridgeSecret: e.target.value })}
                      placeholder="your-bridge-secret"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono text-xs focus:border-cyan-500 outline-none"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={handleQuickConnect}
                disabled={connectingBroker}
                className="flex-1 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold text-xs transition-all shadow-md active:scale-95 disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {connectingBroker ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Verifying...
                  </>
                ) : (
                  <>
                    <Check className="w-3.5 h-3.5" /> Verify & Connect Live
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setShowQuickConnectBroker(false)}
                className="px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Kill Switch Triggered Alert Banner */}
      {killSwitchActive && (
        <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-rose-950/90 via-slate-950 to-rose-950/90 border border-rose-500/60 text-rose-300 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xl shadow-rose-950/50">
          <div className="flex items-start sm:items-center gap-3">
            <XOctagon className="w-6 h-6 text-rose-400 shrink-0 animate-bounce mt-0.5 sm:mt-0" />
            <div>
              <p className="font-black text-sm text-white tracking-wide">🚨 EMERGENCY CIRCUIT BREAKER TRIPPED</p>
              <p className="text-xs text-rose-300 mt-0.5">{killSwitchReason || 'Circuit breaker active. All orders blocked and trading frozen.'}</p>
            </div>
          </div>
          <button
            onClick={handleResetKillSwitch}
            className="w-full sm:w-auto text-center px-5 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-600 text-white font-bold text-xs transition-colors shadow-lg shrink-0"
          >
            Disarm Kill Switch
          </button>
        </div>
      )}

      {/* Cycle Result Alert if manually fired */}
      {cycleResult && (
        <div className="p-4 rounded-2xl bg-slate-900 border border-emerald-500/30 text-xs text-slate-300 shadow-md">
          <p className="font-semibold text-emerald-400 mb-1 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" /> Cycle Completed at {cycleResult.timestamp || 'Now'}
          </p>
          <div className="font-mono bg-slate-950 p-3 rounded-xl border border-slate-800 text-slate-300 space-y-1 overflow-x-auto text-[11px]">
            {cycleResult.result?.logs?.map((l: string, i: number) => (
              <div key={i}>{l}</div>
            )) || <div>{JSON.stringify(cycleResult)}</div>}
          </div>
        </div>
      )}

      {/* 📊 4 INSTITUTIONAL TELEMETRY KPI CARDS */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
        {/* Card 1: Today Realized P&L in USDT */}
        <div className="p-5 rounded-2xl bg-gradient-to-b from-slate-900/90 to-slate-950/90 border border-slate-800 shadow-xl relative overflow-hidden group hover:border-slate-700 transition-all">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium">
            <span>Today's Realized P&L</span>
            {stats.todayPnl >= 0 ? (
              <div className="w-7 h-7 rounded-lg bg-emerald-500/15 flex items-center justify-center text-emerald-400">
                <TrendingUp className="w-4 h-4" />
              </div>
            ) : (
              <div className="w-7 h-7 rounded-lg bg-rose-500/15 flex items-center justify-center text-rose-400">
                <TrendingDown className="w-4 h-4" />
              </div>
            )}
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className={`text-xl sm:text-2xl font-black font-mono tracking-tight ${stats.todayPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
              {stats.todayPnl >= 0 ? '+' : ''}₹{stats.todayPnl.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
          </div>
          <p className="text-[11px] text-slate-400 mt-2 flex items-center gap-1.5">
            <span className="font-semibold text-white">{stats.totalClosedToday}</span>
            <span>trades closed today</span>
            <span className="text-slate-600">•</span>
            <span className="text-emerald-400/90 font-medium font-mono">01:00 AM IST</span>
          </p>
        </div>

        {/* Card 2: Active Strategy Matrix */}
        <div className="p-5 rounded-2xl bg-gradient-to-b from-slate-900/90 to-slate-950/90 border border-slate-800 shadow-xl group hover:border-slate-700 transition-all">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium">
            <span>Active Strategy Engine</span>
            <div className="w-7 h-7 rounded-lg bg-cyan-500/15 flex items-center justify-center text-cyan-400">
              <Zap className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-sm sm:text-base font-black text-white font-mono flex items-center gap-1.5 truncate">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0"></span>
              {activeStrategyInfo.name}
            </span>
          </div>
          <p className="text-[11px] text-cyan-400 font-mono mt-2 truncate font-semibold">
            Scanning: {activeStrategyInfo.symbols.join(', ')}
          </p>
          <p className="text-[10px] text-slate-400 mt-0.5 truncate">
            {activeStrategyInfo.name === 'Strategy B'
              ? 'Phantom AI (SMC + ICT: OB • FVG • 1:3.5 RR)'
              : activeStrategyInfo.name === 'Strategy C'
              ? 'NY FVG Trend Bot (Killzone • 3-EMA • ADX • 1:3 RR)'
              : 'Trend Momentum Pro (VWAP & SuperTrend • 1:3 RR)'}
          </p>
        </div>

        {/* Card 3: Win Rate Gauge */}
        <div className="p-5 rounded-2xl bg-gradient-to-b from-slate-900/90 to-slate-950/90 border border-slate-800 shadow-xl group hover:border-slate-700 transition-all">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium">
            <span>Real Win Rate</span>
            <div className="w-7 h-7 rounded-lg bg-emerald-500/15 flex items-center justify-center text-emerald-400">
              <BarChart3 className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-xl sm:text-2xl font-black text-white font-mono tracking-tight">
              {stats.totalClosedToday > 0 ? `${stats.winRate}%` : '0.0%'}
            </span>
          </div>
          <div className="mt-2 w-full bg-slate-800 rounded-full h-1.5 overflow-hidden">
            <div 
              className="bg-gradient-to-r from-emerald-500 to-cyan-400 h-1.5 rounded-full transition-all"
              style={{ width: `${stats.totalClosedToday > 0 ? stats.winRate : 0}%` }}
            />
          </div>
          <p className="text-[10px] text-slate-400 mt-2 flex items-center justify-between">
            <span>{stats.totalClosedToday} closed cycles</span>
            <span className="font-mono text-emerald-400">Real Stats</span>
          </p>
        </div>

        {/* Card 4: Capital Circuit Breaker Shield */}
        <div className={`p-5 rounded-2xl border shadow-xl transition-all flex flex-col justify-between ${
          killSwitchActive
            ? 'bg-rose-950/80 border-rose-500 shadow-rose-950/40'
            : 'bg-gradient-to-b from-slate-900/90 to-slate-950/90 border border-slate-800'
        }`}>
          <div>
            <div className="flex items-center justify-between text-slate-400 text-xs font-medium">
              <span>Circuit Shield</span>
              <ShieldCheck className={`w-4 h-4 ${killSwitchActive ? 'text-rose-400' : 'text-emerald-400'}`} />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className={`text-sm sm:text-base font-black font-mono ${killSwitchActive ? 'text-rose-400' : 'text-emerald-400'}`}>
                {killSwitchActive ? 'CIRCUIT TRIPPED' : 'SHIELD OPTIMAL'}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              Max Drawdown: <span className="font-mono font-bold text-slate-200">-{maxDrawdownPct}% Hard Stop</span>
            </p>
          </div>
          <button
            onClick={killSwitchActive ? handleResetKillSwitch : handleTriggerKillSwitch}
            className={`mt-2 w-full py-2 rounded-xl text-[11px] font-bold transition-all text-center ${
              killSwitchActive
                ? 'bg-rose-500 hover:bg-rose-600 text-white shadow'
                : 'bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30'
            }`}
          >
            {killSwitchActive ? 'Disarm Kill Switch' : '🚨 Trip Kill Switch'}
          </button>
        </div>
      </div>

      {/* Live Market Chart & Automated Strategy Vision */}
      <LiveChartViewer
        initialSymbol={selectedBroker === 'DHAN' ? 'NIFTY' : selectedBroker === 'METATRADER' ? 'EURUSD' : 'BTCUSD'}
        strategyName={selectedStrategy}
      />

      {/* 🔴 ACTIVE LIVE POSITIONS (Real-time telemetry) */}
      <div className="p-5 sm:p-7 rounded-3xl bg-slate-900/90 border border-slate-800 shadow-2xl backdrop-blur-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="relative flex h-3 w-3">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500"></span>
            </span>
            <h2 className="text-base sm:text-lg font-bold text-white tracking-wide">
              Active Live Positions ({activePositions.length})
            </h2>
          </div>
          <span className="text-xs text-slate-400 font-mono">Real-time open market exposure</span>
        </div>

        {activePositions.length === 0 ? (
          <div className="py-12 text-center text-slate-500 text-xs font-sans space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-slate-950 border border-slate-800 flex items-center justify-center mx-auto text-emerald-400 shadow-inner">
              <Zap className="w-6 h-6 opacity-40 animate-pulse" />
            </div>
            <p className="text-sm font-semibold text-slate-300">No open positions currently active.</p>
            <p className="text-slate-500 max-w-md mx-auto">
              Scanning live market feeds across [{activeStrategyInfo.symbols.join(', ')}] for {activeStrategyInfo.name === 'Strategy C' ? 'NY Killzone FVG & 3-EMA Trend setups' : activeStrategyInfo.name === 'Strategy B' ? 'SMC liquidity sweeps & Order Block setups' : 'momentum breakout setups'}.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile View: Clean Touch-Friendly Cards */}
            <div className="grid grid-cols-1 gap-3 md:hidden">
              {activePositions.map((pos) => {
                const entry = Number(pos.entry_price || pos.entryPrice || 0);
                const curr = Number(pos.current_price || pos.currentPrice || entry);
                const pnl = Number(pos.pnl || (pos.side === 'BUY' ? (curr - entry) * pos.quantity : (entry - curr) * pos.quantity));
                const isProfitable = pnl >= 0;

                return (
                  <div key={pos.id} className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-3 shadow-lg">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-black text-white text-base font-mono">{pos.symbol}</span>
                        {pos.paper_trade ? (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400 border border-amber-500/30 font-bold">
                            PAPER
                          </span>
                        ) : (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-bold">
                            LIVE
                          </span>
                        )}
                        <span className="text-[11px] px-2 py-0.5 rounded-md bg-slate-850 text-slate-300 border border-slate-700">
                          {pos.broker_name || pos.broker}
                        </span>
                      </div>
                      <span className={`inline-flex items-center gap-1 text-xs font-black px-2.5 py-1 rounded-xl ${
                        pos.side === 'BUY' ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30' : 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                      }`}>
                        {pos.side === 'BUY' ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
                        {pos.side}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-xs pt-2 border-t border-slate-900">
                      <div>
                        <span className="text-slate-500 text-[10px] block">Quantity</span>
                        <span className="font-mono text-slate-200 font-bold">{pos.quantity}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 text-[10px] block">Entry Price</span>
                        <span className="font-mono text-slate-200">{entry}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 text-[10px] block">Current Mark</span>
                        <span className="font-mono text-slate-200">{curr}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2.5 border-t border-slate-850">
                      <div>
                        <span className="text-slate-500 text-[10px] block">Unrealized P&L</span>
                        <span className={`font-mono font-black text-lg ${isProfitable ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {isProfitable ? '+' : ''}₹{pnl.toFixed(2)}
                        </span>
                      </div>

                      <button
                        onClick={() => handleSquareOff(pos)}
                        disabled={squaringOffId === pos.id}
                        className="px-4 py-2 text-xs font-bold rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-400 border border-rose-500/40 transition-all disabled:opacity-50"
                      >
                        {squaringOffId === pos.id ? 'Exiting...' : 'Square Off'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table View */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm text-slate-300">
                <thead className="text-xs uppercase bg-slate-950/80 text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="py-3 px-4">Symbol</th>
                    <th className="py-3 px-4">Broker</th>
                    <th className="py-3 px-4">Side</th>
                    <th className="py-3 px-4">Quantity</th>
                    <th className="py-3 px-4">Entry Price</th>
                    <th className="py-3 px-4">Current Price</th>
                    <th className="py-3 px-4 text-right">Unrealized P&L</th>
                    <th className="py-3 px-4 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 font-mono">
                  {activePositions.map((pos) => {
                    const entry = Number(pos.entry_price || pos.entryPrice || 0);
                    const curr = Number(pos.current_price || pos.currentPrice || entry);
                    const pnl = Number(pos.pnl || (pos.side === 'BUY' ? (curr - entry) * pos.quantity : (entry - curr) * pos.quantity));
                    const isProfitable = pnl >= 0;

                    return (
                      <tr key={pos.id} className="hover:bg-slate-800/40 transition-colors">
                        <td className="py-4 px-4 font-sans font-bold text-white">
                          {pos.symbol}
                        </td>
                        <td className="py-4 px-4 text-xs font-sans">
                          <span className="px-2.5 py-1 rounded-md bg-slate-800 text-slate-300 border border-slate-700">
                            {pos.broker_name || pos.broker}
                          </span>
                        </td>
                        <td className="py-4 px-4">
                          <span className={`inline-flex items-center gap-1 text-xs font-black px-2.5 py-1 rounded-lg ${
                            pos.side === 'BUY' ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30' : 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                          }`}>
                            {pos.side === 'BUY' ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
                            {pos.side}
                          </span>
                        </td>
                        <td className="py-4 px-4">{pos.quantity}</td>
                        <td className="py-4 px-4">{entry}</td>
                        <td className="py-4 px-4">{curr}</td>
                        <td className={`py-4 px-4 text-right font-black ${
                          isProfitable ? 'text-emerald-400' : 'text-rose-400'
                        }`}>
                          {isProfitable ? '+' : ''}₹{pnl.toFixed(2)}
                        </td>
                        <td className="py-4 px-4 text-center">
                          <button
                            onClick={() => handleSquareOff(pos)}
                            disabled={squaringOffId === pos.id}
                            className="px-3 py-1.5 text-xs font-bold rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-400 border border-rose-500/30 transition-all disabled:opacity-50"
                          >
                            {squaringOffId === pos.id ? 'Exiting...' : 'Square Off'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* 📜 RECENT EXECUTED TRADES LEDGER */}
      <div className="p-5 sm:p-7 rounded-3xl bg-slate-900/90 border border-slate-800 shadow-2xl backdrop-blur-xl space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <h2 className="text-base sm:text-lg font-bold text-white tracking-wide">
            Recent Executed Trades Ledger
          </h2>
          <span className="text-xs text-slate-500 font-mono">Real execution record</span>
        </div>

        {recentTrades.length === 0 ? (
          <div className="py-10 text-center text-slate-500 text-xs font-sans">
            No recent closed trades yet today. Real closed trades will display here automatically upon cycle execution.
          </div>
        ) : (
          <>
            {/* Mobile Trade Cards */}
            <div className="grid grid-cols-1 gap-2.5 md:hidden">
              {recentTrades.map((tr) => (
                <div key={tr.id} className="p-3.5 rounded-2xl bg-slate-950 border border-slate-850 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-white font-mono">{tr.symbol}</span>
                    <span className={`font-black font-mono text-sm ${Number(tr.pnl || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {Number(tr.pnl || 0) >= 0 ? '+' : ''}₹{Number(tr.pnl || 0).toFixed(2)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-slate-400 text-[11px]">
                    <span className="flex items-center gap-1.5">
                      <span className={`px-2 py-0.5 rounded font-bold ${tr.side === 'BUY' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-rose-500/20 text-rose-400'}`}>
                        {tr.side}
                      </span>
                      <span>Qty: {tr.quantity}</span>
                    </span>
                    <span>{tr.entry_price || tr.entry} &rarr; {tr.exit_price || tr.exit || '-'}</span>
                  </div>
                  <p className="text-[10px] text-slate-500 truncate">{tr.notes || 'Target Hit'}</p>
                </div>
              ))}
            </div>

            {/* Desktop Table View */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm text-slate-300">
                <thead className="text-xs uppercase bg-slate-950/80 text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="py-3 px-4">Symbol</th>
                    <th className="py-3 px-4">Broker</th>
                    <th className="py-3 px-4">Action</th>
                    <th className="py-3 px-4">Qty</th>
                    <th className="py-3 px-4">Entry / Exit</th>
                    <th className="py-3 px-4">Strategy Confluence Reason</th>
                    <th className="py-3 px-4 text-right">Realized P&L</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 font-mono">
                  {recentTrades.map((tr) => (
                    <tr key={tr.id} className="hover:bg-slate-800/40 transition-colors">
                      <td className="py-3.5 px-4 font-sans font-bold text-white">{tr.symbol}</td>
                      <td className="py-3.5 px-4 text-xs font-sans">
                        <span className="px-2.5 py-0.5 rounded-md bg-slate-800 text-slate-300 border border-slate-700">
                          {tr.broker_name || tr.broker}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className={`text-xs font-black ${tr.side === 'BUY' ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {tr.side}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">{tr.quantity}</td>
                      <td className="py-3.5 px-4 text-xs">
                        {tr.entry_price || tr.entry} &rarr; {tr.exit_price || tr.exit || '-'}
                      </td>
                      <td className="py-3.5 px-4 text-xs font-sans text-slate-400">{tr.notes || 'SMC Confluence Target Hit'}</td>
                      <td className={`py-3.5 px-4 text-right font-black ${Number(tr.pnl || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {Number(tr.pnl || 0) >= 0 ? '+' : ''}₹{Number(tr.pnl || 0).toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* ⚖️ STATUTORY REGULATORY & RISK DISCLAIMER FOOTER */}
      <footer className="mt-12 pt-8 pb-10 border-t border-slate-800/80 space-y-6">
        <div className="p-5 sm:p-6 rounded-2xl bg-slate-950/90 border border-slate-800/90 space-y-5 shadow-2xl">
          <div className="flex items-center justify-between flex-wrap gap-3 pb-4 border-b border-slate-850">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
                <ShieldAlert className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-xs font-black uppercase tracking-wider text-slate-200 flex items-center gap-2">
                  <span>Statutory Regulatory Notice & Financial Risk Disclosure</span>
                  <span className="text-[9px] font-mono font-bold bg-amber-500/20 text-amber-300 px-2 py-0.5 rounded border border-amber-500/30">
                    MANDATORY COMPLIANCE
                  </span>
                </h4>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Please read this statutory disclosure carefully before deploying automated quantitative trading systems or connecting broker API credentials.
                </p>
              </div>
            </div>
            <span className="text-[10px] font-mono font-bold bg-slate-900 text-slate-300 px-2.5 py-1 rounded-lg border border-slate-800">
              SOFTWARE PLATFORM • ZERO CUSTODY
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[11px] leading-relaxed text-slate-400">
            {/* Box 1: Non-Advisory Software Tool */}
            <div className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800/60 space-y-1.5">
              <div className="flex items-center gap-1.5 text-amber-400 font-bold text-xs">
                <span>1. Non-Advisory & Non-SEBI Advisory Disclosure</span>
              </div>
              <p>
                MyAlgo is strictly an institutional technological execution tool and algorithmic software bridge. It is <strong>NOT</strong> registered with SEBI (Securities and Exchange Board of India) or any global financial regulator as an Investment Advisor (IA), Research Analyst (RA), Portfolio Management Service (PMS), or Stock Broker. No feature, algorithm, quantitative signal, or metric within this system constitutes investment advice, stock tips, or solicitation to buy or sell securities, commodities, or derivatives.
              </p>
            </div>

            {/* Box 2: Substantial Capital & Volatility Risk */}
            <div className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800/60 space-y-1.5">
              <div className="flex items-center gap-1.5 text-rose-400 font-bold text-xs">
                <span>2. High Financial Capital & Leverage Risk</span>
              </div>
              <p>
                Trading in leveraged financial instruments (Crypto Perpetual Futures, NSE/BSE Equity Futures & Options, and Forex/CFDs) involves a high degree of risk and is not suitable for all investors. High leverage can amplify losses just as it can amplify gains. You may incur losses equal to or exceeding your total deposited capital. Past simulated performance and forward-tested metrics are purely hypothetical and do not guarantee future profits.
              </p>
            </div>

            {/* Box 3: Broker API Connectivity & Execution Disclaimers */}
            <div className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800/60 space-y-1.5">
              <div className="flex items-center gap-1.5 text-cyan-400 font-bold text-xs">
                <span>3. Third-Party Broker API & Execution Latency</span>
              </div>
              <p>
                All orders are dispatched directly to your private, self-managed exchange or broker account via official API endpoints using your personal API keys. The platform operators have zero access or custody of your funds. We accept no responsibility for API outages, broker scheduled downtime, network latency, order slippage, rejected orders, exchange trading pauses, or forced liquidations.
              </p>
            </div>

            {/* Box 4: User Sole Discretion & Complete Liability Waiver */}
            <div className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800/60 space-y-1.5">
              <div className="flex items-center gap-1.5 text-emerald-400 font-bold text-xs">
                <span>4. User Discretion & Full Liability Waiver</span>
              </div>
              <p>
                The user exercises 100% sole discretion and final authority over selecting strategies, symbols, timeframe candles, stop-loss rules, position sizes, and engaging the execution engine. By accessing this terminal or executing algorithmic cycles, the user expressly waives and holds harmless MyAlgo, its developers, and operators from any and all claims, financial losses, tax implications, or damages arising out of software usage.
              </p>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-850 flex flex-col sm:flex-row items-center justify-between gap-2 text-[10px] text-slate-500 font-mono">
            <span>&copy; 2026 MyAlgo Quantitative Trading Engine. Strictly Private Client Deployment.</span>
            <span>Risk-Defined Architecture &bull; 35% Dynamic Trailing SL Engine &bull; AES-256 Vault Scoped</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
