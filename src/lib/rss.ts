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

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
});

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

function normalizeDate(dateStr: string): string {
  const parsed = Date.parse(dateStr);
  if (Number.isNaN(parsed)) return new Date().toISOString();
  return new Date(parsed).toISOString();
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
      signal: AbortSignal.timeout(6500),
      cache: 'no-store',
    });

    if (!res.ok) {
      return { source, items: [], ok: false };
    }

    const xml = await res.text();
    const doc = parser.parse(xml) as Record<string, unknown>;
    const items: RawRssItem[] = [];

    // RSS 2.0 format
    const rss = doc.rss as Record<string, unknown> | undefined;
    const channel = rss?.channel as Record<string, unknown> | undefined;
    if (channel?.item) {
      const rawList = Array.isArray(channel.item) ? channel.item : [channel.item];
      for (const entry of rawList.slice(0, 12)) {
        const rec = entry as Record<string, unknown>;
        const title = stripHtml(extractText(rec.title));
        const link = extractText(rec.link).trim();
        const rawSummary = stripHtml(
          extractText(rec.description) || extractText(rec['content:encoded'])
        ).slice(0, 420);
        const pubDate = extractText(rec.pubDate) || extractText(rec['dc:date']);

        if (title && link) {
          items.push({
            id: makeId(link, title),
            title,
            link,
            sourceId: source.id,
            sourceName: source.name,
            officialSource: source.official,
            publishedAt: normalizeDate(pubDate),
            rawSummary: rawSummary || title,
            defaultCountry: source.defaultCountry,
            defaultCategory: source.defaultCategory,
          });
        }
      }
      return { source, items, ok: true };
    }

    // Atom format
    const feed = doc.feed as Record<string, unknown> | undefined;
    if (feed?.entry) {
      const rawList = Array.isArray(feed.entry) ? feed.entry : [feed.entry];
      for (const entry of rawList.slice(0, 12)) {
        const rec = entry as Record<string, unknown>;
        const title = stripHtml(extractText(rec.title));
        const link = extractAtomLink(rec.link).trim();
        const rawSummary = stripHtml(
          extractText(rec.summary) || extractText(rec.content)
        ).slice(0, 420);
        const pubDate = extractText(rec.updated) || extractText(rec.published);

        if (title && link) {
          items.push({
            id: makeId(link, title),
            title,
            link,
            sourceId: source.id,
            sourceName: source.name,
            officialSource: source.official,
            publishedAt: normalizeDate(pubDate),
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

export async function fetchAllRssFeeds(): Promise<{
  rawItems: RawRssItem[];
  sourcesStatus: SourceStatus[];
}> {
  const results = await Promise.all(FEED_SOURCES.map((s) => fetchSingleFeed(s)));

  const seenLinks = new Set<string>();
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
      if (!seenLinks.has(normLink)) {
        seenLinks.add(normLink);
        rawItems.push(item);
      }
    }
  }

  rawItems.sort(
    (a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)
  );

  return { rawItems, sourcesStatus };
}

export function classifyFallback(item: RawRssItem): NewsItem {
  const text = `${item.title} ${item.rawSummary}`.toLowerCase();

  let country: CountryTag = item.defaultCountry;
  if (/\b(australia|australian|home affairs|cricos|subclasses|sydney|melbourne)\b/.test(text)) {
    country = 'Australia';
  } else if (/\b(canada|canadian|ircc|study permit|pgwp|ontario|british columbia)\b/.test(text)) {
    country = 'Canada';
  } else if (/\b(uk|britain|british|ukvi|ucas|home office|london|england|scotland)\b/.test(text)) {
    country = 'UK';
  } else if (/\b(us|usa|united states|f-1|j-1|opt|sevis|uscis|american|college board)\b/.test(text)) {
    country = 'USA';
  } else if (/\b(europe|eu|germany|france|ireland|netherlands|schengen|italy)\b/.test(text)) {
    country = 'Europe';
  } else if (/\b(japan|korea|singapore|india|nepal|china|asia)\b/.test(text)) {
    country = 'Asia';
  }

  let category: CategoryTag = item.defaultCategory;
  if (/\b(visa|immigration|permit|pal|ukvi|ircc|f-1|deport|border|work rights|psw|pgwp)\b/.test(text)) {
    category = 'Visa & Immigration';
  } else if (/\b(ielts|pte|duolingo|det|toefl|sat|gre|gmat|english test|proficiency)\b/.test(text)) {
    category = 'Tests & Scores';
  } else if (/\b(scholarship|grant|bursary|fellowship|tuition waiver|funding)\b/.test(text)) {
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
