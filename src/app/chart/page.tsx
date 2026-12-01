'use client';

import { useEffect, useState } from 'react';
import { BarChart2 } from 'lucide-react';
import { LiveChartViewer } from '@/components/LiveChartViewer';
import { RegulatoryDisclaimer } from '@/components/RegulatoryDisclaimer';

export default function LiveChartPage() {
  const [defaultSymbol, setDefaultSymbol] = useState('BTCUSD');

  useEffect(() => {
    const syncDefaultSymbol = () => {
      try {
        const raw = localStorage.getItem('myalgo_access_permissions');
        if (!raw) return;
        const parsed = JSON.parse(raw);
        const brokers: string[] = Array.isArray(parsed.allowed_brokers) ? parsed.allowed_brokers : [];
        if (brokers.length > 0 && !brokers.includes('DELTA')) {
          if (brokers.includes('DHAN')) setDefaultSymbol('NIFTY');
          else if (brokers.includes('MT5')) setDefaultSymbol('EURUSD');
        } else {
          setDefaultSymbol('BTCUSD');
        }
      } catch {
        // Ignore parse error
      }
    };
    syncDefaultSymbol();
    window.addEventListener('myalgo-permissions-updated', syncDefaultSymbol);
    return () => window.removeEventListener('myalgo-permissions-updated', syncDefaultSymbol);
  }, []);

  return (
    <div className="p-4 sm:p-6 max-w-[1600px] mx-auto space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-800">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-white flex items-center gap-2">
            <BarChart2 className="w-6 h-6 text-cyan-400" />
            Live Market Terminal Chart & Bot Vision
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Interactive multi-asset candlestick feed overlaid with Order Blocks, Fair Value Gaps, EMA 20/50, PDH/PDL, and live strategy execution lines.
          </p>
        </div>
      </div>

      {/* Main Chart Viewer Component */}
      <LiveChartViewer initialSymbol={defaultSymbol} />

      {/* Legal & Risk Disclaimer */}
      <RegulatoryDisclaimer />
    </div>
  );
}
