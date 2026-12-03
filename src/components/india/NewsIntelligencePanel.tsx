'use client';

import { AlertOctagon, ExternalLink, Newspaper } from 'lucide-react';
import { NewsFeedSummary } from '@/lib/india/types';

interface NewsIntelligencePanelProps {
  news: NewsFeedSummary;
}

export function NewsIntelligencePanel({ news }: NewsIntelligencePanelProps) {
  return (
    <div className="space-y-5">
      <div className="p-5 rounded-xl bg-[#07090f] border border-[#1b2232] flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-black text-white flex items-center gap-2">
            <Newspaper className="w-4 h-4 text-[#ffb020]" />
            Live NSE, RBI &amp; Indian Financial News Wire
          </h3>
          <p className="text-xs text-zinc-400 mt-0.5 font-mono">
            Sources: {news.sourcesUsed.length > 0 ? news.sourcesUsed.join(' • ') : 'RSS Market Wire'} • Fresh (&lt;36h): {news.freshItemsCount}
          </p>
        </div>

        <div className="flex items-center gap-2.5 font-mono text-xs flex-wrap">
          <span className="px-3 py-1 rounded bg-[#00e676]/15 border border-[#00e676]/40 text-[#00e676] font-bold">
            BULLISH: {news.bullishCount}
          </span>
          <span className="px-3 py-1 rounded bg-[#ff3b5c]/15 border border-[#ff3b5c]/40 text-[#ff3b5c] font-bold">
            BEARISH: {news.bearishCount}
          </span>
          <span
            className={`px-3 py-1 rounded border font-black ${
              news.aggregateBias === 'BULLISH'
                ? 'bg-[#00e676]/20 border-[#00e676]/60 text-[#00e676]'
                : news.aggregateBias === 'BEARISH'
                  ? 'bg-[#ff3b5c]/20 border-[#ff3b5c]/60 text-[#ff3b5c]'
                  : 'bg-[#0c1018] border-[#263147] text-zinc-200'
            }`}
          >
            BIAS: {news.aggregateBias} ({news.aggregateScore})
          </span>
        </div>
      </div>

      {news.highImpactMacroFlags.length > 0 && (
        <div className="p-4 rounded-xl bg-[#ffb020]/10 border border-[#ffb020]/50 space-y-1.5">
          <div className="text-xs font-mono font-black text-[#ffb020] flex items-center gap-2">
            <AlertOctagon className="w-4 h-4" />
            HIGH-IMPACT FRESH MACRO / REGULATORY CATALYSTS
          </div>
          <ul className="space-y-1 text-xs text-amber-100 font-mono">
            {news.highImpactMacroFlags.map((f, i) => (
              <li key={i}>• {f}</li>
            ))}
          </ul>
        </div>
      )}

      {news.items.length === 0 ? (
        <div className="p-8 rounded-xl bg-[#07090f] border border-[#1b2232] text-center text-xs font-mono text-zinc-400">
          No live RSS headlines reachable in current environment. Zero synthetic headlines invented.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {news.items.map((item) => (
            <div
              key={item.id}
              className={`p-4 rounded-xl bg-[#07090f] border flex flex-col justify-between gap-3 transition-colors ${
                item.isStale ? 'border-[#151a26] opacity-60' : 'border-[#1b2232] hover:border-[#2962ff]/50'
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-mono text-[#60a5fa] font-black">{item.source}</span>
                    <span className="px-1.5 py-0.5 rounded bg-[#030508] border border-[#1b2232] text-[9px] font-mono text-zinc-400">
                      {item.reliability}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="px-1.5 py-0.5 rounded bg-[#030508] border border-[#1b2232] text-[9px] font-mono text-zinc-300">
                      {item.expectedImpactDuration}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[9px] font-mono font-black border ${
                        item.sentiment === 'BULLISH'
                          ? 'bg-[#00e676]/15 border-[#00e676]/40 text-[#00e676]'
                          : item.sentiment === 'BEARISH'
                            ? 'bg-[#ff3b5c]/15 border-[#ff3b5c]/40 text-[#ff3b5c]'
                            : 'bg-[#0c1018] border-[#263147] text-zinc-300'
                      }`}
                    >
                      {item.sentiment}
                    </span>
                  </div>
                </div>

                <h4 className="text-xs sm:text-sm font-bold text-white leading-snug">{item.title}</h4>
              </div>

              <div className="pt-2 border-t border-[#161c2a] flex items-center justify-between gap-2 text-[10px] font-mono">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className={item.isStale ? 'text-[#ffb020]' : 'text-zinc-400'}>
                    {item.ageHours}h ago {item.isStale ? '(STALE)' : '• Rel ' + Math.round(item.relevanceScore * 100) + '%'}
                  </span>
                  {item.matchedTickers.slice(0, 3).map((tk) => (
                    <span key={tk} className="px-1.5 py-0.5 rounded bg-[#2962ff]/15 border border-[#2962ff]/40 text-[#60a5fa] font-bold">
                      {tk}
                    </span>
                  ))}
                </div>

                {item.link && (
                  <a href={item.link} target="_blank" rel="noreferrer" className="text-[#ffb020] hover:underline flex items-center gap-1 shrink-0 font-bold">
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
