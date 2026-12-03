'use client';

import { useState, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { Lock, KeyRound, ArrowRight, AlertTriangle } from 'lucide-react';

export function AccessGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [isUnlocked, setIsUnlocked] = useState<boolean | null>(null);
  const [accessCode, setAccessCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const revokeAccessLocally = (reasonMsg?: string) => {
    try {
      localStorage.removeItem('myalgo_access_token');
      localStorage.removeItem('myalgo_access_permissions');
      document.cookie = 'myalgo_access_token=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT;';
    } catch {}
    setIsUnlocked(false);
    if (reasonMsg) {
      setError(reasonMsg);
    }
  };

  const verifySessionStatus = async (token: string, isSilentCheck: boolean = false) => {
    try {
      const res = await fetch('/api/access/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: token, checkOnly: true }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        if (data.token) {
          try {
            const serialized = JSON.stringify(data.token);
            const prev = localStorage.getItem('myalgo_access_permissions');
            localStorage.setItem('myalgo_access_permissions', serialized);
            if (prev !== serialized) {
              window.dispatchEvent(new CustomEvent('myalgo-permissions-updated', { detail: data.token }));
            }
          } catch {}
        }
        setIsUnlocked(true);
      } else {
        revokeAccessLocally(
          data.message || 'Access revoked: This access code has been paused or disabled by the administrator.'
        );
      }
    } catch {
      // Fail closed on initial boot verification if server cannot confirm token validity
      if (!isSilentCheck) {
        setIsUnlocked(false);
        setError('Unable to verify access code with server. Please check connection and retry.');
      }
    }
  };

  useEffect(() => {
    // Admin routes handle their own authentication
    if (pathname.startsWith('/admin')) {
      setIsUnlocked(true);
      return;
    }

    const checkTokenNow = () => {
      const savedToken = localStorage.getItem('myalgo_access_token');
      if (!savedToken) {
        setIsUnlocked(false);
        return;
      }
      verifySessionStatus(savedToken.trim().toUpperCase(), false);
    };

    checkTokenNow();

    // Active heartbeat check every 3.5 seconds to enforce immediate revocation on admin pause/disable
    const interval = setInterval(() => {
      const currentToken = localStorage.getItem('myalgo_access_token');
      if (!currentToken) {
        setIsUnlocked(false);
        return;
      }
      verifySessionStatus(currentToken.trim().toUpperCase(), true);
    }, 3500);

    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'myalgo_access_token' && !e.newValue) {
        setIsUnlocked(false);
      }
    };

    // Re-verify immediately whenever user switches back to the tab
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkTokenNow();
      }
    };

    window.addEventListener('storage', handleStorageChange);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      clearInterval(interval);
      window.removeEventListener('storage', handleStorageChange);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [pathname]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessCode.trim()) {
      setError('Please enter your access code');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const res = await fetch('/api/access/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: accessCode.trim() }),
      });

      const data = await res.json();
      if (data.success) {
        localStorage.setItem('myalgo_access_token', accessCode.trim().toUpperCase());
        if (data.token) {
          try {
            localStorage.setItem('myalgo_access_permissions', JSON.stringify(data.token));
          } catch {}
        }
        setIsUnlocked(true);
      } else {
        setError(data.message || 'Invalid or revoked access code');
      }
    } catch (err: any) {
      setError('Failed to verify access code. Try again.');
    } finally {
      setLoading(false);
    }
  };

  // While checking initial state, show a clean loader
  if (isUnlocked === null) {
    return (
      <div className="min-h-screen bg-[#020305] flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-[#2962ff] border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  // If unlocked or admin path, render children
  if (isUnlocked) {
    return <>{children}</>;
  }

  // Access Lock Screen
  return (
    <div className="min-h-screen bg-[#020305] bg-terminal-grid text-zinc-100 flex flex-col items-center justify-center p-4 relative overflow-hidden">
      {/* Subtle Pro Trader Radial Auras */}
      <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[28rem] h-[28rem] bg-[#2962ff]/12 rounded-full blur-3xl pointer-events-none"></div>
      <div className="absolute bottom-1/4 right-1/3 w-72 h-72 bg-[#ffb020]/8 rounded-full blur-3xl pointer-events-none"></div>

      <div className="max-w-md w-full bg-[#07090f]/95 border border-[#1f293d] rounded-2xl p-7 sm:p-8 shadow-[0_24px_60px_-12px_rgba(0,0,0,0.95)] relative backdrop-blur-xl space-y-6 overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#2962ff] via-[#ffb020] to-[#00e676]" />

        {/* Header */}
        <div className="text-center space-y-2 pt-1">
          <div className="w-14 h-14 rounded-xl bg-[#2962ff] mx-auto flex items-center justify-center shadow-[0_0_28px_rgba(41,98,255,0.5)] border border-blue-400/40 mb-3">
            <Lock className="w-7 h-7 text-white" />
          </div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-[#ffb020]/15 border border-[#ffb020]/40 text-[#ffb020] text-[10px] font-mono font-black tracking-wider">
            INSTITUTIONAL NSE / BSE TERMINAL
          </div>
          <h1 className="text-2xl font-black tracking-tight text-white">
            AI Quant India Access Gate
          </h1>
          <p className="text-xs text-zinc-400">
            10-Agent AI Trading Desk is access-controlled. Enter your licensed Access Code to unlock execution.
          </p>
        </div>

        {/* Revocation Warning Alert if administrator disabled the token */}
        {error && (
          <div className="p-3.5 rounded-xl bg-[#ff3b5c]/10 border border-[#ff3b5c]/40 text-rose-300 text-xs flex items-start gap-2.5 shadow-md">
            <AlertTriangle className="w-5 h-5 text-[#ff3b5c] shrink-0 mt-0.5 animate-pulse" />
            <div>
              <p className="font-bold text-white">Access Notice</p>
              <p className="mt-0.5 text-rose-300 leading-relaxed">{error}</p>
            </div>
          </div>
        )}

        {/* Input Form */}
        <form onSubmit={handleUnlock} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-mono font-bold text-zinc-300 flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-[#ffb020]" /> LICENSED ACCESS CODE
            </label>
            <input
              type="text"
              value={accessCode}
              onChange={(e) => setAccessCode(e.target.value.toUpperCase())}
              placeholder="e.g. VIP-ACCESS-2026"
              className="w-full px-4 py-3 rounded-xl bg-[#030508] border border-[#222c42] text-white placeholder-zinc-600 font-mono tracking-widest text-center text-sm focus:outline-none focus:border-[#2962ff] focus:ring-1 focus:ring-[#2962ff] transition-colors uppercase"
              autoFocus
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 rounded-xl bg-[#2962ff] hover:bg-blue-500 text-white font-black text-sm tracking-wide transition-all shadow-[0_0_24px_rgba(41,98,255,0.45)] flex items-center justify-center gap-2 disabled:opacity-50 active:scale-98"
          >
            {loading ? (
              <span className="flex items-center gap-2">
                <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                VERIFYING ACCESS...
              </span>
            ) : (
              <>
                UNLOCK TRADING DESK <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>

        {/* Footer Support Info */}
        <div className="pt-4 border-t border-[#1b2232] flex items-center justify-between text-xs text-zinc-500">
          <span>Contact desk admin for access keys.</span>
          <span className="font-mono text-[10px] text-[#00e676] font-bold">VAULT ENCRYPTED</span>
        </div>
      </div>
    </div>
  );
}
