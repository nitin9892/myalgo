'use client';

import { useState } from 'react';
import { FileText, Search } from 'lucide-react';
import { AccessCodeRecord, AuditCategory, AuditLogEvent } from '@/lib/rbac-demo/types';

interface TelemetryAuditPanelProps {
  logs: AuditLogEvent[];
  actor: AccessCodeRecord;
}

const CATEGORIES: ('ALL' | AuditCategory)[] = [
  'ALL',
  'ACCESS',
  'DELEGATION',
  'PERMISSION',
  'EXECUTION',
  'APPROVAL',
  'SYSTEM',
];

export function TelemetryAuditPanel({ logs, actor }: TelemetryAuditPanelProps) {
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | AuditCategory>('ALL');
  const [search, setSearch] = useState('');

  // Scoped visibility: Owner & Super Admin see full global telemetry; Admins see Desk/User telemetry; Users see their own events
  const visibleLogs = logs.filter((ev) => {
    if (actor.role === 'USER' && ev.actorCode !== actor.code && ev.targetCode !== actor.code) {
      return false;
    }
    if (categoryFilter !== 'ALL' && ev.category !== categoryFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        ev.action.toLowerCase().includes(q) ||
        ev.summary.toLowerCase().includes(q) ||
        ev.actorCode.toLowerCase().includes(q) ||
        (ev.targetCode || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const severityBadge = (sev: AuditLogEvent['severity']) => {
    if (sev === 'CRITICAL') return 'bg-rose-500/20 text-rose-300 border-rose-500/40';
    if (sev === 'WARN') return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
    return 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30';
  };

  return (
    <div className="space-y-4">
      {/* Filter Toolbar */}
      <div className="p-4 rounded-2xl bg-[#0b111c] border border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 flex-wrap">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold border transition-all ${
                categoryFilter === cat
                  ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                  : 'bg-slate-950 text-slate-400 border-slate-800 hover:border-slate-700'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter code, action, or keyword..."
            className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:border-cyan-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Audit Stream */}
      <div className="rounded-2xl bg-[#0b111c] border border-slate-800 overflow-hidden shadow-xl">
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-black text-white flex items-center gap-2">
            <FileText className="w-4 h-4 text-cyan-400" />
            Immutable Telemetry & Audit Log Stream ({visibleLogs.length})
          </h3>
          <span className="text-[10px] font-mono text-slate-500">
            {actor.role === 'USER' ? 'Scoped to Own Key' : 'Full Event Trace'}
          </span>
        </div>

        <div className="divide-y divide-slate-800/70 max-h-[540px] overflow-y-auto">
          {visibleLogs.length === 0 ? (
            <div className="p-8 text-center text-xs font-mono text-slate-500">
              No telemetry events match current filter.
            </div>
          ) : (
            visibleLogs.map((ev) => (
              <div key={ev.id} className="p-3.5 px-5 hover:bg-slate-900/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`px-1.5 py-0.5 rounded border text-[9px] font-mono font-bold ${severityBadge(ev.severity)}`}>
                      {ev.severity}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-[9px] font-mono text-slate-300">
                      {ev.category}
                    </span>
                    <span className="font-mono font-bold text-white">{ev.action}</span>
                    <span className="text-[10px] font-mono text-cyan-300">
                      by {ev.actorCode} ({ev.actorRole})
                    </span>
                    {ev.targetCode && (
                      <span className="text-[10px] font-mono text-amber-300">
                        → {ev.targetCode}
                      </span>
                    )}
                  </div>
                  <p className="text-slate-300 text-xs">{ev.summary}</p>
                  {ev.metadata && Object.keys(ev.metadata).length > 0 && (
                    <div className="text-[10px] font-mono text-slate-500">
                      {Object.entries(ev.metadata)
                        .map(([k, v]) => `${k}=${String(v)}`)
                        .join(' | ')}
                    </div>
                  )}
                </div>

                <div className="text-[10px] font-mono text-slate-500 shrink-0 sm:text-right">
                  <div>{new Date(ev.timestamp).toLocaleTimeString()}</div>
                  <div>{ev.id}</div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
