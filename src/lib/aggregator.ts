import { unstable_cache } from 'next/cache';
import { enrichWithGemini } from './gemini';
import { fetchAllRssFeeds } from './rss';
import { FeedResponse } from './types';

async function buildFeedResponse(): Promise<FeedResponse> {
  const { rawItems, sourcesStatus } = await fetchAllRssFeeds();
  const { items, aiEnabled, aiEnrichedCount } = await enrichWithGemini(rawItems);

  items.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));

  return {
    items,
    sourcesStatus,
    lastSyncedAt: new Date().toISOString(),
    aiEnabled,
    aiEnrichedCount,
  };
}

export const getCachedFeed = unstable_cache(
  async () => buildFeedResponse(),
  ['consultancy-news-feed-v3'],
  {
    revalidate: 10,
    tags: ['news-feed'],
  }
);

export async function getFreshFeed(): Promise<FeedResponse> {
  return buildFeedResponse();
}
