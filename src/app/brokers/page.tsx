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
  BookOpen,
  ChevronDown,
  ChevronUp,
  Navigation,
  Clock,
} from 'lucide-react';
import { useModal } from '@/context/ModalContext';
import { RegulatoryDisclaimer } from '@/components/RegulatoryDisclaimer';

interface BrokerSetupGuide {
  portalUrl: string;
  portalLabel: string;
  navigationPath: string[];
  validity: string;
  steps: string[];
}

interface BrokerConfig {
  id: 'DHAN' | 'UPSTOX' | 'OPENALGO' | 'ZERODHA' | 'ANGELONE';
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
  setupGuide: BrokerSetupGuide;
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
  const [openGuides, setOpenGuides] = useState<Record<string, boolean>>({ DHAN: true });

  const toggleGuide = (brokerId: string) => {
    setOpenGuides((prev) => ({ ...prev, [brokerId]: !prev[brokerId] }));
  };

  const jumpToBroker = (brokerId: string) => {
    setShowAllBrokers(true);
    setOpenGuides((prev) => ({ ...prev, [brokerId]: true }));
    setTimeout(() => {
      const el = document.getElementById(`broker-card-${brokerId}`);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const loadPermissions = () => {
    try {
      const savedPerms = localStorage.getItem('myalgo_access_permissions');
      if (savedPerms) {
        const parsed = JSON.parse(savedPerms);
        if (parsed.allowed_brokers && Array.isArray(parsed.allowed_brokers) && parsed.allowed_brokers.length > 0) {
          setAllowedBrokers(parsed.allowed_brokers);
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
      setupGuide: {
        portalUrl: 'https://web.dhan.co',
        portalLabel: 'Open Dhan Web Portal',
        navigationPath: ['web.dhan.co', 'Profile Icon (Top Right)', 'My Profile', 'DhanHQ Trading APIs'],
        validity: '24 Hours (Daily Refresh)',
        steps: [
          'Dhan Web (web.dhan.co) par apni Mobile/PIN aur TOTP se login karein.',
          'Top-right Profile Icon par click karke My Profile > "DhanHQ Trading APIs" section kholein.',
          'Apna 10-digit Client ID copy karke niche "Dhan Client ID" box mein paste karein.',
          '"Generate Access Token" par click karein, token copy karein aur "Dhan 24hr Access Token" mein paste karke Connect dabayein.',
        ],
      },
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
      setupGuide: {
        portalUrl: 'https://account.upstox.com/developer/apps',
        portalLabel: 'Open Upstox Developer Console',
        navigationPath: ['account.upstox.com', 'Developer', 'Apps', '+ New App / Generate Token'],
        validity: 'Daily till 3:30 AM IST',
        steps: [
          'Upstox Developer Console (account.upstox.com/developer/apps) kholkar login karein aur "+ New App" banayein.',
          'App mein Redirect URL (jaise http://127.0.0.1) set karke apna API Key (client_id) aur API Secret note karein.',
          'OAuth Login Dialog URL se OTP/PIN verify karke redirect ?code=... paayein aur /v2/login/authorization/token par Bearer Token generate karein.',
          'Mila hua Bearer Access Token (eyJ0eXAiOi...) niche paste karke Connect & Verify dabayein.',
        ],
      },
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
      setupGuide: {
        portalUrl: 'https://docs.openalgo.in',
        portalLabel: 'Open OpenAlgo Docs',
        navigationPath: ['OpenAlgo Dashboard (Local / Cloud)', 'Broker Login (8 AM+)', 'Sidebar > API Key'],
        validity: 'Static API Key (Daily Broker Auth)',
        steps: [
          'Apna OpenAlgo server (local http://127.0.0.1:5000 ya hosted HTTPS domain URL) open karein.',
          'Har trading subah (8:00 AM IST ke baad) OpenAlgo UI ke andar apna linked broker login verify karein.',
          'OpenAlgo Dashboard ke sidebar mein "API Key" tab open karke apni 64-character apikey copy karein.',
          'Niche "OpenAlgo API Key" aur "OpenAlgo Host URL" fill karke Connect & Verify Account click karein.',
        ],
      },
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
      setupGuide: {
        portalUrl: 'https://developers.kite.trade',
        portalLabel: 'Open Kite Developer Console',
        navigationPath: ['developers.kite.trade', 'My Apps', 'Create New App', 'Daily /session/token'],
        validity: 'Daily ~6:00 AM IST Reset',
        steps: [
          'Kite Developer Console (developers.kite.trade) par login karein aur "Create New App" se API Key & API Secret banayein.',
          'Redirect URL set karne ke baad https://kite.trade/connect/login?v=3&api_key=YOUR_KEY kholkar Kite ID + TOTP login karein.',
          'Redirect URL se ?request_token=... copy karein aur /session/token endpoint (SHA-256 checksum) se daily access_token generate karein.',
          'Permanent "Kite Connect API Key" aur aaj ka "Kite Daily Access Token" niche paste karke Connect dabayein.',
        ],
      },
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
      setupGuide: {
        portalUrl: 'https://smartapi.angelbroking.com',
        portalLabel: 'Open SmartAPI Portal',
        navigationPath: ['smartapi.angelbroking.com', 'Create an App', 'Enable TOTP', 'generateSession JWT'],
        validity: 'Daily Session JWT (via TOTP)',
        steps: [
          'Angel One SmartAPI portal (smartapi.angelbroking.com) par signup/login karke "Create an App" click karein.',
          'App banne par mila hua API Key (X-PrivateKey) copy karke niche "SmartAPI X-PrivateKey" box mein daalein.',
          'Angel One app/portal Security settings mein TOTP enable karein (API login ke liye mandatory hai).',
          'SmartAPI generateSession (Client Code + MPIN + TOTP) se mila JWT Bearer Token copy karke niche paste karein.',
        ],
      },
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
      const res = await fetch('/api/india/execute', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-access-token': rawTok,
        },
        body: JSON.stringify({
          symbol: symbolToTrade,
          action: 'BUY',
          quantity: broker.defaultQty,
          strategyName: 'Direct Verification Order',
          brokerType: broker.id,
          executionMode: paperModeOrder ? 'PAPER' : 'AUTO_EXECUTION',
          paperTrade: paperModeOrder,
          credentials: credentials[broker.id],
        }),
      });
      const data = await res.json();
      const resolvedMessage =
        data.message ||
        data.order?.message ||
        data.error ||
        (data.success ? `Order executed for ${symbolToTrade}!` : 'Order Failed');
      setOrderStatus((prev) => ({
        ...prev,
        [broker.id]: {
          success: Boolean(data.success),
          message: resolvedMessage,
        },
      }));

      await showAlert({
        title: data.success ? 'Order Executed' : 'Order Rejected',
        message: resolvedMessage,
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

  const showDhanSetup = accessibleBrokers.some((b) => b.id === 'DHAN');

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#1b2232]">
        <div>
          <h1 className="text-2xl font-black text-white flex items-center gap-2">
            <Wallet className="w-6 h-6 text-[#60a5fa]" />
            {accessibleBrokers.length === 1
              ? `${accessibleBrokers[0].name}`
              : 'Broker Integration Vault'}
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Connect private Indian broker API credentials. Keys and balances stay isolated per access code.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {connectedBroker && accessibleBrokers.length > 1 && (
            <button
              onClick={() => setShowAllBrokers(!showAllBrokers)}
              className="px-3 py-2 rounded-lg bg-[#0c1018] hover:bg-[#141c2c] text-zinc-200 border border-[#222c42] text-xs font-mono font-bold transition-all"
            >
              {showAllBrokers ? 'SHOW CONNECTED ONLY' : `VIEW ALL BROKERS (${accessibleBrokers.length})`}
            </button>
          )}

          <div className="flex items-center gap-2 bg-[#07090f] px-3.5 py-2 rounded-lg border border-[#1b2232] shrink-0 text-xs">
            <Key className="w-3.5 h-3.5 text-[#ffb020]" />
            <span className="font-mono text-zinc-200 font-bold">{userToken || 'USER'}</span>
          </div>
        </div>
      </div>

      {/* Quick Broker API Navigation Strip */}
      <div className="p-4 rounded-xl bg-[#07090f] border border-[#1b2232] space-y-3 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Navigation className="w-4 h-4 text-[#ffb020]" />
            <span className="text-xs font-mono font-black text-white uppercase tracking-wide">
              API Setup Navigation — Kahaan &amp; Kaise Milegi Key?
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const anyOpen = accessibleBrokers.some((b) => openGuides[b.id]);
                const next: Record<string, boolean> = {};
                accessibleBrokers.forEach((b) => {
                  next[b.id] = !anyOpen;
                });
                setOpenGuides(next);
                if (!anyOpen) setShowAllBrokers(true);
              }}
              className="px-2.5 py-1 rounded bg-[#0c1018] hover:bg-[#141c2c] border border-[#222c42] text-[10px] font-mono font-bold text-[#60a5fa] transition-colors"
            >
              {accessibleBrokers.some((b) => openGuides[b.id]) ? 'COLLAPSE ALL GUIDES' : 'EXPAND ALL GUIDES'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
          {accessibleBrokers.map((b) => {
            const isConn = !!testStatus[b.id]?.success;
            const guideActive = !!openGuides[b.id];
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => jumpToBroker(b.id)}
                className={`p-2.5 rounded-lg border text-left transition-all flex flex-col gap-1 ${
                  isConn
                    ? 'bg-[#00e676]/10 border-[#00e676]/50 text-white'
                    : guideActive
                      ? 'bg-[#2962ff]/15 border-[#2962ff] text-white'
                      : 'bg-[#030508] border-[#1b2232] hover:border-[#2a3650] text-zinc-300'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] font-mono">
                  <span className="font-black">{b.id}</span>
                  <span
                    className={`w-2 h-2 rounded-full ${
                      isConn ? 'bg-[#00e676] shadow-[0_0_6px_#00e676]' : 'bg-[#ffb020]'
                    }`}
                  />
                </div>
                <span className="text-[10px] text-zinc-400 truncate">{b.setupGuide.validity}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Server IP Whitelisting Box */}
      {showDhanSetup && (
        <div className="p-5 rounded-xl bg-[#07090f] border border-[#2962ff]/40 shadow-xl space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-[#2962ff]/15 border border-[#2962ff]/40 flex items-center justify-center text-[#60a5fa] shrink-0">
                <Shield className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-black text-white flex items-center gap-2 flex-wrap">
                  <span>API IP Whitelisting Telemetry</span>
                  <span className="text-[10px] font-mono font-black bg-[#ffb020]/15 text-[#ffb020] px-2 py-0.5 rounded border border-[#ffb020]/40">
                    PRIVATE ISOLATED VAULT
                  </span>
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Whitelist this server outbound IP in your broker settings if IP binding is enabled.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-auto">
              <div className="px-3 py-1.5 rounded-lg bg-[#030508] border border-[#222c42] font-mono text-xs text-zinc-200 flex items-center gap-2">
                <span className="text-zinc-500 text-[10px]">SERVER IP:</span>
                <span className="text-[#00e676] font-bold">{serverIp}</span>
              </div>
              <button
                type="button"
                onClick={() => handleCopyIp(serverIp)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2962ff] hover:bg-blue-500 text-white font-mono font-bold text-xs transition-all active:scale-95 shadow-[0_0_16px_rgba(41,98,255,0.4)]"
              >
                {copiedIp ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedIp ? 'COPIED!' : 'COPY IP'}</span>
              </button>
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-[#030508] border border-[#1b2232] text-[11px] text-zinc-400 space-y-1.5">
            <div className="text-zinc-200 font-semibold flex items-center gap-1.5">
              <HelpCircle className="w-3.5 h-3.5 text-[#60a5fa] shrink-0" />
              <span>API Setup Instructions:</span>
            </div>
            {showDhanSetup && (
              <p className="pl-5 leading-relaxed">
                • <strong>DhanHQ:</strong> Generate your 24-Hour Access Token from Dhan Web &gt; My Profile &gt; DhanHQ APIs, and enter your 10-digit Client ID.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Broker Cards */}
      <div className="space-y-5">
        {displayedBrokers.map((broker) => {
          const status = testStatus[broker.id];
          const orderStat = orderStatus[broker.id];
          const isConnected = !!status?.success;

          if (isConnected) {
            return (
              <div id={`broker-card-${broker.id}`} key={broker.id} className="p-6 rounded-xl bg-[#07090f] border-2 border-[#00e676]/70 shadow-[0_0_28px_-8px_rgba(0,230,118,0.3)] space-y-6 scroll-mt-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#1b2232]">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-xl bg-[#00e676]/15 border border-[#00e676]/40 flex items-center justify-center text-[#00e676] shrink-0">
                      <Wallet className="w-6 h-6" />
                    </div>
                    <div>
                      <h2 className="text-xl font-black text-white">{broker.name}</h2>
                      <span className="text-xs font-mono text-zinc-400">{broker.badge}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 flex-wrap">
                    <div className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#00e676]/15 text-[#00e676] border border-[#00e676]/50 text-xs font-mono font-black">
                      <span className="w-2 h-2 rounded-full bg-[#00e676] animate-pulse shadow-[0_0_8px_#00e676]"></span>
                      CONNECTED (LIVE)
                    </div>

                    <button
                      onClick={() => testConnection(broker.id)}
                      disabled={testingBroker === broker.id}
                      className="flex items-center gap-1.5 text-xs font-mono font-bold text-zinc-200 hover:text-white px-3 py-2 rounded-lg bg-[#0c1018] hover:bg-[#141c2c] border border-[#222c42] transition-all disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${testingBroker === broker.id ? 'animate-spin text-[#00e676]' : 'text-zinc-400'}`} />
                      <span>{testingBroker === broker.id ? 'SYNCING...' : 'SYNC BALANCE'}</span>
                    </button>

                    <button
                      onClick={() => handleDisconnectBroker(broker.id)}
                      className="text-xs font-mono font-bold text-zinc-400 hover:text-[#ff3b5c] px-3 py-2 rounded-lg bg-[#0c1018] border border-[#222c42] transition-colors"
                    >
                      DISCONNECT
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Verified Balance */}
                  <div className="p-4 rounded-xl bg-[#030508] border border-[#1b2232] space-y-1">
                    <span className="text-[11px] font-mono font-bold tracking-wider text-zinc-400 uppercase">
                      Live Account Balance ({status.currency || 'INR'})
                    </span>
                    <div className="text-2xl font-black text-[#00e676] font-mono">
                      {status.balanceDisplay || (status.balance !== undefined
                        ? `₹${Number(status.balance).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${status.currency || 'INR'}`
                        : '₹0.00 INR')}
                    </div>
                    <span className="text-[11px] text-[#00e676]/80 flex items-center gap-1 font-mono">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#00e676]" />
                      Auto-syncing isolated margin every 15s
                    </span>
                  </div>

                  {/* Verification Order */}
                  <div className="p-4 rounded-xl bg-[#030508] border border-[#1b2232] space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono font-bold tracking-wider text-zinc-400 uppercase">
                        Verify Execution ({broker.defaultLeverage}x)
                      </span>
                      <button
                        type="button"
                        onClick={() => setPaperModeOrder(!paperModeOrder)}
                        className={`text-[10px] font-mono font-black px-2 py-0.5 rounded border transition-all ${
                          paperModeOrder
                            ? 'bg-[#2962ff]/15 text-[#60a5fa] border-[#2962ff]/50'
                            : 'bg-[#ff3b5c]/20 text-[#ff3b5c] border-[#ff3b5c]/50'
                        }`}
                      >
                        {paperModeOrder ? 'PAPER MODE (SAFE)' : 'LIVE MONEY'}
                      </button>
                    </div>
                    <p className="text-[11px] text-zinc-400">
                      Test order routing on {broker.name} ({broker.defaultQty} min unit):
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-0.5">
                      {broker.testSymbols.map((sym) => (
                        <button
                          key={sym}
                          onClick={() => fireDirectOrder(broker, sym)}
                          disabled={firingOrder === broker.id}
                          className="py-2 px-1.5 text-[11px] font-mono font-black rounded-lg transition-all bg-[#ffb020] hover:bg-amber-400 text-black disabled:opacity-50 text-center active:scale-95"
                        >
                          {sym}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {orderStat && (
                  <div className={`p-3 rounded-lg border text-xs font-mono font-bold ${
                    orderStat.success
                      ? 'bg-[#00e676]/10 text-[#00e676] border-[#00e676]/40'
                      : 'bg-[#ff3b5c]/10 text-[#ff3b5c] border-[#ff3b5c]/40'
                  }`}>
                    Result: {orderStat.message}
                  </div>
                )}
              </div>
            );
          }

          const guideExpanded = !!openGuides[broker.id];

          return (
            <div id={`broker-card-${broker.id}`} key={broker.id} className="p-6 rounded-xl bg-[#07090f] border border-[#1b2232] hover:border-[#2a3650] space-y-4 shadow-xl transition-colors scroll-mt-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-black text-white">{broker.name}</h2>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#0c1018] text-zinc-300 border border-[#222c42]">
                      {broker.badge}
                    </span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-[#030508] text-zinc-500 border border-[#1b2232]">
                      NOT CONNECTED
                    </span>
                  </div>
                  <p className="text-xs text-zinc-400 mt-1">{broker.title}</p>
                </div>

                <div className="flex items-center gap-2 flex-wrap shrink-0">
                  <button
                    type="button"
                    onClick={() => toggleGuide(broker.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono font-bold border transition-all ${
                      guideExpanded
                        ? 'bg-[#ffb020]/15 text-[#ffb020] border-[#ffb020]/50'
                        : 'bg-[#0c1018] text-zinc-300 border-[#222c42] hover:text-white'
                    }`}
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>API Kaise Le?</span>
                    {guideExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>

                  <a
                    href={broker.setupGuide.portalUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#2962ff]/15 hover:bg-[#2962ff]/25 border border-[#2962ff]/50 text-xs font-mono font-bold text-[#60a5fa] transition-colors"
                  >
                    Open Portal <ExternalLink className="w-3 h-3" />
                  </a>

                  <a
                    href={broker.docsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-mono font-bold text-zinc-400 hover:text-white px-2 py-1"
                  >
                    Docs <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>

              {/* Step-by-step API Acquisition Navigation Guide */}
              {guideExpanded && (
                <div className="p-4 rounded-xl bg-[#030508] border border-[#ffb020]/35 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#161c2a]">
                    <div className="flex items-center gap-1.5 flex-wrap text-[11px] font-mono">
                      <span className="text-[#ffb020] font-black uppercase mr-1">Portal Navigation:</span>
                      {broker.setupGuide.navigationPath.map((crumb, idx) => (
                        <span key={crumb} className="inline-flex items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded bg-[#0c1018] border border-[#222c42] text-zinc-200 font-bold">
                            {crumb}
                          </span>
                          {idx < broker.setupGuide.navigationPath.length - 1 && (
                            <span className="text-[#60a5fa] font-black">&rarr;</span>
                          )}
                        </span>
                      ))}
                    </div>

                    <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-[#00e676]/10 text-[#00e676] border border-[#00e676]/30">
                      <Clock className="w-3 h-3" /> {broker.setupGuide.validity}
                    </span>
                  </div>

                  <ol className="space-y-1.5 text-xs text-zinc-300">
                    {broker.setupGuide.steps.map((step, i) => (
                      <li key={i} className="flex items-start gap-2.5 leading-relaxed">
                        <span className="w-5 h-5 rounded bg-[#2962ff]/20 border border-[#2962ff]/50 text-[#60a5fa] font-mono font-black text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                          {i + 1}
                        </span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ol>

                  <div className="pt-1 flex items-center justify-between flex-wrap gap-2">
                    <span className="text-[10px] font-mono text-zinc-500">
                      Portal par generate karke keys seedha niche fields mein paste karein.
                    </span>
                    <a
                      href={broker.setupGuide.portalUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#ffb020] hover:bg-amber-400 text-black text-[11px] font-mono font-black transition-all"
                    >
                      {broker.setupGuide.portalLabel} <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                {broker.fields.map((field) => (
                  <div key={field.key} className="space-y-1.5">
                    <label className="text-xs font-semibold text-zinc-300">{field.label}</label>
                    <input
                      type={field.isSecret ? 'password' : 'text'}
                      value={credentials[broker.id]?.[field.key] || ''}
                      onChange={(e) => updateCred(broker.id, field.key, e.target.value)}
                      placeholder={field.placeholder}
                      className="w-full px-3.5 py-2.5 sm:py-2 text-sm sm:text-xs rounded-lg bg-[#030508] border border-[#222c42] text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-[#2962ff] font-mono"
                    />
                  </div>
                ))}
              </div>

              {broker.note && (
                <p className="text-[11px] text-zinc-400 flex items-start gap-1.5 bg-[#030508] p-2.5 rounded-lg border border-[#1b2232]">
                  <HelpCircle className="w-3.5 h-3.5 text-[#ffb020] shrink-0 mt-0.5" />
                  <span>{broker.note}</span>
                </p>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-[#161c2a]">
                <button
                  onClick={() => testConnection(broker.id)}
                  disabled={testingBroker === broker.id}
                  className="w-full sm:w-auto flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#2962ff] hover:bg-blue-500 text-white text-xs font-mono font-black transition-all shadow-[0_0_20px_rgba(41,98,255,0.4)] disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${testingBroker === broker.id ? 'animate-spin' : ''}`} />
                  {testingBroker === broker.id ? 'CONNECTING...' : 'CONNECT & VERIFY ACCOUNT'}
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
