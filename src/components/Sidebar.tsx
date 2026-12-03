'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, useEffect } from 'react';
import {
  Cpu,
  Wallet,
  Terminal,
  Activity,
  Lock,
  ShieldCheck,
  X,
  AlertOctagon,
  Sun,
  Moon,
  LogOut,
} from 'lucide-react';
import { useModal } from '@/context/ModalContext';
import { useTheme } from '@/context/ThemeContext';

const navItems = [
  { name: 'AI Command Desk', href: '/', icon: Cpu, tag: '10-AGENTS' },
  { name: 'Brokers & API Vault', href: '/brokers', icon: Wallet, tag: 'NSE/BSE' },
  { name: 'Audit & Decision Logs', href: '/logs', icon: Terminal, tag: 'STREAM' },
  { name: 'SaaS & Admin Console', href: '/admin', icon: ShieldCheck, tag: 'ROOT' },
];

interface SidebarProps {
  isOpen?: boolean;
  onClose?: () => void;
}

export function Sidebar({ isOpen, onClose }: SidebarProps) {
  const pathname = usePathname();
  const [killSwitchActive, setKillSwitchActive] = useState(false);
  const { showConfirm, showAlert } = useModal();
  const { theme, toggleTheme } = useTheme();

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

  const getTokenHeader = () => {
    const token = typeof window !== 'undefined' ? localStorage.getItem('myalgo_access_token') || '' : '';
    return {
      'Content-Type': 'application/json',
      'x-access-token': token,
    };
  };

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

  const handleLockTerminal = () => {
    localStorage.removeItem('myalgo_access_token');
    localStorage.removeItem('myalgo_access_permissions');
    document.cookie = 'myalgo_access_token=; Path=/; Expires=Thu, 01 Jan 1970 00:00:01 GMT;';
    window.location.reload();
  };

  const handleTriggerKillSwitch = async () => {
    const confirmed = await showConfirm({
      title: 'EMERGENCY KILL SWITCH',
      message: 'Immediately close all open trades, square off active positions, and freeze algorithmic execution?',
      type: 'danger',
      confirmText: 'TRIGGER KILL SWITCH',
    });
    if (!confirmed) return;

    const reason = 'Manual emergency kill switch triggered by user';
    const tok = (localStorage.getItem('myalgo_access_token') || 'DEFAULT').trim().toUpperCase();
    try {
      localStorage.setItem(`myalgo_kill_switch_${tok}`, JSON.stringify({ active: true, reason, timestamp: Date.now() }));
      window.dispatchEvent(new Event('storage'));
    } catch {}
    setKillSwitchActive(true);
    try {
      await fetch('/api/risk', {
        method: 'POST',
        headers: getTokenHeader(),
        body: JSON.stringify({ triggerEmergencyKill: true }),
      });
      await showAlert({
        title: 'Kill Switch Activated',
        message: 'All positions squared off & trading halted immediately.',
        type: 'danger',
      });
      window.location.reload();
    } catch {}
  };

  const handleResetKillSwitch = async () => {
    const confirmed = await showConfirm({
      title: 'Disarm Kill Switch',
      message: 'Disarm the Emergency Kill Switch and resume algorithmic execution?',
      type: 'warning',
      confirmText: 'Disarm Kill Switch',
    });
    if (!confirmed) return;

    const tok = (localStorage.getItem('myalgo_access_token') || 'DEFAULT').trim().toUpperCase();
    try {
      localStorage.removeItem(`myalgo_kill_switch_${tok}`);
      localStorage.removeItem('myalgo_kill_switch');
      window.dispatchEvent(new Event('storage'));
    } catch {}
    setKillSwitchActive(false);
    try {
      await fetch('/api/risk', {
        method: 'POST',
        headers: getTokenHeader(),
        body: JSON.stringify({ resetKillSwitch: true }),
      });
      await showAlert({
        title: 'Kill Switch Disarmed',
        message: 'Normal algorithmic execution resumed.',
        type: 'success',
      });
      window.location.reload();
    } catch {}
  };

  const content = (
    <div className="flex flex-col justify-between h-full p-3.5 bg-[#05070b]">
      <div>
        {/* Pro Desk Brand Header */}
        <div className="flex items-center justify-between px-2 py-3.5 mb-4 border-b border-[#1b2232]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-[#2962ff] flex items-center justify-center shadow-[0_0_20px_rgba(41,98,255,0.45)] border border-blue-400/40">
              <Activity className="w-5 h-5 text-white stroke-[2.5]" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h1 className="font-black text-sm tracking-wider text-white">AI QUANT</h1>
                <span className="px-1.5 py-0.5 rounded bg-[#ffb020]/15 border border-[#ffb020]/40 text-[#ffb020] text-[9px] font-mono font-black">
                  PRO
                </span>
              </div>
              <p className="text-[10px] font-mono text-[#00e676] font-bold flex items-center gap-1.5 mt-0.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#00e676] animate-pulse shadow-[0_0_8px_#00e676]"></span>
                INDIA NSE • BSE DESK
              </p>
            </div>
          </div>
          {onClose && (
            <button
              onClick={onClose}
              className="md:hidden text-zinc-400 hover:text-white p-1.5 rounded-lg bg-[#0c1018] border border-[#1b2232]"
              aria-label="Close navigation"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="px-2 mb-2 text-[10px] font-mono font-bold tracking-widest text-zinc-500 uppercase">
          Trading Workspaces
        </div>

        {/* Navigation Links */}
        <nav className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = pathname === item.href;
            return (
              <Link
                key={item.name}
                href={item.href}
                onClick={onClose}
                className={`flex items-center justify-between px-3 py-2.5 rounded-lg text-xs font-bold transition-all border-l-2 ${
                  isActive
                    ? 'bg-[#2962ff]/15 text-white border-l-[#2962ff] border-y border-r border-y-[#2962ff]/25 border-r-[#2962ff]/25 shadow-[0_0_18px_-6px_rgba(41,98,255,0.45)]'
                    : 'text-zinc-400 border-l-transparent hover:text-zinc-100 hover:bg-[#0c1018]'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Icon className={`w-4 h-4 ${isActive ? 'text-[#60a5fa]' : 'text-zinc-500'}`} />
                  <span>{item.name}</span>
                </div>
                <span
                  className={`text-[9px] font-mono px-1.5 py-0.5 rounded ${
                    isActive
                      ? 'bg-[#2962ff] text-white font-black'
                      : 'bg-[#0b0f17] text-zinc-500 border border-[#1b2232]'
                  }`}
                >
                  {item.tag}
                </span>
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Footer Controls & Risk Shield */}
      <div className="pt-3.5 border-t border-[#1b2232] text-xs space-y-2">
        <button
          onClick={toggleTheme}
          className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-[#090c14] hover:bg-[#101624] text-zinc-300 hover:text-white border border-[#1b2232] transition-all text-[11px] font-semibold"
          title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
        >
          <div className="flex items-center gap-2">
            {theme === 'dark' ? (
              <Sun className="w-3.5 h-3.5 text-[#ffb020]" />
            ) : (
              <Moon className="w-3.5 h-3.5 text-[#60a5fa]" />
            )}
            <span>{theme === 'dark' ? 'Light Surface' : 'Pro Dark Mode'}</span>
          </div>
          <span className="text-[9px] uppercase font-mono px-1.5 py-0.5 rounded bg-[#030508] border border-[#1b2232] text-[#ffb020] font-bold">
            {theme}
          </span>
        </button>

        <button
          onClick={handleSignOut}
          className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-[#090c14] hover:bg-[#ff3b5c]/15 text-zinc-300 hover:text-[#ff6b84] border border-[#1b2232] hover:border-[#ff3b5c]/40 transition-all text-[11px] font-semibold group"
          title="Sign out of current access code"
        >
          <div className="flex items-center gap-2">
            <LogOut className="w-3.5 h-3.5 text-zinc-500 group-hover:text-[#ff3b5c] transition-colors" />
            <span>Switch Code</span>
          </div>
          <span className="text-[10px] text-zinc-500 group-hover:text-[#ff6b84] font-mono">
            KEY &rarr;
          </span>
        </button>

        <div className="flex items-center justify-between px-1 pt-0.5 text-zinc-500">
          <span className="text-[10px] font-mono font-bold tracking-wider">DESK v3.0 • IST</span>
          <button
            onClick={handleLockTerminal}
            className="flex items-center gap-1 text-zinc-400 hover:text-[#ff3b5c] transition-colors font-mono text-[10px] font-bold"
            title="Lock Terminal"
          >
            <Lock className="w-3 h-3" /> LOCK
          </button>
        </div>

        {/* Emergency Kill Switch */}
        {killSwitchActive ? (
          <div className="p-3 rounded-lg bg-[#ff3b5c]/20 border border-[#ff3b5c] space-y-2 shadow-[0_0_20px_rgba(255,59,92,0.3)]">
            <div className="flex items-center justify-between text-[11px] text-rose-200">
              <span className="font-black flex items-center gap-1.5">
                <AlertOctagon className="w-3.5 h-3.5 text-[#ff3b5c] animate-bounce" />
                KILL SWITCH
              </span>
              <span className="text-white font-black text-[9px] px-1.5 py-0.5 rounded bg-[#ff3b5c] uppercase">
                HALTED
              </span>
            </div>
            <button
              onClick={handleResetKillSwitch}
              className="w-full py-1.5 rounded bg-[#ff3b5c] hover:bg-rose-500 text-white font-black text-[11px] transition-colors text-center"
            >
              DISARM SYSTEM
            </button>
          </div>
        ) : (
          <div className="p-2.5 rounded-lg bg-[#080b12] border border-[#1b2232] space-y-2">
            <div className="flex items-center justify-between text-[10px] font-mono">
              <span className="text-zinc-400 font-bold">CAPITAL SHIELD</span>
              <span className="text-[#00e676] font-black flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-[#00e676] animate-pulse shadow-[0_0_6px_#00e676]"></span>
                ARMED
              </span>
            </div>
            <button
              onClick={handleTriggerKillSwitch}
              className="w-full py-1.5 rounded bg-[#ff3b5c]/15 hover:bg-[#ff3b5c] text-[#ff6b84] hover:text-white border border-[#ff3b5c]/40 text-[10px] font-mono font-black tracking-wide transition-all text-center"
            >
              EMERGENCY KILL SWITCH
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden md:flex w-64 bg-[#05070b] border-r border-[#1b2232] flex-col shrink-0">
        {content}
      </aside>

      {isOpen && (
        <div className="fixed inset-0 z-50 md:hidden bg-black/85 backdrop-blur-sm flex">
          <div className="w-72 max-w-[85vw] bg-[#05070b] border-r border-[#1b2232] h-full shadow-2xl">
            {content}
          </div>
          <div className="flex-1" onClick={onClose} />
        </div>
      )}
    </>
  );
}
