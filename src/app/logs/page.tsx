'use client';

import { useState, useEffect } from 'react';
import {
  Terminal,
  RefreshCw,
  Filter,
  Trash2,
  Search,
} from 'lucide-react';
import { useModal } from '@/context/ModalContext';
import { RegulatoryDisclaimer } from '@/components/RegulatoryDisclaimer';

interface LogEntry {
  id: string;
  timestamp: string;
  level: string;
  source: string;
  message: string;
  metadata?: any;
}

export default function LogsPage() {
  const { showConfirm, showAlert } = useModal();
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedLevel, setSelectedLevel] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [lastRefreshed, setLastRefreshed] = useState<string>('');

  const getHeaders = () => {
    const token = typeof window !== 'undefined' ? localStorage.getItem('myalgo_access_token') || '' : '';
    const adminTok = typeof window !== 'undefined' ? localStorage.getItem('myalgo_admin_token') || '' : '';
    const headers: Record<string, string> = { 'x-access-token': token };
    if (adminTok) headers['x-admin-token'] = adminTok;
    return headers;
  };

  const fetchLogs = async () => {
    try {
      const url = selectedLevel === 'ALL'
        ? '/api/logs?limit=60'
        : `/api/logs?level=${selectedLevel}&limit=60`;
      const res = await fetch(url, { headers: getHeaders() });
      const data = await res.json();
      if (data.success && data.logs) {
        setLogs(data.logs);
      }
      setLastRefreshed(new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST');
    } catch (err) {
      console.error('Failed to fetch logs:', err);
    }
  };

  useEffect(() => {
    fetchLogs();
    const interval = setInterval(fetchLogs, 4000);
    return () => clearInterval(interval);
  }, [selectedLevel]);

  const handleManualRefresh = async () => {
    setLoading(true);
    await fetchLogs();
    setLoading(false);
  };

  const handleClearLogs = async () => {
    const confirmed = await showConfirm({
      title: 'Clear Audit Logs',
      message: 'Clearing system logs requires Admin privileges. Proceed?',
      type: 'danger',
      confirmText: 'Clear Logs',
    });
    if (!confirmed) return;
    try {
      const res = await fetch('/api/logs', {
        method: 'DELETE',
        headers: getHeaders(),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setLogs([]);
      } else {
        await showAlert({
          title: 'Admin Required',
          message: data.message || 'Only administrators can clear system audit logs.',
          type: 'warning',
        });
      }
    } catch (err: any) {
      console.error('Failed to clear logs:', err);
    }
  };

  const filteredLogs = logs.filter((log) => {
    if (!searchTerm.trim()) return true;
    const term = searchTerm.toLowerCase();
    return (
      log.message?.toLowerCase().includes(term) ||
      log.source?.toLowerCase().includes(term) ||
      log.level?.toLowerCase().includes(term)
    );
  });

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#1b2232]">
        <div>
          <h1 className="text-2xl font-black text-white flex items-center gap-2">
            <Terminal className="w-6 h-6 text-[#60a5fa]" />
            Live Execution &amp; Audit Logs
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Real-time IST audit stream of 10-agent consensus, Indian broker routing, Risk Guardian checks, and kill-switch events.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleManualRefresh}
            disabled={loading}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0c1018] hover:bg-[#141c2c] text-zinc-200 text-xs font-mono font-bold border border-[#222c42] transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            REFRESH
          </button>
          <button
            onClick={handleClearLogs}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#ff3b5c]/15 hover:bg-[#ff3b5c] text-[#ff6b84] hover:text-white text-xs font-mono font-bold border border-[#ff3b5c]/40 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            CLEAR
          </button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#07090f] p-3 rounded-xl border border-[#1b2232] text-xs">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-zinc-400 font-mono font-bold mr-1 flex items-center gap-1">
            <Filter className="w-3.5 h-3.5 text-[#ffb020]" /> FILTER:
          </span>
          {['ALL', 'TRADE_SIGNAL', 'INFO', 'WARN', 'ERROR'].map((lvl) => (
            <button
              key={lvl}
              onClick={() => setSelectedLevel(lvl)}
              className={`px-2.5 py-1 rounded font-mono font-bold transition-all border ${
                selectedLevel === lvl
                  ? 'bg-[#2962ff] text-white border-blue-400 shadow-[0_0_12px_rgba(41,98,255,0.4)]'
                  : 'bg-[#030508] text-zinc-400 hover:text-white border-[#1b2232]'
              }`}
            >
              {lvl === 'TRADE_SIGNAL' ? 'SIGNALS' : lvl}
            </button>
          ))}
        </div>

        <div className="relative min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-2.5" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search symbol, source, or text..."
            className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#030508] border border-[#222c42] text-zinc-200 placeholder-zinc-600 text-xs focus:outline-none focus:border-[#2962ff]"
          />
        </div>
      </div>

      <div className="rounded-xl bg-[#07090f] border border-[#1b2232] overflow-hidden font-mono text-xs shadow-2xl">
        <div className="bg-[#030508] px-4 py-3 border-b border-[#1b2232] flex items-center justify-between text-zinc-400">
          <span className="flex items-center gap-2 font-bold text-zinc-200">
            <span className="w-2 h-2 rounded-full bg-[#00e676] animate-pulse shadow-[0_0_8px_#00e676]"></span>
            STREAMING AUDIT TELEMETRY ({filteredLogs.length} EVENTS)
          </span>
          <span className="text-[11px] text-[#ffb020]">{lastRefreshed || 'Syncing...'}</span>
        </div>

        <div className="divide-y divide-[#161c2a] max-h-[550px] overflow-y-auto">
          {filteredLogs.length === 0 ? (
            <div className="p-12 text-center text-zinc-500 font-sans">
              <Terminal className="w-8 h-8 mx-auto mb-2 opacity-40 text-zinc-400" />
              <p>No audit logs found for the selected filter.</p>
              <p className="text-xs text-zinc-600 mt-1">Logs will appear automatically as trade cycles and broker orders run.</p>
            </div>
          ) : (
            filteredLogs.map((log) => {
              const isTrade = log.level === 'TRADE_SIGNAL';
              const isWarn = log.level === 'WARN' || log.level === 'WARNING';
              const isErr = log.level === 'ERROR';

              const formattedTime = log.timestamp
                ? new Date(log.timestamp).toLocaleString('en-IN', {
                    timeZone: 'Asia/Kolkata',
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  }) + ' IST'
                : 'Now';

              return (
                <div key={log.id} className="py-2.5 px-4 flex flex-col sm:flex-row sm:items-start gap-3 hover:bg-[#0c1018] transition-colors">
                  <span className="text-zinc-500 shrink-0 font-medium">{formattedTime}</span>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                    isTrade
                      ? 'bg-[#00e676]/15 text-[#00e676] border border-[#00e676]/40'
                      : isErr
                      ? 'bg-[#ff3b5c]/15 text-[#ff3b5c] border border-[#ff3b5c]/40'
                      : isWarn
                      ? 'bg-[#ffb020]/15 text-[#ffb020] border border-[#ffb020]/40'
                      : 'bg-[#0c1018] text-zinc-300 border border-[#222c42]'
                  }`}>
                    {log.level}
                  </span>
                  <span className="text-[#60a5fa] shrink-0 font-bold">{log.source}</span>
                  <span className="text-zinc-200 break-words flex-1">{log.message}</span>
                </div>
              );
            })
          )}
        </div>
      </div>

      <RegulatoryDisclaimer />
    </div>
  );
}
