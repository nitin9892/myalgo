'use client';

import { useState, useEffect } from 'react';
import { 
  ShieldCheck, 
  Key, 
  Plus, 
  Trash2, 
  Power, 
  Copy, 
  Check, 
  LogOut, 
  Users, 
  Calendar,
  Lock,
  ArrowRight,
  AlertCircle,
  TrendingUp,
  TrendingDown,
  Play,
  BarChart3,
  Activity,
  Clock,
  Layers,
  RefreshCw,
  Zap,
  Coins,
  DollarSign,
  Receipt,
  Download,
  CheckCircle2
} from 'lucide-react';
import Link from 'next/link';
import { useModal } from '@/context/ModalContext';
import { NseBacktestPanel } from '@/components/india/NseBacktestPanel';

interface TokenItem {
  id: string;
  code: string;
  label: string;
  is_active: boolean;
  max_uses: number;
  used_count: number;
  expires_at: string | null;
  created_at: string;
  allowed_brokers?: ('OPENALGO' | 'UPSTOX' | 'ZERODHA' | 'DHAN' | 'ANGELONE')[];
  allowed_strategies?: ('NSE_EMA_MOMENTUM' | 'NSE_ORB_VWAP_ALPHA' | 'NSE_FVG_INSTITUTIONAL' | 'NSE_OPT_REGIME_SPREAD')[];
  allowed_timeframes?: ('1m' | '3m' | '5m' | '15m' | '30m' | '1h' | '1d' | '1wk')[];
  commission_rate?: number;
  plan_tier?: 'BASIC' | 'PRO' | 'PREMIUM' | 'INSTITUTIONAL';
}

interface CommissionRecord {
  userId: string;
  tokenCode: string;
  clientLabel: string;
  isActive: boolean;
  commissionRate: number;
  totalTrades: number;
  winningTrades: number;
  losingTrades: number;
  winRate: number;
  grossProfit: number;
  grossLoss: number;
  netProfit: number;
  todayPnl: number;
  commissionDue: number;
  settledCommission: number;
  pendingCommission: number;
  settlementStatus: 'SETTLED' | 'PENDING' | 'NO_PROFIT';
  lastSettledAt?: string | null;
  settlementNotes?: string;
  lastTradeTime?: string | null;
  virtualWalletBalance?: number;
  currency: string;
  createdAt: string;
}

interface CommissionSummary {
  totalClients: number;
  activeClients: number;
  totalNetProfit: number;
  totalCommissionDue: number;
  totalSettledCommission: number;
  totalPendingCommission: number;
  defaultRate: number;
}

