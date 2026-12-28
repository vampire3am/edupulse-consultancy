import { XMLParser } from 'fast-xml-parser';
import { FEED_SOURCES } from './feeds';
import {
  CategoryTag,
  CountryTag,
  FeedSource,
  NewsItem,
  RawRssItem,
  SourceStatus,
  UrgencyLevel,
} from './types';

const MAX_GENERAL_AGE_MS = 72 * 60 * 60 * 1000; // 3 days for general news
const MAX_OFFICIAL_AGE_MS = 14 * 24 * 60 * 60 * 1000; // Up to 14 days for official gov/test notices

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
});

const EDITORIAL_FALLBACK_IMAGES: Record<CountryTag, string[]> = {
  Australia: [
    'https://images.unsplash.com/photo-1523482580672-f109ba8cb9be?auto=format&fit=crop&w=1200&q=80',
    'https://images.unsplash.com/photo-1506973035872-a4ec16b8e8d9?auto=format&fit=crop&w=1200&q=80',
  ],
  UK: [
    'https://images.unsplash.com/photo-1513635269975-59663e0ac1ad?auto=format&fit=crop&w=1200&q=80',
    'https://images.unsplash.com/photo-1526129318478-62ed807ebdf9?auto=format&fit=crop&w=1200&q=80',
  ],
  Canada: [
    'https://images.unsplash.com/photo-1517935706615-2717063c2225?auto=format&fit=crop&w=1200&q=80',
    'https://images.unsplash.com/photo-1503614472-8c93d56e92ce?auto=format&fit=crop&w=1200&q=80',
  ],
  USA: [
    'https://images.unsplash.com/photo-1541339907198-e08756dedf3f?auto=format&fit=crop&w=1200&q=80',
    'https://images.unsplash.com/photo-1562774053-701939374585?auto=format&fit=crop&w=1200&q=80',
  ],
  Germany: [
    'https://images.unsplash.com/photo-1467269204594-9661b134dd2b?auto=format&fit=crop&w=1200&q=80',
    'https://images.unsplash.com/photo-1560969184-10fe8719e047?auto=format&fit=crop&w=1200&q=80',
  ],
  Finland: [
    'https://images.unsplash.com/photo-1538332576228-eb5b4c4de6f5?auto=format&fit=crop&w=1200&q=80',
  ],
  Hungary: [
    'https://images.unsplash.com/photo-1549877452-9c387954fbc2?auto=format&fit=crop&w=1200&q=80',
  ],
  Malta: [
    'https://images.unsplash.com/photo-1514222134-b57cbb8ce073?auto=format&fit=crop&w=1200&q=80',
  ],
  Cyprus: [
    'https://images.unsplash.com/photo-1580674285054-bed31e145f59?auto=format&fit=crop&w=1200&q=80',
  ],
  Japan: [
    'https://images.unsplash.com/photo-1540959733332-eab4deabeeaf?auto=format&fit=crop&w=1200&q=80',
    'https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?auto=format&fit=crop&w=1200&q=80',
  ],
  'South Korea': [
    'https://images.unsplash.com/photo-1538485399081-7191377e8241?auto=format&fit=crop&w=1200&q=80',
  ],
  'New Zealand': [
    'https://images.unsplash.com/photo-1507699622108-4be3abd695ad?auto=format&fit=crop&w=1200&q=80',
  ],
  Global: [
    'https://images.unsplash.com/photo-1523050854058-8df90110c9f1?auto=format&fit=crop&w=1200&q=80',
    'https://images.unsplash.com/photo-1434030216411-0b793f4b4173?auto=format&fit=crop&w=1200&q=80',
    'https://images.unsplash.com/photo-1523240795612-9a054b0db644?auto=format&fit=crop&w=1200&q=80',
  ],
};

export function getFallbackImage(country: CountryTag, seed: string): string {
  const pool = EDITORIAL_FALLBACK_IMAGES[country] || EDITORIAL_FALLBACK_IMAGES.Global;
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return pool[hash % pool.length];
}

