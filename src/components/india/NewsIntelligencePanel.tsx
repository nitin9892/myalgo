'use client';

import { AlertOctagon, ExternalLink, Newspaper } from 'lucide-react';
import { NewsFeedSummary } from '@/lib/india/types';

interface NewsIntelligencePanelProps {
  news: NewsFeedSummary;
}

export function NewsIntelligencePanel({ news }: NewsIntelligencePanelProps) {
  return (
    <div className="space-y-5">
      <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-black text-white flex items-center gap-2">
            <Newspaper className="w-4 h-4 text-cyan-400" />
            Live NSE, RBI & Indian Financial News Intelligence
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Sources: {news.sourcesUsed.length > 0 ? news.sourcesUsed.join(' • ') : 'RSS Market Wire'} • Fresh (&lt;36h): {news.freshItemsCount}
          </p>
        </div>

        <div className="flex items-center gap-2.5 font-mono text-xs flex-wrap">
          <span className="px-3 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
            Bullish: {news.bullishCount}
          </span>
          <span className="px-3 py-1 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300">
            Bearish: {news.bearishCount}
          </span>
          <span
            className={`px-3 py-1 rounded-lg border font-black ${
              news.aggregateBias === 'BULLISH'
                ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                : news.aggregateBias === 'BEARISH'
                  ? 'bg-rose-500/20 border-rose-500/40 text-rose-300'
                  : 'bg-slate-800 border-slate-700 text-slate-200'
            }`}
          >
            Relevance-Weighted Bias: {news.aggregateBias} ({news.aggregateScore})
          </span>
        </div>
      </div>

      {news.highImpactMacroFlags.length > 0 && (
        <div className="p-4 rounded-xl bg-amber-950/30 border border-amber-500/40 space-y-1.5">
          <div className="text-xs font-black text-amber-300 flex items-center gap-2">
            <AlertOctagon className="w-4 h-4" />
            HIGH-IMPACT FRESH MACRO / REGULATORY CATALYSTS
          </div>
          <ul className="space-y-1 text-xs text-amber-100/90 font-mono">
            {news.highImpactMacroFlags.map((f, i) => (
              <li key={i}>• {f}</li>
            ))}
          </ul>
        </div>
      )}

      {news.items.length === 0 ? (
        <div className="p-8 rounded-2xl bg-slate-900 border border-slate-800 text-center text-xs font-mono text-slate-400">
          No live RSS headlines reachable in current environment. Zero synthetic headlines invented.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {news.items.map((item) => (
            <div
              key={item.id}
              className={`p-4 rounded-xl bg-slate-900 border flex flex-col justify-between gap-3 transition-colors ${
                item.isStale ? 'border-slate-900 opacity-60' : 'border-slate-800 hover:border-slate-700'
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-mono text-cyan-300 font-bold">{item.source}</span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-800 text-[9px] font-mono text-slate-400">
                      {item.reliability}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-800 text-[9px] font-mono text-slate-300">
                      {item.expectedImpactDuration}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[9px] font-mono font-black border ${
                        item.sentiment === 'BULLISH'
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                          : item.sentiment === 'BEARISH'
                            ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                            : 'bg-slate-800 border-slate-700 text-slate-300'
                      }`}
                    >
                      {item.sentiment}
                    </span>
                  </div>
                </div>

                <h4 className="text-xs sm:text-sm font-bold text-white leading-snug">{item.title}</h4>
              </div>

              <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2 text-[10px] font-mono">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className={item.isStale ? 'text-amber-400' : 'text-slate-400'}>
                    {item.ageHours}h ago {item.isStale ? '(STALE)' : '• Rel ' + Math.round(item.relevanceScore * 100) + '%'}
                  </span>
                  {item.matchedTickers.slice(0, 3).map((tk) => (
                    <span key={tk} className="px-1.5 py-0.5 rounded bg-cyan-500/10 border border-cyan-500/30 text-cyan-300">
                      {tk}
                    </span>
                  ))}
                </div>

                {item.link && (
                  <a href={item.link} target="_blank" rel="noreferrer" className="text-cyan-400 hover:text-cyan-300 flex items-center gap-1 shrink-0">
                    Read <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
