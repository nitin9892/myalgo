'use client';

import { useState, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { Sidebar } from '@/components/Sidebar';
import { AccessGuard } from '@/components/AccessGuard';
import { Menu, Activity, AlertOctagon, Sun, Moon, LogOut, Radio } from 'lucide-react';
import { useModal } from '@/context/ModalContext';
import { useTheme } from '@/context/ThemeContext';

function getNseSessionInfo() {
  const now = new Date();
  const istStr = now.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const istParts = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  const day = istParts.getDay();
  const mins = istParts.getHours() * 60 + istParts.getMinutes();
  const isMarketOpen = day >= 1 && day <= 5 && mins >= 9 * 60 + 15 && mins <= 15 * 60 + 30;
  return { istStr, isMarketOpen };
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [killSwitchActive, setKillSwitchActive] = useState(false);
  const [clock, setClock] = useState<{ istStr: string; isMarketOpen: boolean }>({
    istStr: '--:--:--',
    isMarketOpen: false,
  });
  const isAdminPath = pathname.startsWith('/admin');
  const { showConfirm, showAlert } = useModal();
  const { theme, toggleTheme } = useTheme();

  const handleSignOut = async () => {
    const confirmed = await showConfirm({
      title: 'Switch Access Code',
      message: 'Lock the terminal and enter another Access Code?',
      type: 'warning',
      confirmText: 'Lock & Switch',
    });
    if (!confirmed) return;

    localStorage.removeItem('myalgo_access_token');
    localStorage.removeItem('myalgo_access_permissions');
    document.cookie = 'myalgo_access_token=; Path=/; Expires=Thu, 01 Jan 1970 00:00:01 GMT;';
    window.location.reload();
  };

  useEffect(() => {
    setClock(getNseSessionInfo());
    const ticker = setInterval(() => setClock(getNseSessionInfo()), 1000);
    return () => clearInterval(ticker);
  }, []);

  useEffect(() => {
    const checkKill = () => {
      try {
        const tok = (localStorage.getItem('myalgo_access_token') || 'DEFAULT').trim().toUpperCase();
        const item = localStorage.getItem(`myalgo_kill_switch_${tok}`) || localStorage.getItem('myalgo_kill_switch');
        if (item) {
          const parsed = JSON.parse(item);
          setKillSwitchActive(!!parsed.active);
        } else {
          setKillSwitchActive(false);
        }
      } catch {}
    };

    checkKill();
    window.addEventListener('storage', checkKill);
    const interval = setInterval(checkKill, 3000);
    return () => {
      window.removeEventListener('storage', checkKill);
      clearInterval(interval);
    };
  }, []);

  const handleResetKillSwitch = async () => {
    const confirmed = await showConfirm({
      title: 'Disarm Kill Switch',
      message: 'Are you sure you want to disarm the Kill Switch and resume normal trading?',
      type: 'warning',
      confirmText: 'Disarm Kill Switch',
    });
    if (!confirmed) return;
    const tok = (localStorage.getItem('myalgo_access_token') || 'DEFAULT').trim().toUpperCase();
    const rawToken = localStorage.getItem('myalgo_access_token') || '';
    try {
      localStorage.removeItem(`myalgo_kill_switch_${tok}`);
      localStorage.removeItem('myalgo_kill_switch');
      window.dispatchEvent(new Event('storage'));
    } catch {}
    setKillSwitchActive(false);
    try {
      await fetch('/api/risk', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-access-token': rawToken,
        },
        body: JSON.stringify({ resetKillSwitch: true }),
      });
      await showAlert({
        title: 'Kill Switch Disarmed',
        message: 'Normal trading has resumed successfully.',
        type: 'success',
      });
      window.location.reload();
    } catch {}
  };

  if (isAdminPath) {
    return (
      <main className="min-h-screen w-full bg-[#020305] p-4 sm:p-6 md:p-8">
        {children}
      </main>
    );
  }

  return (
    <AccessGuard>
      <div className="flex flex-col md:flex-row w-full min-h-screen bg-[#020305] text-zinc-100">
        {/* Mobile Header */}
        <header className="md:hidden flex items-center justify-between px-3.5 py-2.5 bg-[#05070b] border-b border-[#1b2232] shrink-0 sticky top-0 z-30">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#2962ff] flex items-center justify-center shadow-[0_0_16px_rgba(41,98,255,0.4)]">
              <Activity className="w-4 h-4 text-white font-bold" />
            </div>
            <div>
              <span className="font-black text-white text-sm tracking-wide">AI QUANT</span>
              <span className="text-[10px] font-mono text-[#ffb020] block -mt-0.5 font-bold">INDIA DESK</span>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {killSwitchActive && (
              <button
                onClick={handleResetKillSwitch}
                className="px-2 py-1 rounded text-[10px] font-mono font-black bg-[#ff3b5c] text-white flex items-center gap-1 animate-pulse"
              >
                <AlertOctagon className="w-3 h-3 text-white" />
                HALTED
              </button>
            )}

            <button
              onClick={toggleTheme}
              className="p-2 rounded-lg bg-[#0c1018] border border-[#1b2232] text-zinc-300 hover:text-white"
              title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            >
              {theme === 'dark' ? <Sun className="w-4 h-4 text-[#ffb020]" /> : <Moon className="w-4 h-4 text-[#60a5fa]" />}
            </button>

            <button
              onClick={handleSignOut}
              className="p-2 rounded-lg bg-[#0c1018] border border-[#1b2232] text-zinc-300 hover:text-[#ff3b5c]"
              title="Switch Access Code"
            >
              <LogOut className="w-4 h-4" />
            </button>

            <button
              onClick={() => setMobileMenuOpen(true)}
              className="p-2 rounded-lg bg-[#0c1018] border border-[#1b2232] text-zinc-300 hover:text-white"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>
        </header>

        {/* Sidebar Navigation Rail */}
        <Sidebar
          isOpen={mobileMenuOpen}
          onClose={() => setMobileMenuOpen(false)}
        />

        {/* Workspace Column */}
        <div className="flex-1 flex flex-col min-w-0 max-h-screen">
          {/* Desktop Institutional Market Status Tape */}
          <div className="hidden md:flex items-center justify-between px-5 py-2 bg-[#05070b] border-b border-[#1b2232] text-[11px] font-mono shrink-0">
            <div className="flex items-center gap-4">
              <span className="flex items-center gap-1.5 font-bold text-white">
                <Radio className={`w-3.5 h-3.5 ${clock.isMarketOpen ? 'text-[#00e676] animate-pulse' : 'text-[#ffb020]'}`} />
                <span className={clock.isMarketOpen ? 'text-[#00e676]' : 'text-[#ffb020]'}>
                  {clock.isMarketOpen ? 'NSE / BSE LIVE SESSION' : 'NSE / BSE DESK STANDBY'}
                </span>
              </span>
              <span className="text-zinc-600">|</span>
              <span className="text-zinc-400">
                EXECUTION: <strong className="text-[#60a5fa]">OPENALGO • UPSTOX • ZERODHA • DHAN • ANGEL</strong>
              </span>
            </div>

            <div className="flex items-center gap-3">
              {killSwitchActive && (
                <button
                  onClick={handleResetKillSwitch}
                  className="px-2.5 py-0.5 rounded bg-[#ff3b5c] text-white font-black text-[10px] flex items-center gap-1 animate-pulse"
                >
                  <AlertOctagon className="w-3 h-3" />
                  ENGINE HALTED — CLICK TO DISARM
                </button>
              )}
              <span className="px-2 py-0.5 rounded bg-[#0c1018] border border-[#1b2232] text-zinc-200 font-bold">
                {clock.istStr} IST
              </span>
            </div>
          </div>

          <main className="flex-1 overflow-y-auto p-3.5 sm:p-5 md:p-6">
            {children}
          </main>
        </div>
      </div>
    </AccessGuard>
  );
}