function stripHtml(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function extractText(val: unknown): string {
  if (!val) return '';
  if (typeof val === 'string') return val;
  if (typeof val === 'number') return String(val);
  if (typeof val === 'object' && val !== null) {
    const record = val as Record<string, unknown>;
    if (typeof record['#text'] === 'string') return record['#text'];
    if (typeof record['@_href'] === 'string') return record['@_href'];
  }
  return '';
}

function isOfficialPublisher(publisherName: string, publisherUrl: string, defaultOfficial: boolean): boolean {
  if (defaultOfficial) return true;
  const hay = `${publisherName} ${publisherUrl}`.toLowerCase();
  return /\b(gov\.|govt|immigration|uscis|ircc|ukvi|home affairs|migri|daad|ielts|pearson|pte|duolingo|ets|mext|stipendium|times higher|icef|the pie)\b|\.gov|\.edu/.test(
    hay
  );
}

function extractImageUrl(rec: Record<string, unknown>): string | undefined {
  const mediaContent = rec['media:content'] as Record<string, unknown> | Record<string, unknown>[] | undefined;
  if (mediaContent) {
    const first = Array.isArray(mediaContent) ? mediaContent[0] : mediaContent;
    const url = first?.['@_url'];
    if (typeof url === 'string' && url.startsWith('http')) return url;
  }

  const mediaThumb = rec['media:thumbnail'] as Record<string, unknown> | Record<string, unknown>[] | undefined;
  if (mediaThumb) {
    const first = Array.isArray(mediaThumb) ? mediaThumb[0] : mediaThumb;
    const url = first?.['@_url'];
    if (typeof url === 'string' && url.startsWith('http')) return url;
  }

  const enclosure = rec.enclosure as Record<string, unknown> | undefined;
  if (
    enclosure &&
    typeof enclosure['@_url'] === 'string' &&
    enclosure['@_url'].startsWith('http') &&
    String(enclosure['@_type'] || '').startsWith('image')
  ) {
    return enclosure['@_url'];
  }

  const html =
    extractText(rec['content:encoded']) ||
    extractText(rec.content) ||
    extractText(rec.description) ||
    extractText(rec.summary);

  const imgMatch = html.match(/<img[^>]+src=["'](https?:\/\/[^"']+)["']/i);
  if (imgMatch?.[1]) {
    return imgMatch[1];
  }

  return undefined;
}

function extractAtomLink(linkField: unknown): string {
  if (!linkField) return '';
  if (typeof linkField === 'string') return linkField;
  if (Array.isArray(linkField)) {
    const alt = linkField.find(
      (l) => typeof l === 'object' && l !== null && (l as Record<string, unknown>)['@_rel'] === 'alternate'
    ) as Record<string, unknown> | undefined;
    if (alt && typeof alt['@_href'] === 'string') return alt['@_href'];
    const first = linkField[0] as Record<string, unknown> | undefined;
    if (first && typeof first['@_href'] === 'string') return first['@_href'];
  }
  if (typeof linkField === 'object' && linkField !== null) {
    const record = linkField as Record<string, unknown>;
    if (typeof record['@_href'] === 'string') return record['@_href'];
  }
  return '';
}

function normalizeDate(dateStr: string): string | null {
  const parsed = Date.parse(dateStr);
  if (Number.isNaN(parsed)) return null;
  return new Date(parsed).toISOString();
}

function isFreshEnough(isoDate: string, official: boolean): boolean {
  const age = Date.now() - Date.parse(isoDate);
  const limit = official ? MAX_OFFICIAL_AGE_MS : MAX_GENERAL_AGE_MS;
  return age >= -3600000 && age <= limit;
}

function makeId(link: string, title: string): string {
  const base = (link || title).toLowerCase().replace(/[^a-z0-9]/g, '');
  return base.slice(-28) || Math.random().toString(36).slice(2, 12);
}

async function fetchSingleFeed(source: FeedSource): Promise<{
  source: FeedSource;
  items: RawRssItem[];
  ok: boolean;
}> {
  try {
    const res = await fetch(source.url, {
      headers: {
        'User-Agent': 'EduPulseConsultancyRadar/1.0 (+https://vercel.app)',
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
      },
      signal: AbortSignal.timeout(5500),
      cache: 'no-store',
    });

    if (!res.ok) {
      return { source, items: [], ok: false };
    }

    const xml = await res.text();
    const doc = parser.parse(xml) as Record<string, unknown>;
    const items: RawRssItem[] = [];

    const rss = doc.rss as Record<string, unknown> | undefined;
    const channel = rss?.channel as Record<string, unknown> | undefined;
    if (channel?.item) {
      const rawList = Array.isArray(channel.item) ? channel.item : [channel.item];
      for (const entry of rawList.slice(0, 25)) {
        const rec = entry as Record<string, unknown>;
        let title = stripHtml(extractText(rec.title));
        const link = extractText(rec.link).trim();
        const rawSummary = stripHtml(
          extractText(rec.description) || extractText(rec['content:encoded'])
        ).slice(0, 420);
        const pubDate = extractText(rec.pubDate) || extractText(rec['dc:date']);
        const isoDate = normalizeDate(pubDate);

        if (!isoDate || !isFreshEnough(isoDate, source.official)) continue;

        const rssSourceObj = rec.source as Record<string, unknown> | string | undefined;
        const publisherName = extractText(rssSourceObj) || source.name;
        const publisherUrl =
          typeof rssSourceObj === 'object' && rssSourceObj !== null
            ? String(rssSourceObj['@_url'] || '')
            : '';

        if (publisherName && title.endsWith(` - ${publisherName}`)) {
          title = title.slice(0, -(` - ${publisherName}`).length).trim();
        }

        const imageUrl = extractImageUrl(rec);

        if (title && link) {
          items.push({
            id: makeId(link, title),
            title,
            link,
            publisherUrl: publisherUrl || undefined,
            imageUrl,
            sourceId: source.id,
            sourceName: publisherName,
            officialSource: isOfficialPublisher(publisherName, publisherUrl, source.official),
            publishedAt: isoDate,
            rawSummary: rawSummary || title,
            defaultCountry: source.defaultCountry,
            defaultCategory: source.defaultCategory,
          });
        }
      }
      return { source, items, ok: true };
    }

    const feed = doc.feed as Record<string, unknown> | undefined;
    if (feed?.entry) {
      const rawList = Array.isArray(feed.entry) ? feed.entry : [feed.entry];
      for (const entry of rawList.slice(0, 25)) {
        const rec = entry as Record<string, unknown>;
        const title = stripHtml(extractText(rec.title));
        const link = extractAtomLink(rec.link).trim();
        const rawSummary = stripHtml(
          extractText(rec.summary) || extractText(rec.content)
        ).slice(0, 420);
        const pubDate = extractText(rec.updated) || extractText(rec.published);
        const isoDate = normalizeDate(pubDate);

        if (!isoDate || !isFreshEnough(isoDate, source.official)) continue;

        const imageUrl = extractImageUrl(rec);

        if (title && link) {
          items.push({
            id: makeId(link, title),
            title,
            link,
            imageUrl,
            sourceId: source.id,
            sourceName: source.name,
            officialSource: source.official,
            publishedAt: isoDate,
            rawSummary: rawSummary || title,
            defaultCountry: source.defaultCountry,
            defaultCategory: source.defaultCategory,
          });
        }
      }
      return { source, items, ok: true };
    }

    return { source, items: [], ok: false };
  } catch {
    return { source, items: [], ok: false };
  }
}

function extractOgImageFromHtml(html: string): string | undefined {
  const ogMatch =
    html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["'](https?:\/\/[^"']+)["']/i) ||
    html.match(/<meta[^>]+content=["'](https?:\/\/[^"']+)["'][^>]+property=["']og:image["']/i) ||
    html.match(/<meta[^>]+name=["']twitter:image["'][^>]+content=["'](https?:\/\/[^"']+)["']/i) ||
    html.match(/<meta[^>]+content=["'](https?:\/\/[^"']+)["'][^>]+name=["']twitter:image["']/i);
  return ogMatch?.[1];
}

async function fetchOgImage(url: string): Promise<string | undefined> {
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; EduPulseBot/1.0)',
        Accept: 'text/html,application/xhtml+xml',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return undefined;
    const html = await res.text();
    const img = extractOgImageFromHtml(html.slice(0, 45000));
    if (img && !img.includes('googleusercontent.com/img/')) {
      return img;
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export async function fetchAllRssFeeds(): Promise<{
  rawItems: RawRssItem[];
  sourcesStatus: SourceStatus[];
}> {
  const results = await Promise.all(FEED_SOURCES.map((s) => fetchSingleFeed(s)));

  const seenLinks = new Set<string>();
  const seenTitles = new Set<string>();
  const rawItems: RawRssItem[] = [];
  const sourcesStatus: SourceStatus[] = [];

  for (const res of results) {
    sourcesStatus.push({
      id: res.source.id,
      name: res.source.name,
      ok: res.ok,
      count: res.items.length,
      official: res.source.official,
    });

    for (const item of res.items) {
      const normLink = item.link.split('?')[0].toLowerCase();
      const normTitle = item.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 50);
      if (!seenLinks.has(normLink) && !seenTitles.has(normTitle)) {
        seenLinks.add(normLink);
        seenTitles.add(normTitle);
        rawItems.push(item);
      }
    }
  }

  rawItems.sort(
    (a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)
  );

  // Enrich items missing an RSS image with real og:image from the source page or publisher
  const ogCandidates = rawItems.filter((i) => !i.imageUrl).slice(0, 60);
  const publisherOgCache = new Map<string, Promise<string | undefined>>();

  await Promise.all(
    ogCandidates.map(async (item) => {
      if (!item.link.includes('news.google.com')) {
        const og = await fetchOgImage(item.link);
        if (og) item.imageUrl = og;
        return;
      }
      if (item.publisherUrl) {
        let pending = publisherOgCache.get(item.publisherUrl);
        if (!pending) {
          pending = fetchOgImage(item.publisherUrl);
          publisherOgCache.set(item.publisherUrl, pending);
        }
        const og = await pending;
        if (og) item.imageUrl = og;
      }
    })
  );

  return { rawItems, sourcesStatus };
}

export function classifyFallback(item: RawRssItem): NewsItem {
  const text = `${item.title} ${item.rawSummary}`.toLowerCase();

  let country: CountryTag = item.defaultCountry;
  if (/\b(australia|australian|home affairs|cricos|sydney|melbourne)\b/.test(text)) {
    country = 'Australia';
  } else if (/\b(new zealand|immigration new zealand|auckland|wellington|nzqa)\b/.test(text)) {
    country = 'New Zealand';
  } else if (/\b(canada|canadian|ircc|study permit|pgwp|ontario|british columbia)\b/.test(text)) {
    country = 'Canada';
  } else if (/\b(uk|britain|british|ukvi|ucas|home office|london|england|scotland)\b/.test(text)) {
    country = 'UK';
  } else if (/\b(us|usa|united states|f-1|j-1|opt|sevis|uscis|american)\b/.test(text)) {
    country = 'USA';
  } else if (/\b(germany|german|daad|berlin|munich|aps germany)\b/.test(text)) {
    country = 'Germany';
  } else if (/\b(finland|finnish|migri|helsinki)\b/.test(text)) {
    country = 'Finland';
  } else if (/\b(hungary|hungarian|stipendium hungaricum|budapest)\b/.test(text)) {
    country = 'Hungary';
  } else if (/\b(malta|maltese|identita|valletta)\b/.test(text)) {
    country = 'Malta';
  } else if (/\b(cyprus|cypriot|nicosia|limassol)\b/.test(text)) {
    country = 'Cyprus';
  } else if (/\b(japan|japanese|mext|tokyo|jlpt)\b/.test(text)) {
    country = 'Japan';
  } else if (/\b(south korea|korean|gks|seoul|d-2 visa)\b/.test(text)) {
    country = 'South Korea';
  }

  let category: CategoryTag = item.defaultCategory;
  if (/\b(ielts|pte|duolingo|det|english test|proficiency|toefl)\b/.test(text)) {
    category = 'Tests & Scores';
  } else if (/\b(visa|immigration|permit|pal|ukvi|ircc|f-1|migri|residence|work rights|psw|pgwp)\b/.test(text)) {
    category = 'Visa & Immigration';
  } else if (/\b(scholarship|grant|bursary|fellowship|tuition waiver|stipendium|mext|gks|daad)\b/.test(text)) {
    category = 'Scholarships';
  } else if (/\b(intake|admission|deadline|enrol|enrollment|application|offer letter|deposit)\b/.test(text)) {
    category = 'Admissions & Intakes';
  }

  let urgency: UrgencyLevel = 'Normal';
  if (/\b(ban|cap|suspend|immediate|urgent|emergency|halt|fee hike|new rule)\b/.test(text)) {
    urgency = 'Breaking';
  } else if (item.officialSource || /\b(visa|policy|deadline|update|change|launch)\b/.test(text)) {
    urgency = 'High';
  }

  const brief =
    item.rawSummary.length > 220
      ? `${item.rawSummary.slice(0, 217).trim()}...`
      : item.rawSummary;

  return {
    id: item.id,
    title: item.title,
    link: item.link,
    imageUrl: item.imageUrl || getFallbackImage(country, item.id),
    sourceId: item.sourceId,
    sourceName: item.sourceName,
    officialSource: item.officialSource,
    publishedAt: item.publishedAt,
    rawSummary: item.rawSummary,
    counselorBrief: brief,
    country,
    category,
    urgency,
    aiEnriched: false,
  };
}
