import { IndiaNewsItem, NewsEventTag, NewsFeedSummary } from './types';

const RSS_FEEDS: { name: string; url: string; reliability: IndiaNewsItem['reliability'] }[] = [
  {
    name: 'Economic Times Markets',
    url: 'https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms',
    reliability: 'TIER1_MEDIA',
  },
  {
    name: 'LiveMint Markets',
    url: 'https://www.livemint.com/rss/markets',
    reliability: 'TIER1_MEDIA',
  },
  {
    name: 'Moneycontrol Business',
    url: 'https://www.moneycontrol.com/rss/MCtopnews.xml',
    reliability: 'TIER1_MEDIA',
  },
  {
    name: 'RBI Press Releases',
    url: 'https://www.rbi.org.in/pressreleases_rss.xml',
    reliability: 'OFFICIAL_HIGH',
  },
  {
    name: 'Google News India NSE',
    url: 'https://news.google.com/rss/search?q=NSE+Nifty+RBI+SEBI+India+market&hl=en-IN&gl=IN&ceid=IN:en',
    reliability: 'AGGREGATOR',
  },
];

const BULLISH_TERMS = [
  'rally', 'surge', 'jump', 'gain', 'record high', 'outperform', 'upgrade',
  'buy', 'bullish', 'fii inflow', 'strong earnings', 'beat estimates', 'rate cut',
  'expansion', 'breakout', 'rebound', 'profit jumps', 'order win', 'robust growth',
];

const BEARISH_TERMS = [
  'fall', 'drop', 'plunge', 'slump', 'crash', 'sell-off', 'selloff', 'downgrade',
  'fii outflow', 'miss', 'loss widens', 'inflation spike', 'rate hike', 'warning',
  'probe', 'penalty', 'sebi notice', 'weakness', 'decline', 'tumble', 'geopolitical',
];

const MACRO_EVENT_TERMS = [
  'rbi', 'mpc', 'repo rate', 'fomc', 'fed', 'cpi', 'inflation', 'gdp', 'budget',
  'sebi', 'fii', 'dii', 'crude', 'usd/inr',
];

const KNOWN_TICKERS = [
  'NIFTY', 'BANKNIFTY', 'FINNIFTY', 'SENSEX', 'RELIANCE', 'HDFCBANK', 'HDFC',
  'ICICIBANK', 'ICICI', 'INFY', 'INFOSYS', 'TCS', 'SBIN', 'SBI', 'TATAMOTORS',
  'TATA', 'BHARTIARTL', 'AIRTEL', 'AXISBANK', 'AXIS', 'LT', 'BAJFINANCE', 'ITC', 'WIPRO', 'ADANI',
];

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]*>/g, '')
    .trim();
}

function classifyNewsItem(
  title: string,
  source: string,
  reliability: IndiaNewsItem['reliability'],
  link: string,
  pubDate: string,
  idx: number,
  targetSym?: string
): IndiaNewsItem {
  const lower = title.toLowerCase();
  const upper = title.toUpperCase();

  let score = 0;
  for (const t of BULLISH_TERMS) if (lower.includes(t)) score += 0.3;
  for (const t of BEARISH_TERMS) if (lower.includes(t)) score -= 0.3;
  score = Math.max(-1, Math.min(1, Number(score.toFixed(2))));

  const sentiment: IndiaNewsItem['sentiment'] =
    score >= 0.2 ? 'BULLISH' : score <= -0.2 ? 'BEARISH' : 'NEUTRAL';

  let eventTag: NewsEventTag = 'SECTOR_NEWS';
  if (lower.includes('rbi') || lower.includes('mpc') || lower.includes('inflation') || lower.includes('gdp') || lower.includes('budget')) {
    eventTag = 'RBI_MACRO';
  } else if (lower.includes('fed') || lower.includes('us ') || lower.includes('crude') || lower.includes('asian') || lower.includes('global')) {
    eventTag = 'GLOBAL_FED';
  } else if (lower.includes('fii') || lower.includes('dii') || lower.includes('foreign investors')) {
    eventTag = 'FII_DII';
  } else if (lower.includes('q1') || lower.includes('q2') || lower.includes('q3') || lower.includes('q4') || lower.includes('profit') || lower.includes('earnings') || lower.includes('results')) {
    eventTag = 'EARNINGS';
  } else if (lower.includes('sebi') || lower.includes('nse') || lower.includes('bse') || lower.includes('circular')) {
    eventTag = 'REGULATORY';
  }

  const matchedTickers = KNOWN_TICKERS.filter((tk) => upper.includes(tk));
  const isMacroHigh = MACRO_EVENT_TERMS.some((m) => lower.includes(m));
  const impact: IndiaNewsItem['impact'] =
    reliability === 'OFFICIAL_HIGH' || isMacroHigh || Math.abs(score) >= 0.6
      ? 'HIGH'
      : matchedTickers.length > 0
        ? 'MEDIUM'
        : 'LOW';

  let publishedMs = Date.now();
  try {
    const parsed = new Date(pubDate).getTime();
    if (Number.isFinite(parsed) && parsed > 0) publishedMs = parsed;
  } catch {}

  // Never treat old news as breaking news (Section 3 Agent 3 requirement)
  const ageHours = Number(Math.max(0, (Date.now() - publishedMs) / 3600_000).toFixed(1));
  const isStale = ageHours > 36;
  const cleanTarget = (targetSym || '').toUpperCase().replace('.NS', '');
  const relevanceBase =
    (cleanTarget && matchedTickers.includes(cleanTarget) ? 0.45 : 0.15) +
    (impact === 'HIGH' ? 0.35 : impact === 'MEDIUM' ? 0.2 : 0.1) +
    (isStale ? -0.35 : 0.2);
  const relevanceScore = Number(Math.max(0.05, Math.min(1, relevanceBase)).toFixed(2));

  const expectedImpactDuration: IndiaNewsItem['expectedImpactDuration'] =
    eventTag === 'RBI_MACRO' || eventTag === 'REGULATORY' || eventTag === 'GLOBAL_FED'
      ? 'MACRO_MULTI_WEEK'
      : eventTag === 'EARNINGS'
        ? 'SWING_2_5D'
        : 'INTRADAY';

  return {
    id: `NEWS-${idx}-${Math.abs(title.length * 37)}`,
    title,
    source,
    reliability,
    relevanceScore,
    ageHours,
    isStale,
    expectedImpactDuration,
    link,
    publishedAt: new Date(publishedMs).toISOString(),
    sentiment,
    sentimentScore: score,
    eventTag,
    impact,
    matchedTickers,
  };
}

