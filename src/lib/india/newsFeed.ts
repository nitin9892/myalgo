import { IndiaNewsItem, NewsEventTag, NewsFeedSummary } from './types';

const RSS_FEEDS: { name: string; url: string }[] = [
  {
    name: 'Economic Times Markets',
    url: 'https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms',
  },
  {
    name: 'LiveMint Markets',
    url: 'https://www.livemint.com/rss/markets',
  },
  {
    name: 'Moneycontrol Business',
    url: 'https://www.moneycontrol.com/rss/MCtopnews.xml',
  },
  {
    name: 'Google News India NSE',
    url: 'https://news.google.com/rss/search?q=NSE+Nifty+RBI+Indian+stock+market&hl=en-IN&gl=IN&ceid=IN:en',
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
  'sebi', 'fii', 'dii', 'expiry',
];

const KNOWN_TICKERS = [
  'NIFTY', 'BANKNIFTY', 'RELIANCE', 'HDFCBANK', 'HDFC', 'ICICIBANK', 'ICICI',
  'INFY', 'INFOSYS', 'TCS', 'SBIN', 'SBI', 'TATAMOTORS', 'TATA', 'BHARTIARTL',
  'AIRTEL', 'AXISBANK', 'AXIS', 'LT', 'BAJFINANCE', 'ITC', 'WIPRO', 'ADANI',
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

function classifyNewsItem(title: string, source: string, link: string, pubDate: string, idx: number): IndiaNewsItem {
  const lower = title.toLowerCase();
  const upper = title.toUpperCase();

  let score = 0;
  for (const t of BULLISH_TERMS) {
    if (lower.includes(t)) score += 0.3;
  }
  for (const t of BEARISH_TERMS) {
    if (lower.includes(t)) score -= 0.3;
  }
  score = Math.max(-1, Math.min(1, Number(score.toFixed(2))));

  const sentiment: IndiaNewsItem['sentiment'] =
    score >= 0.2 ? 'BULLISH' : score <= -0.2 ? 'BEARISH' : 'NEUTRAL';

  let eventTag: NewsEventTag = 'SECTOR_NEWS';
  if (lower.includes('rbi') || lower.includes('mpc') || lower.includes('inflation') || lower.includes('gdp')) {
    eventTag = 'RBI_MACRO';
  } else if (lower.includes('fed') || lower.includes('us ') || lower.includes('crude') || lower.includes('global')) {
    eventTag = 'GLOBAL_FED';
  } else if (lower.includes('fii') || lower.includes('dii') || lower.includes('foreign investors')) {
    eventTag = 'FII_DII';
  } else if (lower.includes('q1') || lower.includes('q2') || lower.includes('q3') || lower.includes('q4') || lower.includes('profit') || lower.includes('earnings') || lower.includes('results')) {
    eventTag = 'EARNINGS';
  } else if (lower.includes('sebi') || lower.includes('nse') || lower.includes('circular')) {
    eventTag = 'REGULATORY';
  }

  const matchedTickers = KNOWN_TICKERS.filter((tk) => upper.includes(tk));
  const isMacroHigh = MACRO_EVENT_TERMS.some((m) => lower.includes(m));
  const impact: IndiaNewsItem['impact'] =
    isMacroHigh || Math.abs(score) >= 0.6 ? 'HIGH' : matchedTickers.length > 0 ? 'MEDIUM' : 'LOW';

  let isoDate = new Date().toISOString();
  try {
    const parsedDate = new Date(pubDate);
    if (!Number.isNaN(parsedDate.getTime())) isoDate = parsedDate.toISOString();
  } catch {}

  return {
    id: `NEWS-${idx}-${Math.abs(title.length * 37)}`,
    title,
    source,
    link,
    publishedAt: isoDate,
    sentiment,
    sentimentScore: score,
    eventTag,
    impact,
    matchedTickers,
  };
}

function parseRssXml(xml: string, sourceName: string): IndiaNewsItem[] {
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
      items.push(classifyNewsItem(title, sourceName, link, pubDate, items.length));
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
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 4500);
        const res = await fetch(feed.url, {
          headers: { 'User-Agent': 'Mozilla/5.0' },
          signal: controller.signal,
          cache: 'no-store',
        });
        clearTimeout(timer);
        if (!res.ok) return;
        const xml = await res.text();
        const parsed = parseRssXml(xml, feed.name);
        if (parsed.length > 0) {
          sourcesUsed.push(feed.name);
          allItems.push(...parsed);
        }
      } catch {
        // Ignore individual feed timeout and rely on other live RSS feeds
      }
    })
  );

  // Deduplicate similar headlines
  const seen = new Set<string>();
  const deduped = allItems.filter((item) => {
    const key = item.title.toLowerCase().slice(0, 48);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  // Sort newest first & bubble target symbol hits if applicable
  const cleanTarget = (targetSymbol || '').toUpperCase().replace('.NS', '');
  deduped.sort((a, b) => {
    const aHit = cleanTarget && a.matchedTickers.includes(cleanTarget) ? 1 : 0;
    const bHit = cleanTarget && b.matchedTickers.includes(cleanTarget) ? 1 : 0;
    if (aHit !== bHit) return bHit - aHit;
    return new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();
  });

  const finalItems = deduped.slice(0, 20);
  const bullishCount = finalItems.filter((i) => i.sentiment === 'BULLISH').length;
  const bearishCount = finalItems.filter((i) => i.sentiment === 'BEARISH').length;
  const aggregateScore =
    finalItems.length > 0
      ? Number((finalItems.reduce((acc, i) => acc + i.sentimentScore, 0) / finalItems.length).toFixed(2))
      : 0;

  const aggregateBias: NewsFeedSummary['aggregateBias'] =
    aggregateScore >= 0.12 ? 'BULLISH' : aggregateScore <= -0.12 ? 'BEARISH' : 'NEUTRAL';

  const highImpactMacroFlags = finalItems
    .filter((i) => i.impact === 'HIGH' && (i.eventTag === 'RBI_MACRO' || i.eventTag === 'GLOBAL_FED' || i.eventTag === 'REGULATORY'))
    .slice(0, 3)
    .map((i) => `[${i.eventTag}] ${i.title}`);

  return {
    items: finalItems,
    aggregateScore,
    aggregateBias,
    bullishCount,
    bearishCount,
    highImpactMacroFlags,
    sourcesUsed: Array.from(new Set(sourcesUsed)),
    fetchedAt: new Date().toISOString(),
  };
}