export default function AdminPage() {
  const { showAlert, showConfirm } = useModal();
  const [isAdminLoggedIn, setIsAdminLoggedIn] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [adminEmail, setAdminEmail] = useState('');
  const [passcode, setPasscode] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  // Token Management State
  const [tokens, setTokens] = useState<TokenItem[]>([]);
  const [loadingTokens, setLoadingTokens] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Active Admin Tab State
  const [activeTab, setActiveTab] = useState<'TOKENS' | 'COMMISSIONS' | 'BACKTEST'>('TOKENS');

  // Client Profits & Commission State
  const [commissionReports, setCommissionReports] = useState<CommissionRecord[]>([]);
  const [commissionSummary, setCommissionSummary] = useState<CommissionSummary | null>(null);
  const [loadingCommissions, setLoadingCommissions] = useState(false);
  const [defaultCommissionRate, setDefaultCommissionRate] = useState<number>(20);
  const [commissionFilter, setCommissionFilter] = useState<'ALL' | 'PENDING' | 'PROFITABLE'>('ALL');
  const [savingRateUserId, setSavingRateUserId] = useState<string | null>(null);
  const [rateInputs, setRateInputs] = useState<Record<string, number>>({});

  // New Token Form State with Granular Permissions
  const [newTokenCode, setNewTokenCode] = useState('');
  const [newTokenLabel, setNewTokenLabel] = useState('');
  const [maxUses, setMaxUses] = useState(10);
  const [expiryDays, setExpiryDays] = useState(30);
  const [allowedTimeframes, setAllowedTimeframes] = useState<('1m' | '3m' | '5m' | '15m' | '30m' | '1h' | '1d' | '1wk')[]>([
    '1m',
    '3m',
    '5m',
    '15m',
    '30m',
    '1h',
    '1d',
    '1wk',
  ]);
  const [allowedBrokers, setAllowedBrokers] = useState<('OPENALGO' | 'UPSTOX' | 'ZERODHA' | 'DHAN' | 'ANGELONE')[]>([
    'OPENALGO',
    'UPSTOX',
    'ZERODHA',
    'DHAN',
    'ANGELONE',
  ]);
  const [allowedStrategies, setAllowedStrategies] = useState<
    ('NSE_EMA_MOMENTUM' | 'NSE_ORB_VWAP_ALPHA' | 'NSE_FVG_INSTITUTIONAL' | 'NSE_OPT_REGIME_SPREAD')[]
  >(['NSE_EMA_MOMENTUM', 'NSE_ORB_VWAP_ALPHA', 'NSE_FVG_INSTITUTIONAL', 'NSE_OPT_REGIME_SPREAD']);
  const [tokenCommissionRate, setTokenCommissionRate] = useState<number>(20);
  const [planTier, setPlanTier] = useState<'BASIC' | 'PRO' | 'PREMIUM' | 'INSTITUTIONAL'>('PRO');
  const [creatingToken, setCreatingToken] = useState(false);

  // Helper to attach verified HMAC Bearer token to all admin requests
  const getAdminAuthHeaders = (overrideToken?: string) => {
    const token = overrideToken || (typeof window !== 'undefined' ? localStorage.getItem('myalgo_admin_token') || '' : '');
    return {
      'Authorization': `Bearer ${token}`,
      'x-admin-token': token,
    };
  };

  useEffect(() => {
    // Cryptographically verify admin session against server on page load
    const verifySession = async () => {
      const savedToken = localStorage.getItem('myalgo_admin_token');
      if (!savedToken) {
        setIsAdminLoggedIn(false);
        setCheckingAuth(false);
        return;
      }

      try {
        const res = await fetch('/api/admin/verify', {
          headers: getAdminAuthHeaders(savedToken),
        });
        const data = await res.json();
        if (data.success && data.authorized && data.email) {
          setIsAdminLoggedIn(true);
          setAdminEmail(data.email);
          fetchTokens(savedToken);
          fetchCommissions(savedToken);
        } else {
          handleAdminLogout();
        }
      } catch {
        handleAdminLogout();
      } finally {
        setCheckingAuth(false);
      }
    };

    verifySession();
  }, []);

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoggingIn(true);

    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: adminEmail.trim(), passcode }),
      });
      const data = await res.json();
      if (data.success && data.token) {
        localStorage.setItem('myalgo_admin_token', data.token);
        localStorage.setItem('myalgo_admin_email', data.adminEmail || adminEmail.trim());
        setIsAdminLoggedIn(true);
        setAdminEmail(data.adminEmail || adminEmail.trim());
        setPasscode('');
        fetchTokens(data.token);
        fetchCommissions(data.token);
      } else {
        setLoginError(data.message || 'Login failed: Invalid credentials');
      }
    } catch {
      setLoginError('Server connection error');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleAdminLogout = () => {
    localStorage.removeItem('myalgo_admin_token');
    localStorage.removeItem('myalgo_admin_email');
    document.cookie = 'myalgo_admin_token=; Path=/; Expires=Thu, 01 Jan 1970 00:00:01 GMT;';
    document.cookie = 'myalgo_admin_session=; Path=/; Expires=Thu, 01 Jan 1970 00:00:01 GMT;';
    setIsAdminLoggedIn(false);
    setAdminEmail('');
    setPasscode('');
  };

  const fetchTokens = async (overrideToken?: string) => {
    setLoadingTokens(true);
    try {
      const res = await fetch('/api/admin/tokens', {
        headers: getAdminAuthHeaders(overrideToken),
      });
      if (res.status === 401) {
        handleAdminLogout();
        return;
      }
      const data = await res.json();
      if (data.tokens) {
        setTokens(data.tokens);
      }
    } catch (err) {
      console.error('Failed to load tokens', err);
    } finally {
      setLoadingTokens(false);
    }
  };

  const generateRandomCode = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = 'ALGO-';
    for (let i = 0; i < 4; i++) code += chars.charAt(Math.floor(Math.random() * chars.length));
    code += '-';
    for (let i = 0; i < 4; i++) code += chars.charAt(Math.floor(Math.random() * chars.length));
    setNewTokenCode(code);
  };

  const handleCreateToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTokenCode) return;
    setCreatingToken(true);
    try {
      const res = await fetch('/api/admin/tokens', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          ...getAdminAuthHeaders(),
        },
        body: JSON.stringify({
          code: newTokenCode,
          label: newTokenLabel || 'Trader Access',
          max_uses: maxUses,
          expires_in_days: expiryDays,
          adminEmail,
          allowed_brokers: allowedBrokers,
          allowed_strategies: allowedStrategies,
          allowed_timeframes: allowedTimeframes,
          commission_rate: tokenCommissionRate,
          plan_tier: planTier,
        }),
      });
      if (res.status === 401) {
        handleAdminLogout();
        return;
      }
      const data = await res.json();
      if (data.success) {
        await showAlert({
          title: 'Access Code Generated',
          message: `Access code [${newTokenCode}] generated successfully!`,
          type: 'success',
        });
        setNewTokenCode('');
        setNewTokenLabel('');
        fetchTokens();
      } else {
        await showAlert({
          title: 'Token Generation Failed',
          message: data.error || 'Failed to create token',
          type: 'danger',
        });
      }
    } catch (err: any) {
      await showAlert({
        title: 'Error',
        message: err.message,
        type: 'danger',
      });
    } finally {
      setCreatingToken(false);
    }
  };

  const handleToggleActive = async (id: string, currentStatus: boolean) => {
    try {
      const res = await fetch('/api/admin/tokens', {
        method: 'PATCH',
        headers: { 
          'Content-Type': 'application/json',
          ...getAdminAuthHeaders(),
        },
        body: JSON.stringify({ id, is_active: !currentStatus, adminEmail }),
      });
      if (res.status === 401) {
        handleAdminLogout();
        return;
      }
      if (res.ok) {
        setTokens((prev) =>
          prev.map((t) => (t.id === id ? { ...t, is_active: !currentStatus } : t))
        );
        await showAlert({
          title: !currentStatus ? 'Access Code Activated' : 'Access Code Paused / Disabled',
          message: !currentStatus 
            ? 'Access code is now active.' 
            : 'Access code has been paused/revoked. Any user on this access code will be automatically logged out within seconds.',
          type: !currentStatus ? 'success' : 'warning',
        });
        fetchTokens();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const copyCode = (code: string, id: string) => {
    navigator.clipboard.writeText(code);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const fetchCommissions = async (overrideToken?: string) => {
    setLoadingCommissions(true);
    try {
      const res = await fetch('/api/admin/commissions', {
        headers: getAdminAuthHeaders(overrideToken),
      });
      if (res.status === 401) {
        handleAdminLogout();
        return;
      }
      const data = await res.json();
      if (data.success) {
        setCommissionReports(data.reports || []);
        setCommissionSummary(data.summary || null);
        if (data.summary?.defaultRate) {
          setDefaultCommissionRate(data.summary.defaultRate);
        }
        const initialRates: Record<string, number> = {};
        (data.reports || []).forEach((r: CommissionRecord) => {
          initialRates[r.userId] = r.commissionRate;
        });
        setRateInputs(initialRates);
      }
    } catch (err) {
      console.error('Failed to load commissions:', err);
    } finally {
      setLoadingCommissions(false);
    }
  };

  const handleUpdateDefaultRate = async () => {
    try {
      const res = await fetch('/api/admin/commissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
        body: JSON.stringify({ action: 'UPDATE_DEFAULT_RATE', defaultRate: defaultCommissionRate }),
      });
      if (res.status === 401) {
        handleAdminLogout();
        return;
      }
      const data = await res.json();
      if (data.success) {
        setCommissionReports(data.reports || []);
        setCommissionSummary(data.summary || null);
        await showAlert({
          title: 'Commission Rate Updated',
          message: `Global default commission rate successfully updated to ${defaultCommissionRate}%.`,
          type: 'success',
        });
      }
    } catch (err: any) {
      await showAlert({ title: 'Error', message: err.message, type: 'danger' });
    }
  };

  const handleUpdateUserRate = async (userId: string) => {
    const newRate = rateInputs[userId];
    if (newRate === undefined || isNaN(newRate)) return;
    setSavingRateUserId(userId);
    try {
      const res = await fetch('/api/admin/commissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
        body: JSON.stringify({ action: 'UPDATE_USER_RATE', userId, commissionRate: newRate }),
      });
      if (res.status === 401) {
        handleAdminLogout();
        return;
      }
      const data = await res.json();
      if (data.success) {
        setCommissionReports(data.reports || []);
        setCommissionSummary(data.summary || null);
        await showAlert({
          title: 'Client Commission Rate Saved',
          message: `Commission rate for client ${userId} set to ${newRate}%.`,
          type: 'success',
        });
      }
    } catch (err: any) {
      await showAlert({ title: 'Error', message: err.message, type: 'danger' });
    } finally {
      setSavingRateUserId(null);
    }
  };

  const handleSettleCommission = async (record: CommissionRecord) => {
    const confirmed = await showConfirm({
      title: `Settle Commission for ${record.clientLabel}`,
      message: `Mark ₹${record.pendingCommission.toLocaleString('en-IN')} commission as settled/collected for client ${record.tokenCode}? Total net profit generated by this user: ₹${record.netProfit.toLocaleString('en-IN')}.`,
      type: 'warning',
      confirmText: 'Mark Settled & Collected',
    });
    if (!confirmed) return;

    try {
      const res = await fetch('/api/admin/commissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
        body: JSON.stringify({
          action: 'SETTLE_USER_COMMISSION',
          userId: record.userId,
          settledAmount: record.commissionDue,
          notes: `Settled on ${new Date().toLocaleDateString('en-IN')}`,
        }),
      });
      if (res.status === 401) {
        handleAdminLogout();
        return;
      }
      const data = await res.json();
      if (data.success) {
        setCommissionReports(data.reports || []);
        setCommissionSummary(data.summary || null);
        await showAlert({
          title: 'Commission Settled',
          message: `Successfully settled ₹${record.pendingCommission.toLocaleString('en-IN')} commission from client ${record.clientLabel}.`,
          type: 'success',
        });
      }
    } catch (err: any) {
      await showAlert({ title: 'Error', message: err.message, type: 'danger' });
    }
  };

  const handleExportCommissionCSV = () => {
    if (!commissionReports.length) return;
    const headers = [
      'Client Code',
      'Client Label',
      'Status',
      'Trades Count',
      'Win Rate %',
      'Gross Profit (INR)',
      'Gross Loss (INR)',
      'Net Profit (INR)',
      'Commission Rate %',
      'Commission Due (INR)',
      'Settled Commission (INR)',
      'Pending Commission (INR)',
      'Settlement Status',
      'Last Trade Time',
    ];

    const rows = commissionReports.map((r) => [
      r.tokenCode,
      `"${r.clientLabel}"`,
      r.isActive ? 'ACTIVE' : 'REVOKED',
      r.totalTrades,
      `${r.winRate}%`,
      r.grossProfit,
      r.grossLoss,
      r.netProfit,
      `${r.commissionRate}%`,
      r.commissionDue,
      r.settledCommission,
      r.pendingCommission,
      r.settlementStatus,
      `"${r.lastTradeTime || '-'}"`,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `algo_client_commissions_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // 0. Security Verification State
  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-2 border-cyan-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs text-slate-400 font-mono">Verifying Master Security Credentials...</p>
        </div>
      </div>
    );
  }

  // 1. Admin Login Screen
  if (!isAdminLoggedIn) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center p-4">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-3xl p-8 shadow-2xl space-y-6">
          <div className="text-center space-y-2">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-cyan-500 to-blue-600 mx-auto flex items-center justify-center shadow-lg shadow-cyan-500/20 mb-3">
              <ShieldCheck className="w-7 h-7 text-white" />
            </div>
            <h1 className="text-2xl font-bold text-white">Master Admin Portal</h1>
            <p className="text-xs text-slate-400">
              Restricted portal. Authorized personnel and verified administrators only.
            </p>
          </div>

          <form onSubmit={handleAdminLogin} className="space-y-4">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-300">Admin Email</label>
              <input
                type="email"
                value={adminEmail}
                onChange={(e) => setAdminEmail(e.target.value)}
                placeholder="Enter authorized admin email"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white text-sm focus:border-cyan-500 focus:outline-none"
                required
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-300">Admin Passcode</label>
              <input
                type="password"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="Enter admin passcode"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white text-sm focus:border-cyan-500 focus:outline-none"
                required
              />
            </div>

            {loginError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{loginError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loggingIn}
              className="w-full py-2.5 rounded-xl bg-[#2962ff] hover:bg-blue-500 text-white font-black text-sm transition-all shadow-[0_0_24px_rgba(41,98,255,0.45)] disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {loggingIn ? 'Authenticating...' : 'Sign In as Admin'}
            </button>
          </form>

          <div className="text-center pt-2">
            <Link href="/" className="text-xs text-zinc-400 hover:text-white">
              &larr; Back to Trading Terminal
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // 2. Admin Management Dashboard
  return (
    <div className="max-w-6xl mx-auto space-y-8">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#1b2232]">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-[#ffb020]" />
            <h1 className="text-2xl font-black text-white">AI Quant India • Master Admin Desk</h1>
          </div>
          <p className="text-xs text-zinc-400 mt-1">
            Logged in as <span className="text-[#60a5fa] font-mono font-bold">{adminEmail}</span>. Full governance over SaaS access tokens, client ledger &amp; NSE backtesting.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="px-3.5 py-1.5 rounded-lg bg-[#0c1018] hover:bg-[#141c2c] text-zinc-200 text-xs font-mono font-bold border border-[#222c42]"
          >
            OPEN TERMINAL &rarr;
          </Link>
          <button
            onClick={handleAdminLogout}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#ff3b5c]/15 hover:bg-[#ff3b5c] text-[#ff6b84] hover:text-white text-xs font-mono font-bold border border-[#ff3b5c]/40 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" /> SIGN OUT
          </button>
        </div>
      </div>

      {/* Admin Feature Navigation Tabs */}
      <div className="flex items-center gap-3 border-b border-[#1b2232] pb-3 flex-wrap">
        <button
          type="button"
          onClick={() => setActiveTab('TOKENS')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-mono font-bold transition-all ${
            activeTab === 'TOKENS'
              ? 'bg-[#2962ff] text-white shadow-[0_0_20px_rgba(41,98,255,0.45)] font-black'
              : 'text-zinc-400 hover:text-white hover:bg-[#07090f] border border-[#1b2232]'
          }`}
        >
          <Key className="w-4 h-4" />
          <span>ACCESS CODE COMMAND CENTER</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('COMMISSIONS');
            fetchCommissions();
          }}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-mono font-bold transition-all ${
            activeTab === 'COMMISSIONS'
              ? 'bg-[#00e676] text-black shadow-[0_0_20px_rgba(0,230,118,0.4)] font-black'
              : 'text-zinc-400 hover:text-white hover:bg-[#07090f] border border-[#1b2232]'
          }`}
        >
          <DollarSign className="w-4 h-4" />
          <span>CLIENT EARNINGS &amp; COMMISSIONS</span>
          {commissionSummary && commissionSummary.totalPendingCommission > 0 && (
            <span className="text-[10px] bg-black/80 text-[#00e676] font-mono font-black px-2 py-0.5 rounded border border-[#00e676]/50">
              ₹{commissionSummary.totalPendingCommission.toLocaleString('en-IN')} Due
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('BACKTEST')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-mono font-bold transition-all ${
            activeTab === 'BACKTEST'
              ? 'bg-[#ffb020] text-black shadow-[0_0_20px_rgba(255,176,32,0.4)] font-black'
              : 'text-zinc-400 hover:text-white hover:bg-[#07090f] border border-[#1b2232]'
          }`}
        >
          <TrendingUp className="w-4 h-4" />
          <span>NSE QUANT BACKTEST LAB</span>
          <span className="text-[10px] bg-black/80 px-2 py-0.5 rounded text-[#ffb020] border border-[#ffb020]/40 font-mono font-bold">
            ADMIN
          </span>
        </button>
      </div>

      {/* TAB 1: ACCESS CODES MANAGER */}
      {activeTab === 'TOKENS' && (
        <div className="space-y-8">
          {/* Generate New Access Code Form */}
          <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-4 shadow-xl">
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <Plus className="w-5 h-5 text-emerald-400" /> Generate New Access Code
            </h2>

            <form onSubmit={handleCreateToken} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-slate-300">Access Code</label>
                    <button
                      type="button"
                      onClick={generateRandomCode}
                      className="text-[11px] text-cyan-400 hover:underline"
                    >
                      Auto-Generate
                    </button>
                  </div>
                  <input
                    type="text"
                    value={newTokenCode}
                    onChange={(e) => setNewTokenCode(e.target.value.toUpperCase())}
                    placeholder="e.g. ALGO-TRADER-99"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono text-xs focus:border-cyan-500 focus:outline-none uppercase"
                    required
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-300">Trader Label / Client Name</label>
                  <input
                    type="text"
                    value={newTokenLabel}
                    onChange={(e) => setNewTokenLabel(e.target.value)}
                    placeholder="e.g. Kapil - Pro Trader"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white text-xs focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-300">Max Device Uses</label>
                  <input
                    type="number"
                    value={maxUses}
                    onChange={(e) => setMaxUses(Number(e.target.value))}
                    min="1"
                    max="9999"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono text-xs focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-300">Valid For (Rental Period)</label>
                  <select
                    value={expiryDays}
                    onChange={(e) => setExpiryDays(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white text-xs focus:border-cyan-500 focus:outline-none font-semibold"
                  >
                    <option value={7}>7 Days (Trial)</option>
                    <option value={30}>30 Days (Monthly Rent)</option>
                    <option value={90}>90 Days (Quarterly Plan)</option>
                    <option value={180}>180 Days (Half-Yearly)</option>
                    <option value={365}>365 Days (Annual)</option>
                    <option value={9999}>Lifetime License</option>
                  </select>
                </div>
              </div>

              {/* Granular License Permissions & Commission */}
              <div className="pt-3 border-t border-slate-800/80 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                {/* 1. Allowed Brokers */}
                <div className="space-y-1.5 p-3 rounded-xl bg-slate-950/60 border border-slate-800">
                  <span className="text-[11px] font-bold text-slate-300 block">Allowed Brokers (Client License)</span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {[
                      { id: 'OPENALGO' as const, label: 'OpenAlgo', color: 'text-cyan-400 border-cyan-500/40 bg-cyan-500/10' },
                      { id: 'UPSTOX' as const, label: 'Upstox', color: 'text-emerald-400 border-emerald-500/40 bg-emerald-500/10' },
                      { id: 'ZERODHA' as const, label: 'Zerodha', color: 'text-blue-400 border-blue-500/40 bg-blue-500/10' },
                      { id: 'DHAN' as const, label: 'DhanHQ', color: 'text-amber-400 border-amber-500/40 bg-amber-500/10' },
                      { id: 'ANGELONE' as const, label: 'AngelOne', color: 'text-purple-400 border-purple-500/40 bg-purple-500/10' },
                    ].map((b) => {
                      const isSel = allowedBrokers.includes(b.id);
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => {
                            if (isSel) {
                              if (allowedBrokers.length > 1) setAllowedBrokers(allowedBrokers.filter(x => x !== b.id));
                            } else {
                              setAllowedBrokers([...allowedBrokers, b.id]);
                            }
                          }}
                          className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all ${
                            isSel ? b.color : 'text-slate-500 border-slate-800 bg-slate-900'
                          }`}
                        >
                          {isSel ? '✓ ' : '+ '}{b.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 2. Allowed Strategies */}
                <div className="space-y-1.5 p-3 rounded-xl bg-slate-950/60 border border-slate-800">
                  <span className="text-[11px] font-bold text-slate-300 block">Allowed Strategies</span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {[
                      { id: 'NSE_EMA_MOMENTUM' as const, label: 'EMA Momentum' },
                      { id: 'NSE_ORB_VWAP_ALPHA' as const, label: 'ORB VWAP' },
                      { id: 'NSE_FVG_INSTITUTIONAL' as const, label: 'FVG Smart Money' },
                      { id: 'NSE_OPT_REGIME_SPREAD' as const, label: 'Option Spread' },
                    ].map((st) => {
                      const isSel = allowedStrategies.includes(st.id);
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => {
                            if (isSel) {
                              if (allowedStrategies.length > 1) setAllowedStrategies(allowedStrategies.filter(x => x !== st.id));
                            } else {
                              setAllowedStrategies([...allowedStrategies, st.id]);
                            }
                          }}
                          className={`px-2 py-1 rounded-lg text-[11px] font-semibold border transition-all ${
                            isSel ? 'text-emerald-300 border-emerald-500/40 bg-emerald-500/10' : 'text-slate-500 border-slate-800 bg-slate-900'
                          }`}
                        >
                          {isSel ? '✓ ' : '+ '}{st.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 3. Allowed Timeframes */}
                <div className="space-y-1.5 p-3 rounded-xl bg-slate-950/60 border border-slate-800">
                  <span className="text-[11px] font-bold text-slate-300 block">Allowed Timeframes</span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {(['1m', '3m', '5m', '15m', '30m', '1h', '1d', '1wk'] as const).map((tf) => {
                      const isSel = allowedTimeframes.includes(tf);
                      return (
                        <button
                          key={tf}
                          type="button"
                          onClick={() => {
                            if (isSel) {
                              if (allowedTimeframes.length > 1) {
                                setAllowedTimeframes(allowedTimeframes.filter((x) => x !== tf));
                              }
                            } else {
                              setAllowedTimeframes([...allowedTimeframes, tf]);
                            }
                          }}
                          className={`px-2 py-1 rounded-lg text-[11px] font-mono font-semibold border transition-all ${
                            isSel
                              ? 'text-cyan-300 border-cyan-500/40 bg-cyan-500/10'
                              : 'text-slate-500 border-slate-800 bg-slate-900'
                          }`}
                        >
                          {isSel ? '✓ ' : '+ '}
                          {tf}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 4. Commission Rate, Plan Tier & Create Button */}
                <div className="space-y-2 p-3 rounded-xl bg-slate-950/60 border border-slate-800 flex flex-col justify-between gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <label className="text-[10px] font-bold text-slate-300 block mb-1">SaaS Plan Tier</label>
                      <select
                        value={planTier}
                        onChange={(e) => setPlanTier(e.target.value as any)}
                        className="px-2 py-1 rounded-lg bg-slate-900 border border-slate-800 text-cyan-300 font-bold text-xs"
                      >
                        <option value="BASIC">BASIC</option>
                        <option value="PRO">PRO</option>
                        <option value="PREMIUM">PREMIUM</option>
                        <option value="INSTITUTIONAL">INSTITUTIONAL</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-300 block mb-1">Comm %</label>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min="0"
                          max="50"
                          value={tokenCommissionRate}
                          onChange={(e) => setTokenCommissionRate(Number(e.target.value))}
                          className="w-14 px-2 py-1 rounded-lg bg-slate-900 border border-slate-800 text-white font-mono font-bold text-xs focus:border-cyan-500"
                        />
                        <span className="text-xs text-slate-400 font-bold">%</span>
                      </div>
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={creatingToken}
                    className="w-full py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs transition-all shadow-lg shadow-emerald-500/20 active:scale-95 disabled:opacity-50"
                  >
                    {creatingToken ? 'Generating...' : '⚡ Generate License'}
                  </button>
                </div>
              </div>
            </form>
          </div>

          {/* Access Codes Table */}
          <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <Key className="w-5 h-5 text-emerald-400" /> Active Access Tokens & Licenses ({tokens.length})
              </h2>
              <button
                onClick={() => fetchTokens()}
                className="text-xs text-cyan-400 hover:underline flex items-center gap-1"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Refresh List
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm text-slate-300">
                <thead className="text-xs uppercase bg-slate-950/60 text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="py-3 px-4">Code</th>
                    <th className="py-3 px-4">Client Label</th>
                    <th className="py-3 px-4">Brokers</th>
                    <th className="py-3 px-4">Strategies</th>
                    <th className="py-3 px-4">Comm %</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Uses</th>
                    <th className="py-3 px-4">Expires</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800 font-mono text-xs">
                  {tokens.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-800/40 transition-colors">
                      <td className="py-3.5 px-4 font-bold text-white flex items-center gap-2">
                        <span className="font-mono text-emerald-400">{t.code}</span>
                        <button
                          onClick={() => copyCode(t.code, t.id)}
                          className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white transition-colors"
                          title="Copy Code"
                        >
                          {copiedId === t.id ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                      </td>
                      <td className="py-3.5 px-4 font-sans text-slate-300 font-medium">{t.label}</td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-1 flex-wrap">
                          {(t.allowed_brokers || ['OPENALGO', 'UPSTOX', 'ZERODHA', 'DHAN', 'ANGELONE']).map((b) => (
                            <span
                              key={b}
                              className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${
                                b === 'OPENALGO'
                                  ? 'text-cyan-300 border-cyan-500/30 bg-cyan-500/10'
                                  : b === 'DHAN'
                                  ? 'text-amber-300 border-amber-500/30 bg-amber-500/10'
                                  : b === 'UPSTOX'
                                  ? 'text-emerald-300 border-emerald-500/30 bg-emerald-500/10'
                                  : b === 'ZERODHA'
                                  ? 'text-blue-300 border-blue-500/30 bg-blue-500/10'
                                  : 'text-purple-300 border-purple-500/30 bg-purple-500/10'
                              }`}
                            >
                              {b}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-1 flex-wrap">
                          {(t.allowed_strategies || ['NSE_EMA_MOMENTUM', 'NSE_ORB_VWAP_ALPHA', 'NSE_FVG_INSTITUTIONAL', 'NSE_OPT_REGIME_SPREAD']).map((st) => (
                            <span key={st} className="px-1.5 py-0.5 rounded text-[9px] font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20">
                              {st.replace('NSE_', '')}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-emerald-400 font-bold">{t.commission_rate ?? 20}%</td>
                      <td className="py-3.5 px-4">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          t.is_active
                            ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                            : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                        }`}>
                          {t.is_active ? 'ACTIVE' : 'REVOKED'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">{t.used_count || 0} / {t.max_uses}</td>
                      <td className="py-3.5 px-4 font-sans text-slate-400 text-xs">
                        {t.expires_at ? new Date(t.expires_at).toLocaleDateString() : 'Never'}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          onClick={() => handleToggleActive(t.id, t.is_active)}
                          className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                            t.is_active
                              ? 'bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30'
                              : 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                          }`}
                        >
                          {t.is_active ? 'Revoke (Block)' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: CLIENT EARNINGS & COMMISSIONS COMMAND CENTER */}
      {activeTab === 'COMMISSIONS' && (
        <div className="space-y-6">
          {/* Top 4 Commission KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Total Client Profits */}
            <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 shadow-xl space-y-1">
              <div className="flex items-center justify-between text-slate-400 text-xs font-semibold">
                <span>Client Net Earnings</span>
                <TrendingUp className="w-4 h-4 text-emerald-400" />
              </div>
              <div className="text-2xl font-black font-mono text-emerald-400">
                ₹{commissionSummary ? commissionSummary.totalNetProfit.toLocaleString('en-IN') : '0.00'}
              </div>
              <p className="text-[11px] text-slate-500">
                Total net profits made by all active clients
              </p>
            </div>

            {/* Pending Commission to Collect */}
            <div className="p-5 rounded-2xl bg-gradient-to-tr from-slate-900 via-amber-950/20 to-slate-900 border border-amber-500/40 shadow-xl space-y-1">
              <div className="flex items-center justify-between text-amber-400 text-xs font-semibold">
                <span>Commission Due to You</span>
                <Coins className="w-4 h-4 text-amber-400 animate-pulse" />
              </div>
              <div className="text-2xl font-black font-mono text-amber-300">
                ₹{commissionSummary ? commissionSummary.totalPendingCommission.toLocaleString('en-IN') : '0.00'}
              </div>
              <p className="text-[11px] text-amber-400/80">
                Pending profit-share commission to collect
              </p>
            </div>

            {/* Settled / Realized Commission */}
            <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 shadow-xl space-y-1">
              <div className="flex items-center justify-between text-slate-400 text-xs font-semibold">
                <span>Settled Commissions</span>
                <Receipt className="w-4 h-4 text-teal-400" />
              </div>
              <div className="text-2xl font-black font-mono text-teal-400">
                ₹{commissionSummary ? commissionSummary.totalSettledCommission.toLocaleString('en-IN') : '0.00'}
              </div>
              <p className="text-[11px] text-slate-500">
                Already collected & settled in your account
              </p>
            </div>

            {/* Total Clients / Renters */}
            <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 shadow-xl space-y-1">
              <div className="flex items-center justify-between text-slate-400 text-xs font-semibold">
                <span>Total Client Passes</span>
                <Users className="w-4 h-4 text-cyan-400" />
              </div>
              <div className="text-2xl font-black font-mono text-white">
                {commissionSummary?.activeClients || 0} <span className="text-sm font-normal text-slate-500">/ {commissionSummary?.totalClients || 0} Active</span>
              </div>
              <p className="text-[11px] text-slate-500">
                Default Rate: {commissionSummary?.defaultRate || 20}% profit cut
              </p>
            </div>
          </div>

          {/* Global Commission Setting & Controls Ribbon */}
          <div className="p-4 sm:p-5 rounded-2xl bg-slate-900 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xl">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
                <DollarSign className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  Global Default Profit Share Commission
                </h3>
                <p className="text-xs text-slate-400">
                  Standard cut charged from every client on their net profitable trades.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-auto">
              <div className="flex items-center bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 focus-within:border-emerald-500">
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={defaultCommissionRate}
                  onChange={(e) => setDefaultCommissionRate(Number(e.target.value))}
                  className="w-14 bg-transparent text-white font-mono font-bold text-sm outline-none text-center"
                />
                <span className="text-xs font-bold text-slate-400">%</span>
              </div>
              <button
                type="button"
                onClick={handleUpdateDefaultRate}
                className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold text-xs transition-all shadow-md active:scale-95"
              >
                Save Global Rate
              </button>
            </div>
          </div>

          {/* Client Breakdown Table */}
          <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-4 shadow-xl">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Receipt className="w-5 h-5 text-emerald-400" />
                <h2 className="text-lg font-bold text-white">Client Performance & Commission Ledger</h2>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {/* Filter buttons */}
                <div className="flex items-center bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs">
                  <button
                    onClick={() => setCommissionFilter('ALL')}
                    className={`px-3 py-1 rounded-lg font-bold transition-all ${
                      commissionFilter === 'ALL' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    All ({commissionReports.length})
                  </button>
                  <button
                    onClick={() => setCommissionFilter('PENDING')}
                    className={`px-3 py-1 rounded-lg font-bold transition-all ${
                      commissionFilter === 'PENDING' ? 'bg-amber-500/20 text-amber-300' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Pending Due ({commissionReports.filter((r) => r.settlementStatus === 'PENDING').length})
                  </button>
                  <button
                    onClick={() => setCommissionFilter('PROFITABLE')}
                    className={`px-3 py-1 rounded-lg font-bold transition-all ${
                      commissionFilter === 'PROFITABLE' ? 'bg-emerald-500/20 text-emerald-300' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    In Profit ({commissionReports.filter((r) => r.netProfit > 0).length})
                  </button>
                </div>

                <button
                  onClick={() => fetchCommissions()}
                  disabled={loadingCommissions}
                  className="p-2 rounded-xl bg-slate-950 border border-slate-800 hover:bg-slate-800 text-slate-300 hover:text-white transition-all"
                  title="Refresh Client Commissions"
                >
                  <RefreshCw className={`w-4 h-4 ${loadingCommissions ? 'animate-spin' : ''}`} />
                </button>

                <button
                  onClick={handleExportCommissionCSV}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 hover:bg-slate-800 text-slate-300 hover:text-white text-xs font-semibold transition-all"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export CSV</span>
                </button>
              </div>
            </div>

            {/* Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm text-slate-300">
                <thead className="text-xs uppercase bg-slate-950/60 text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="py-3 px-3">Client Token</th>
                    <th className="py-3 px-3">Label</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3 text-center">Trades / Win Rate</th>
                    <th className="py-3 px-3 text-right">Net Profit</th>
                    <th className="py-3 px-3 text-center">Commission Cut %</th>
                    <th className="py-3 px-3 text-right">Commission Due</th>
                    <th className="py-3 px-3 text-center">Settlement</th>
                    <th className="py-3 px-3 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 font-mono text-xs">
                  {commissionReports
                    .filter((r) => {
                      if (commissionFilter === 'PENDING') return r.settlementStatus === 'PENDING';
                      if (commissionFilter === 'PROFITABLE') return r.netProfit > 0;
                      return true;
                    })
                    .map((r) => {
                      const isPending = r.settlementStatus === 'PENDING';
                      const isSettled = r.settlementStatus === 'SETTLED';

                      return (
                        <tr key={r.userId} className="hover:bg-slate-800/30 transition-colors">
                          <td className="py-3.5 px-3 font-bold text-white font-mono">
                            <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-cyan-400">
                              {r.tokenCode}
                            </span>
                          </td>
                          <td className="py-3.5 px-3 font-sans font-medium text-slate-200">
                            {r.clientLabel}
                          </td>
                          <td className="py-3.5 px-3 font-sans">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              r.isActive ? 'bg-emerald-500/20 text-emerald-400' : 'bg-rose-500/20 text-rose-400'
                            }`}>
                              {r.isActive ? 'ACTIVE' : 'REVOKED'}
                            </span>
                          </td>
                          <td className="py-3.5 px-3 text-center font-sans">
                            <span className="text-white font-bold">{r.totalTrades}</span> trades
                            <span className="text-slate-500 text-[11px] block">{r.winRate}% Win Rate</span>
                          </td>
                          <td className={`py-3.5 px-3 text-right font-bold ${
                            r.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}>
                            {r.netProfit >= 0 ? '+' : ''}₹{r.netProfit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </td>
                          <td className="py-3.5 px-3 text-center">
                            <div className="inline-flex items-center gap-1 bg-slate-950 px-2 py-1 rounded-lg border border-slate-800">
                              <input
                                type="number"
                                min="0"
                                max="100"
                                value={rateInputs[r.userId] ?? r.commissionRate}
                                onChange={(e) => {
                                  const val = Number(e.target.value);
                                  setRateInputs((prev) => ({ ...prev, [r.userId]: val }));
                                }}
                                className="w-10 bg-transparent text-white font-mono font-bold text-xs outline-none text-center"
                              />
                              <span className="text-[10px] text-slate-400">%</span>
                              <button
                                type="button"
                                onClick={() => handleUpdateUserRate(r.userId)}
                                disabled={savingRateUserId === r.userId}
                                className="p-1 rounded bg-slate-800 hover:bg-emerald-600 hover:text-slate-950 text-slate-300 transition-colors"
                                title="Save custom rate for this user"
                              >
                                <Check className="w-3 h-3" />
                              </button>
                            </div>
                          </td>
                          <td className="py-3.5 px-3 text-right font-bold text-amber-300">
                            {r.commissionDue > 0 ? `₹${r.commissionDue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : '₹0.00'}
                          </td>
                          <td className="py-3.5 px-3 text-center font-sans">
                            {isPending && (
                              <span className="px-2 py-0.5 rounded text-[10px] font-black bg-amber-500/20 text-amber-300 border border-amber-500/40 animate-pulse">
                                PENDING ₹{r.pendingCommission.toLocaleString('en-IN')}
                              </span>
                            )}
                            {isSettled && (
                              <span className="px-2 py-0.5 rounded text-[10px] font-black bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                                SETTLED ✓
                              </span>
                            )}
                            {r.settlementStatus === 'NO_PROFIT' && (
                              <span className="px-2 py-0.5 rounded text-[10px] text-slate-500 bg-slate-950 border border-slate-800">
                                NO PROFIT
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-3 text-center font-sans">
                            {isPending ? (
                              <button
                                type="button"
                                onClick={() => handleSettleCommission(r)}
                                className="px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold text-xs transition-all shadow-md active:scale-95"
                              >
                                Mark Paid 💸
                              </button>
                            ) : (
                              <span className="text-slate-500 text-xs">-</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: REAL MARKET DATA BACKTESTING (ADMIN EXCLUSIVE) */}
      {activeTab === 'BACKTEST' && (
        <NseBacktestPanel
          defaultSymbol="NIFTY"
          planTier="INSTITUTIONAL"
          initialResult={null}
          adminHeaders={getAdminAuthHeaders()}
        />
      )}
    </div>
  );
}