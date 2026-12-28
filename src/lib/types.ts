export type CountryTag =
  | 'Australia'
  | 'UK'
  | 'Canada'
  | 'USA'
  | 'Germany'
  | 'Finland'
  | 'Hungary'
  | 'Malta'
  | 'Cyprus'
  | 'Japan'
  | 'South Korea'
  | 'New Zealand'
  | 'Global';

export type CategoryTag =
  | 'Visa & Immigration'
  | 'Admissions & Intakes'
  | 'Tests & Scores'
  | 'Scholarships'
  | 'Policy & Market';

export type UrgencyLevel = 'Breaking' | 'High' | 'Normal';

export interface FeedSource {
  id: string;
  name: string;
  url: string;
  defaultCountry: CountryTag;
  defaultCategory: CategoryTag;
  badge: string;
  official: boolean;
}

export interface RawRssItem {
  id: string;
  title: string;
  link: string;
  publisherUrl?: string;
  imageUrl?: string;
  sourceId: string;
  sourceName: string;
  officialSource: boolean;
  publishedAt: string;
  rawSummary: string;
  defaultCountry: CountryTag;
  defaultCategory: CategoryTag;
}

export interface NewsItem {
  id: string;
  title: string;
  link: string;
  imageUrl: string;
  sourceId: string;
  sourceName: string;
  officialSource: boolean;
  publishedAt: string;
  rawSummary: string;
  counselorBrief: string;
  actionNote?: string;
  country: CountryTag;
  category: CategoryTag;
  urgency: UrgencyLevel;
  aiEnriched: boolean;
}

export interface SourceStatus {
  id: string;
  name: string;
  ok: boolean;
  count: number;
  official: boolean;
}

export interface FeedResponse {
  items: NewsItem[];
  sourcesStatus: SourceStatus[];
  lastSyncedAt: string;
  aiEnabled: boolean;
  aiEnrichedCount: number;
}