function parseRssXml(
  xml: string,
  sourceName: string,
  reliability: IndiaNewsItem['reliability'],
  targetSym?: string
): IndiaNewsItem[] {
  const items: IndiaNewsItem[] = [];
  const itemMatches = xml.match(/<item>([\s\S]*?)<\/item>/gi) || [];

  for (let i = 0; i < Math.min(itemMatches.length, 10); i++) {
    const block = itemMatches[i];
    const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/i);
    const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/i);
    const pubMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i);

    const title = titleMatch ? decodeXmlEntities(titleMatch[1]) : '';
    const link = linkMatch ? decodeXmlEntities(linkMatch[1]) : '';
    const pubDate = pubMatch ? decodeXmlEntities(pubMatch[1]) : '';

    if (title && title.length > 10) {
      items.push(classifyNewsItem(title, sourceName, reliability, link, pubDate, items.length, targetSym));
    }
  }
  return items;
}

export async function fetchIndiaMarketNews(targetSymbol?: string): Promise<NewsFeedSummary> {
  const allItems: IndiaNewsItem[] = [];
  const sourcesUsed: string[] = [];

  await Promise.all(
    RSS_FEEDS.map(async (feed) => {
      try {
        const res = await fetch(feed.url, {
          headers: { 'User-Agent': 'Mozilla/5.0' },
          signal: AbortSignal.timeout(4500),
          cache: 'no-store',
        });
        if (!res.ok) return;
        const xml = await res.text();
        const parsed = parseRssXml(xml, feed.name, feed.reliability, targetSymbol);
        if (parsed.length > 0) {
          sourcesUsed.push(feed.name);
          allItems.push(...parsed);
        }
      } catch {}
    })
  );

  const seen = new Set<string>();
  const deduped = allItems.filter((item) => {
    const key = item.title.toLowerCase().slice(0, 48);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  deduped.sort((a, b) => {
    if (a.isStale !== b.isStale) return a.isStale ? 1 : -1;
    if (b.relevanceScore !== a.relevanceScore) return b.relevanceScore - a.relevanceScore;
    return new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();
  });

  const finalItems = deduped.slice(0, 24);
  const freshItems = finalItems.filter((i) => !i.isStale);
  const scoringSet = freshItems.length > 0 ? freshItems : finalItems;

  const bullishCount = scoringSet.filter((i) => i.sentiment === 'BULLISH').length;
  const bearishCount = scoringSet.filter((i) => i.sentiment === 'BEARISH').length;
  const aggregateScore =
    scoringSet.length > 0
      ? Number((scoringSet.reduce((acc, i) => acc + i.sentimentScore * i.relevanceScore, 0) / scoringSet.length).toFixed(2))
      : 0;

  const aggregateBias: NewsFeedSummary['aggregateBias'] =
    aggregateScore >= 0.08 ? 'BULLISH' : aggregateScore <= -0.08 ? 'BEARISH' : 'NEUTRAL';

  const highImpactMacroFlags = freshItems
    .filter((i) => i.impact === 'HIGH' && (i.eventTag === 'RBI_MACRO' || i.eventTag === 'GLOBAL_FED' || i.eventTag === 'REGULATORY'))
    .slice(0, 3)
    .map((i) => `[${i.eventTag} • ${i.ageHours}h ago] ${i.title}`);

  return {
    items: finalItems,
    freshItemsCount: freshItems.length,
    aggregateScore,
    aggregateBias,
    bullishCount,
    bearishCount,
    highImpactMacroFlags,
    sourcesUsed: Array.from(new Set(sourcesUsed)),
    fetchedAt: new Date().toISOString(),
  };
}
