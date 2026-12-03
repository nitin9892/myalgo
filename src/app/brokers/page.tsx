'use client';

import { useState, useEffect } from 'react';
import {
  Wallet,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Key,
  Shield,
  ExternalLink,
  Check,
  HelpCircle,
  Copy,
} from 'lucide-react';
import { useModal } from '@/context/ModalContext';
import { RegulatoryDisclaimer } from '@/components/RegulatoryDisclaimer';

interface BrokerConfig {
  id: 'DHAN' | 'DELTA' | 'METATRADER' | 'UPSTOX' | 'OPENALGO' | 'ZERODHA' | 'ANGELONE';
  code: 'Broker A' | 'Broker B' | 'Broker C' | 'Broker D' | 'Broker E' | 'Broker F' | 'Broker G';
  name: string;
  title: string;
  badge: string;
  defaultSymbol: string;
  defaultQty: number;
  defaultLeverage: number;
  testSymbols: string[];
  docsUrl: string;
  fields: { key: string; label: string; placeholder: string; isSecret?: boolean }[];
  note?: string;
}

export default function BrokersPage() {
  const { showConfirm, showAlert } = useModal();
  const [copiedIp, setCopiedIp] = useState(false);
  const [serverIp, setServerIp] = useState<string>('Detecting...');
  const [userToken, setUserToken] = useState<string>('');
  const [testingBroker, setTestingBroker] = useState<string | null>(null);
  const [firingOrder, setFiringOrder] = useState<string | null>(null);
  const [paperModeOrder, setPaperModeOrder] = useState<boolean>(true);
  const [showAllBrokers, setShowAllBrokers] = useState(false);
  const [allowedBrokers, setAllowedBrokers] = useState<string[] | null>(null);

  const loadPermissions = () => {
    try {
      const savedPerms = localStorage.getItem('myalgo_access_permissions');
      if (savedPerms) {
        const parsed = JSON.parse(savedPerms);
        if (parsed.allowed_brokers && Array.isArray(parsed.allowed_brokers) && parsed.allowed_brokers.length > 0) {
          setAllowedBrokers(parsed.allowed_brokers.map((b: string) => (b === 'MT5' ? 'METATRADER' : b)));
        }
      }
    } catch {}
  };

  useEffect(() => {
    loadPermissions();
    const handler = () => loadPermissions();
    window.addEventListener('myalgo-permissions-updated', handler);
    return () => window.removeEventListener('myalgo-permissions-updated', handler);
  }, []);

  const getUserTokenClean = () => {
    if (typeof window === 'undefined') return 'DEFAULT_TRADER';
    const raw = localStorage.getItem('myalgo_access_token') || 'DEFAULT_TRADER';
    return raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '_');
  };

  const getRawToken = () => {
    if (typeof window === 'undefined') return '';
    return localStorage.getItem('myalgo_access_token') || '';
  };

  const getCredsStorageKey = () => `myalgo_broker_creds_${getUserTokenClean()}`;
  const getStatusStorageKey = () => `myalgo_broker_status_${getUserTokenClean()}`;

  const [testStatus, setTestStatus] = useState<Record<string, {
    success: boolean;
    message: string;
    balance?: number;
    currency?: string;
    balanceDisplay?: string;
    accountStatus?: string;
  }>>({});
  const [orderStatus, setOrderStatus] = useState<Record<string, { success: boolean; message: string }>>({});

  const [credentials, setCredentials] = useState<Record<string, Record<string, string>>>({
    DHAN: { clientId: '', accessToken: '' },
    DELTA: { apiKey: '', apiSecret: '', region: 'INDIA' },
    METATRADER: { bridgeSecret: '', metaApiToken: '', metaApiAccountId: '' },
    UPSTOX: { accessToken: '' },
    OPENALGO: { apiKey: '', host: 'http://127.0.0.1:5000' },
    ZERODHA: { apiKey: '', accessToken: '' },
    ANGELONE: { apiKey: '', jwtToken: '' },
  });

  useEffect(() => {
    const cleanTok = getUserTokenClean();
    const rawTok = getRawToken();
    setUserToken(cleanTok);

    try {
      const savedCreds = localStorage.getItem(getCredsStorageKey());
      if (savedCreds) {
        setCredentials((prev) => ({ ...prev, ...JSON.parse(savedCreds) }));
      }
      const savedStatus = localStorage.getItem(getStatusStorageKey());
      if (savedStatus) {
        setTestStatus(JSON.parse(savedStatus));
      }
    } catch {}

    const fetchServerSync = async () => {
      try {
        const res = await fetch('/api/brokers/sync', {
          headers: { 'x-access-token': rawTok },
        });
        const data = await res.json();
        if (data.success) {
          if (data.serverIp) setServerIp(data.serverIp);
          if (data.status && Object.keys(data.status).length > 0) {
            setTestStatus((prev) => {
              const updated = { ...prev, ...data.status };
              try { localStorage.setItem(getStatusStorageKey(), JSON.stringify(updated)); } catch {}
              return updated;
            });
          }
          // Populate only missing fields from server masks so unmasked local values are never overwritten
          if (data.credentials && Object.keys(data.credentials).length > 0) {
            setCredentials((prev) => {
              const merged = { ...prev };
              for (const [bId, fields] of Object.entries(data.credentials)) {
                const currentBrokerCreds = { ...(merged[bId] || {}) };
                for (const [k, v] of Object.entries(fields as Record<string, string>)) {
                  if (!currentBrokerCreds[k]) {
                    currentBrokerCreds[k] = v;
                  }
                }
                merged[bId] = currentBrokerCreds;
              }
              return merged;
            });
          }
        }
      } catch {}
    };

    fetchServerSync();
  }, []);

  // Periodic live balance auto-sync every 15s for connected broker
  useEffect(() => {
    const autoSyncInterval = setInterval(async () => {
      try {
        const rawTok = getRawToken();
        const savedStatus = localStorage.getItem(getStatusStorageKey());
        if (!rawTok || !savedStatus) return;

        const statusObj = JSON.parse(savedStatus);
        const connectedId = Object.keys(statusObj).find((id) => statusObj[id]?.success);
        if (!connectedId) return;

        const savedCreds = localStorage.getItem(getCredsStorageKey());
        const creds = savedCreds ? JSON.parse(savedCreds) : {};

        const res = await fetch('/api/brokers/sync', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-access-token': rawTok,
          },
          body: JSON.stringify({
            broker: connectedId,
            credentials: creds[connectedId] || {},
          }),
        });
        const data = await res.json();
        if (data.success) {
          setTestStatus((prev) => {
            const updated = {
              ...prev,
              [connectedId]: {
                ...prev[connectedId],
                success: true,
                balance: data.balance,
                currency: data.currency,
                balanceDisplay: data.balanceDisplay,
                accountStatus: 'CONNECTED',
              },
            };
            try { localStorage.setItem(getStatusStorageKey(), JSON.stringify(updated)); } catch {}
            return updated;
          });
        }
      } catch {}
    }, 15000);

    return () => clearInterval(autoSyncInterval);
  }, []);

  const brokers: BrokerConfig[] = [
    {
      id: 'DELTA',
      code: 'Broker A',
      name: 'Delta Exchange (Crypto Perpetuals)',
      title: 'Direct Crypto Futures with HMAC Signing (BTC, ETH, SOL, XRP)',
      badge: 'BTC • ETH • SOL • XRP',
      defaultSymbol: 'BTCUSD',
      defaultQty: 1,
      defaultLeverage: 10,
      testSymbols: ['BTCUSD', 'ETHUSD', 'SOLUSD', 'XRPUSD'],
      docsUrl: 'https://docs.delta.exchange',
      fields: [
        { key: 'apiKey', label: 'Delta API Key', placeholder: 'delta_api_key_...' },
        { key: 'apiSecret', label: 'Delta API Secret', placeholder: 'delta_secret_...', isSecret: true },
      ],
      note: 'Delta Settings > API Keys: Enable "Read" & "Trade" permissions and whitelist the Server Public IP shown above (or keep IP blank if unrestricted).',
    },
    {
      id: 'DHAN',
      code: 'Broker B',
      name: 'DhanHQ API (Indian NSE/BSE)',
      title: 'NSE Equity & F&O Direct Execution',
      badge: 'RELIANCE • TCS • INFY • HDFCBANK',
      defaultSymbol: 'RELIANCE',
      defaultQty: 1,
      defaultLeverage: 1,
      testSymbols: ['RELIANCE', 'TCS', 'INFY', 'HDFCBANK'],
      docsUrl: 'https://dhanhq.co/docs',
      fields: [
        { key: 'clientId', label: 'Dhan Client ID (10 digits)', placeholder: '1000xxxxxx' },
        { key: 'accessToken', label: 'Dhan 24hr Access Token (JWT)', placeholder: 'eyJhbGciOi...', isSecret: true },
      ],
      note: 'Generate your 24-hour Access Token from Dhan Web > My Profile > DhanHQ Trading APIs.',
    },
    {
      id: 'METATRADER',
      code: 'Broker C',
      name: 'MetaTrader 5 (MT5 Cloud & Local Bridge)',
      title: 'MetaApi Cloud REST Execution or Windows IPC Runner',
      badge: 'EURUSD • XAUUSD • NAS100 • US30',
      defaultSymbol: 'EURUSD',
      defaultQty: 0.01,
      defaultLeverage: 10,
      testSymbols: ['EURUSD', 'XAUUSD', 'NAS100', 'US30'],
      docsUrl: 'https://www.mql5.com/en/docs/python_metatrader5',
      fields: [
        { key: 'metaApiToken', label: 'MetaApi Cloud Auth Token (Cloud MT5)', placeholder: 'metaapi-token-...', isSecret: true },
        { key: 'metaApiAccountId', label: 'MetaApi Account ID (Cloud MT5)', placeholder: 'account-uuid-...' },
        { key: 'bridgeSecret', label: 'Local Windows Bridge Secret (Optional IPC)', placeholder: 'your-bridge-secret', isSecret: true },
      ],
      note: 'Connect using MetaApi Cloud (Token + Account ID) OR run "python mt5_bridge/mt5_runner.py" on Windows with your Bridge Secret.',
    },
    {
      id: 'UPSTOX',
      code: 'Broker D',
      name: 'Upstox Developer API (NSE Research & F&O)',
      title: 'Upstox v2/v3 Read-Only Profile, Candles & Optional Execution',
      badge: 'NIFTY • BANKNIFTY • RELIANCE • TCS',
      defaultSymbol: 'RELIANCE',
      defaultQty: 1,
      defaultLeverage: 3,
      testSymbols: ['RELIANCE', 'NIFTY', 'TCS', 'INFY'],
      docsUrl: 'https://upstox.com/developer/api-documentation/',
      fields: [
        { key: 'accessToken', label: 'Upstox Bearer Access Token', placeholder: 'eyJ0eXAiOi...', isSecret: true },
      ],
      note: 'Read-only by default (AI Quant India Phase 1 policy). Used for Upstox profile, candles, and NSE Option Chain feeds.',
    },
    {
      id: 'OPENALGO',
      code: 'Broker E',
      name: 'OpenAlgo Local / Self-Hosted Bridge',
      title: 'Unified OpenAlgo Indian Broker Execution & History Engine',
      badge: 'RELIANCE • HDFCBANK • NIFTY • MIS',
      defaultSymbol: 'RELIANCE',
      defaultQty: 1,
      defaultLeverage: 3,
      testSymbols: ['RELIANCE', 'HDFCBANK', 'ICICIBANK', 'SBIN'],
      docsUrl: 'https://docs.openalgo.in',
      fields: [
        { key: 'apiKey', label: 'OpenAlgo API Key (OPENALGO_API_KEY)', placeholder: 'your_openalgo_api_key', isSecret: true },
        { key: 'host', label: 'OpenAlgo Host URL (OPENALGO_HOST)', placeholder: 'http://127.0.0.1:5000' },
      ],
      note: 'Matches OpenAlgo env.sample: connects to http://127.0.0.1:5000 (or cloud tunnel) for MIS Paper & Live execution.',
    },
    {
      id: 'ZERODHA',
      code: 'Broker F',
      name: 'Zerodha Kite Connect v3 (NSE Equity & F&O)',
      title: 'Kite Connect API Execution & Live Margin Tracking',
      badge: 'RELIANCE • NIFTY • BANKNIFTY • MIS',
      defaultSymbol: 'RELIANCE',
      defaultQty: 1,
      defaultLeverage: 3,
      testSymbols: ['RELIANCE', 'NIFTY', 'TCS', 'INFY'],
      docsUrl: 'https://kite.trade/docs/connect/v3/',
      fields: [
        { key: 'apiKey', label: 'Kite Connect API Key', placeholder: 'kite-api-key', isSecret: true },
        { key: 'accessToken', label: 'Kite Daily Access Token', placeholder: 'daily-request-token-session', isSecret: true },
      ],
      note: 'Paper-first safety locked by default unless LIVE_TRADING_ENABLED=true and SEBI/exchange approvals are active.',
    },
    {
      id: 'ANGELONE',
      code: 'Broker G',
      name: 'Angel One SmartAPI (NSE Direct)',
      title: 'Angel One SmartAPI Institutional Bridge',
      badge: 'RELIANCE • SBIN • NIFTY • F&O',
      defaultSymbol: 'RELIANCE',
      defaultQty: 1,
      defaultLeverage: 3,
      testSymbols: ['RELIANCE', 'SBIN', 'HDFCBANK', 'INFY'],
      docsUrl: 'https://smartapi.angelbroking.com/docs',
      fields: [
        { key: 'apiKey', label: 'SmartAPI X-PrivateKey', placeholder: 'smartapi-private-key', isSecret: true },
        { key: 'jwtToken', label: 'SmartAPI JWT Bearer Token', placeholder: 'eyJhbGci...', isSecret: true },
      ],
      note: 'Requires SmartAPI session JWT token generated via TOTP auth.',
    },
  ];

  const updateCred = (brokerId: string, key: string, value: string) => {
    setCredentials((prev) => {
      const updated = {
        ...prev,
        [brokerId]: { ...prev[brokerId], [key]: value },
      };
      try {
        localStorage.setItem(getCredsStorageKey(), JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  const handleCopyIp = async (ip: string) => {
    try {
      await navigator.clipboard.writeText(ip);
      setCopiedIp(true);
      setTimeout(() => setCopiedIp(false), 2500);
    } catch {}
  };

  const testConnection = async (brokerId: string) => {
    setTestingBroker(brokerId);
    const rawTok = getRawToken();
    try {
      const res = await fetch('/api/brokers/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-access-token': rawTok,
        },
        body: JSON.stringify({
          broker: brokerId,
          credentials: credentials[brokerId],
        }),
      });
      const data = await res.json();
      if (data.detectedIp && data.detectedIp !== 'Unavailable') {
        setServerIp(data.detectedIp);
      }
      setTestStatus((prev) => {
        const updated = {
          ...prev,
          [brokerId]: {
            success: data.success,
            message: data.message,
            balance: data.balance,
            currency: data.currency,
            balanceDisplay: data.balanceDisplay,
            accountStatus: data.success ? 'CONNECTED' : 'DISCONNECTED',
          },
        };
        try { localStorage.setItem(getStatusStorageKey(), JSON.stringify(updated)); } catch {}
        return updated;
      });

      await showAlert({
        title: data.success ? `${brokerId} Connected!` : 'Broker Connection Notice',
        message: data.message || (data.success ? `Live balance: ${data.balanceDisplay}` : 'Verification failed'),
        type: data.success ? 'success' : 'warning',
      });
    } catch (err: any) {
      setTestStatus((prev) => ({
        ...prev,
        [brokerId]: { success: false, message: err.message },
      }));
      await showAlert({
        title: 'Connection Error',
        message: err.message || 'Network error occurred while connecting.',
        type: 'danger',
      });
    } finally {
      setTestingBroker(null);
    }
  };

  const handleDisconnectBroker = async (brokerId: string) => {
    const confirmed = await showConfirm({
      title: 'Disconnect Broker',
      message: `Disconnect ${brokerId}? Your stored credentials will be removed.`,
      type: 'warning',
      confirmText: 'Disconnect',
    });
    if (!confirmed) return;

    const rawTok = getRawToken();
    try {
      await fetch(`/api/brokers/sync?broker=${brokerId}`, {
        method: 'DELETE',
        headers: { 'x-access-token': rawTok },
      });
    } catch {}

    setTestStatus((prev) => {
      const updated = { ...prev };
      delete updated[brokerId];
      try { localStorage.setItem(getStatusStorageKey(), JSON.stringify(updated)); } catch {}
      return updated;
    });

    setCredentials((prev) => {
      const updated = { ...prev, [brokerId]: {} };
      try { localStorage.setItem(getCredsStorageKey(), JSON.stringify(updated)); } catch {}
      return updated;
    });
  };

  const fireDirectOrder = async (broker: BrokerConfig, symbolToTrade: string) => {
    const confirmed = await showConfirm({
      title: paperModeOrder ? 'Confirm Paper Test Order' : 'Confirm LIVE Real-Money Test Order',
      message: `Place ${paperModeOrder ? 'PAPER' : 'LIVE REAL-MONEY'} BUY order on ${broker.name} for ${broker.defaultQty} ${symbolToTrade} (${broker.defaultLeverage}x Leverage)?`,
      type: paperModeOrder ? 'warning' : 'danger',
      confirmText: paperModeOrder ? 'Run Paper Order' : 'Place LIVE Order',
    });
    if (!confirmed) return;

    setFiringOrder(broker.id);
    const rawTok = getRawToken();
    try {
      const res = await fetch('/api/orders/direct', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-access-token': rawTok,
        },
        body: JSON.stringify({
          broker: broker.id,
          symbol: symbolToTrade,
          side: 'BUY',
          quantity: broker.defaultQty,
          isPaper: paperModeOrder,
          leverage: broker.defaultLeverage,
          credentials: credentials[broker.id],
        }),
      });
      const data = await res.json();
      setOrderStatus((prev) => ({
        ...prev,
        [broker.id]: {
          success: Boolean(data.success),
          message: data.message || (data.success ? `Order executed for ${symbolToTrade}!` : 'Order Failed'),
        },
      }));

      await showAlert({
        title: data.success ? 'Order Executed' : 'Order Rejected',
        message: data.message || (data.success ? `Test Order placed for ${symbolToTrade}!` : 'Order Failed'),
        type: data.success ? 'success' : 'danger',
      });
    } catch (err: any) {
      setOrderStatus((prev) => ({
        ...prev,
        [broker.id]: { success: false, message: err.message },
      }));
      await showAlert({
        title: 'Order Placement Error',
        message: err.message,
        type: 'danger',
      });
    } finally {
      setFiringOrder(null);
    }
  };

  const accessibleBrokers = allowedBrokers && allowedBrokers.length > 0
    ? brokers.filter(
        (b) =>
          allowedBrokers.includes(b.id) ||
          ((b.id === 'UPSTOX' || b.id === 'OPENALGO' || b.id === 'ZERODHA' || b.id === 'ANGELONE') &&
            allowedBrokers.includes('DHAN'))
      )
    : brokers;

  const connectedBroker = accessibleBrokers.find((b) => testStatus[b.id]?.success);
  const displayedBrokers = (connectedBroker && !showAllBrokers) ? [connectedBroker] : accessibleBrokers;

  const showDeltaSetup = accessibleBrokers.some((b) => b.id === 'DELTA');
  const showDhanSetup = accessibleBrokers.some((b) => b.id === 'DHAN');
  const showMt5Setup = accessibleBrokers.some((b) => b.id === 'METATRADER');

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-800">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <Wallet className="w-6 h-6 text-emerald-400" />
            {accessibleBrokers.length === 1
              ? `${accessibleBrokers[0].name}`
              : 'Broker Integration Vault'}
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Connect your private API keys. Credentials and account balances remain strictly isolated per access code.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {connectedBroker && accessibleBrokers.length > 1 && (
            <button
              onClick={() => setShowAllBrokers(!showAllBrokers)}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold transition-all shadow-sm"
            >
              {showAllBrokers ? 'Show Connected Only' : `View All Licensed Brokers (${accessibleBrokers.length})`}
            </button>
          )}

          <div className="flex items-center gap-2 bg-slate-900 px-3.5 py-2 rounded-xl border border-slate-800 shrink-0 text-xs">
            <Key className="w-3.5 h-3.5 text-cyan-400" />
            <span className="font-mono text-slate-300 font-semibold">{userToken || 'USER'}</span>
          </div>
        </div>
      </div>

      {/* Server IP Whitelisting Box (filtered strictly by licensed brokers) */}
      {(showDeltaSetup || showDhanSetup) && (
        <div className="p-5 rounded-2xl bg-gradient-to-r from-slate-900 via-cyan-950/20 to-slate-900 border border-slate-800 shadow-xl space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400 shrink-0">
                <Shield className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2 flex-wrap">
                  <span>API IP Whitelisting Telemetry</span>
                  <span className="text-[10px] font-mono font-bold bg-cyan-500/20 text-cyan-300 px-2 py-0.5 rounded border border-cyan-500/30">
                    PRIVATE ISOLATED VAULT
                  </span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Whitelist this server outbound IP in your exchange settings if IP binding is enabled.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-auto">
              <div className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 font-mono text-xs text-slate-200 flex items-center gap-2">
                <span className="text-slate-500 text-[10px]">Server IP:</span>
                <span className="text-emerald-400 font-bold">{serverIp}</span>
              </div>
              <button
                type="button"
                onClick={() => handleCopyIp(serverIp)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 font-bold text-xs border border-cyan-500/40 transition-all active:scale-95 shadow"
              >
                {copiedIp ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedIp ? 'Copied!' : 'Copy IP'}</span>
              </button>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-850 text-[11px] text-slate-400 space-y-1.5">
            <div className="text-slate-300 font-semibold flex items-center gap-1.5">
              <HelpCircle className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span>API Setup Instructions:</span>
            </div>
            {showDeltaSetup && (
              <p className="pl-5 leading-relaxed">
                • <strong>Delta Exchange:</strong> Enable <strong>&quot;Read&quot;</strong> and <strong>&quot;Trade&quot;</strong> scopes and add server IP <code className="text-emerald-400 font-mono font-bold bg-slate-900 px-1.5 py-0.5 rounded">{serverIp}</code> in Whitelisted IPs.
              </p>
            )}
            {showDhanSetup && (
              <p className="pl-5 leading-relaxed">
                • <strong>DhanHQ:</strong> Generate your 24-Hour Access Token from Dhan Web &gt; My Profile &gt; DhanHQ APIs, and enter your 10-digit Client ID.
              </p>
            )}
            {showMt5Setup && (
              <p className="pl-5 leading-relaxed">
                • <strong>MetaTrader 5:</strong> Connect using MetaApi Cloud credentials OR run the local Python MT5 runner with your Bridge Secret.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Broker Cards */}
      <div className="space-y-6">
        {displayedBrokers.map((broker) => {
          const status = testStatus[broker.id];
          const orderStat = orderStatus[broker.id];
          const isConnected = !!status?.success;

          if (isConnected) {
            return (
              <div key={broker.id} className="p-6 rounded-2xl bg-gradient-to-br from-slate-900 via-emerald-950/20 to-slate-900 border-2 border-emerald-500/60 shadow-2xl space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-800">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
                      <Wallet className="w-6 h-6" />
                    </div>
                    <div>
                      <h2 className="text-xl font-bold text-white">{broker.name}</h2>
                      <span className="text-xs text-slate-400">{broker.badge}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 flex-wrap">
                    <div className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/50 text-xs sm:text-sm font-black shadow-lg shadow-emerald-500/20">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse"></span>
                      CONNECTED (LIVE)
                    </div>

                    <button
                      onClick={() => testConnection(broker.id)}
                      disabled={testingBroker === broker.id}
                      className="flex items-center gap-1.5 text-xs text-slate-300 hover:text-emerald-400 px-3 py-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 border border-slate-700 transition-all disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${testingBroker === broker.id ? 'animate-spin text-emerald-400' : 'text-slate-400'}`} />
                      <span>{testingBroker === broker.id ? 'Syncing...' : 'Sync Balance'}</span>
                    </button>

                    <button
                      onClick={() => handleDisconnectBroker(broker.id)}
                      className="text-xs text-slate-400 hover:text-rose-400 px-3 py-2 rounded-lg bg-slate-800/80 border border-slate-700 transition-colors"
                    >
                      Disconnect
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Verified Balance */}
                  <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                    <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                      Live Account Balance ({status.currency || 'INR'})
                    </span>
                    <div className="text-2xl font-black text-emerald-400 font-mono">
                      {status.balanceDisplay || (status.balance !== undefined
                        ? `${status.currency === 'USD' ? '$' : '₹'}${Number(status.balance).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${status.currency || 'INR'}`
                        : '₹0.00 INR')}
                    </div>
                    <span className="text-[11px] text-emerald-400/80 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                      Auto-syncing isolated account margin every 15s
                    </span>
                  </div>

                  {/* Asset-Appropriate Quick Verification Order */}
                  <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                        ⚡ Verify Execution ({broker.defaultLeverage}x)
                      </span>
                      <button
                        type="button"
                        onClick={() => setPaperModeOrder(!paperModeOrder)}
                        className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded border transition-all ${
                          paperModeOrder
                            ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30'
                            : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                        }`}
                      >
                        {paperModeOrder ? 'PAPER MODE (SAFE)' : 'LIVE MONEY'}
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-400">
                      Test order routing on {broker.name} ({broker.defaultQty} min unit):
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-0.5">
                      {broker.testSymbols.map((sym) => (
                        <button
                          key={sym}
                          onClick={() => fireDirectOrder(broker, sym)}
                          disabled={firingOrder === broker.id}
                          className="py-2 px-1.5 text-[11px] font-black rounded-lg transition-all shadow bg-amber-500 hover:bg-amber-400 text-slate-950 disabled:opacity-50 text-center active:scale-95"
                        >
                          {sym.replace('USD', '')}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {orderStat && (
                  <div className={`p-3 rounded-xl border text-xs font-semibold ${
                    orderStat.success
                      ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                      : 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                  }`}>
                    Result: {orderStat.message}
                  </div>
                )}
              </div>
            );
          }

          return (
            <div key={broker.id} className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-4 shadow-xl">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-bold text-white">{broker.name}</h2>
                    <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                      {broker.badge}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-slate-800/80 text-slate-400 border border-slate-700/60">
                      NOT CONNECTED
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1">{broker.title}</p>
                </div>

                <a
                  href={broker.docsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-emerald-400 hover:underline"
                >
                  API Docs <ExternalLink className="w-3 h-3" />
                </a>
              </div>

              {broker.id === 'DELTA' && (
                <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <span className="text-slate-300 font-semibold">Account Region:</span>
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => updateCred('DELTA', 'region', 'INDIA')}
                      className={`px-3 py-1.5 rounded-lg border font-semibold transition-all ${
                        credentials.DELTA?.region !== 'GLOBAL'
                          ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/50'
                          : 'bg-slate-900 text-slate-400 border-slate-800'
                      }`}
                    >
                      Delta India (india.delta.exchange)
                    </button>
                    <button
                      type="button"
                      onClick={() => updateCred('DELTA', 'region', 'GLOBAL')}
                      className={`px-3 py-1.5 rounded-lg border font-semibold transition-all ${
                        credentials.DELTA?.region === 'GLOBAL'
                          ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/50'
                          : 'bg-slate-900 text-slate-400 border-slate-800'
                      }`}
                    >
                      Delta Global (delta.exchange)
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                {broker.fields.map((field) => (
                  <div key={field.key} className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-300">{field.label}</label>
                    <input
                      type={field.isSecret ? 'password' : 'text'}
                      value={credentials[broker.id]?.[field.key] || ''}
                      onChange={(e) => updateCred(broker.id, field.key, e.target.value)}
                      placeholder={field.placeholder}
                      className="w-full px-3.5 py-2.5 sm:py-2 text-sm sm:text-xs rounded-xl bg-slate-950 border border-slate-800 text-slate-100 placeholder-slate-600 focus:outline-none focus:border-emerald-500 font-mono"
                    />
                  </div>
                ))}
              </div>

              {broker.note && (
                <p className="text-[11px] text-slate-400 flex items-start gap-1.5 bg-slate-950/40 p-2.5 rounded-lg border border-slate-800/60">
                  <HelpCircle className="w-3.5 h-3.5 text-cyan-400 shrink-0 mt-0.5" />
                  <span>{broker.note}</span>
                </p>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-800/80">
                <button
                  onClick={() => testConnection(broker.id)}
                  disabled={testingBroker === broker.id}
                  className="w-full sm:w-auto flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-slate-950 text-xs font-bold transition-all shadow-lg shadow-emerald-500/20 disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${testingBroker === broker.id ? 'animate-spin' : ''}`} />
                  {testingBroker === broker.id ? 'Connecting to Broker...' : 'Connect & Verify Account'}
                </button>
              </div>

              {status && !status.success && (() => {
                const ipMatch = status.message?.match(/\[\s*([0-9a-fA-F:.]+)\s*\]/);
                const detectedIp = ipMatch ? ipMatch[1] : null;

                return (
                  <div className="mt-3 p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 space-y-3">
                    <div className="flex items-start gap-2.5">
                      <XCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                      <div className="text-xs leading-relaxed whitespace-pre-line font-medium text-rose-200">
                        {status.message}
                      </div>
                    </div>

                    {detectedIp && (
                      <div className="pt-2 border-t border-rose-500/20 flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs text-slate-300 font-mono">
                          Detected Server IP: <span className="text-emerald-400 font-bold bg-slate-950 px-2 py-0.5 rounded border border-slate-800">{detectedIp}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopyIp(detectedIp)}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-slate-950 text-xs font-bold transition-all active:scale-95 shadow"
                        >
                          {copiedIp ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          {copiedIp ? 'Copied to Clipboard!' : `Copy IP: ${detectedIp}`}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          );
        })}
      </div>

      <RegulatoryDisclaimer />
    </div>
  );
}
