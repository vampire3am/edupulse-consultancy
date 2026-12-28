'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Bookmark,
  Check,
  Copy,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { CategoryTag, CountryTag, FeedResponse, NewsItem } from '@/lib/types';

const COUNTRIES: ('All' | CountryTag)[] = [
  'All',
  'Australia',
  'UK',
  'Canada',
  'USA',
  'Germany',
  'Finland',
  'Hungary',
  'Malta',
  'Cyprus',
  'Japan',
  'South Korea',
  'New Zealand',
  'Global',
];

const CATEGORIES: ('All' | CategoryTag)[] = [
  'All',
  'Visa & Immigration',
  'Admissions & Intakes',
  'Tests & Scores',
  'Scholarships',
  'Policy & Market',
];

const QUICK_WATCHLIST = ['IELTS', 'PTE', 'Duolingo', 'Visa', 'Scholarship', 'Intake'];
const FALLBACK_IMAGE = '/editorial-cover.svg';
const SAVED_STORAGE_KEY = 'aecs_saved_news_v1';

function formatRelativeTime(iso: string, nowMs: number | null): string {
  if (nowMs === null) {
    return new Date(iso).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    });
  }
  const diffMs = nowMs - Date.parse(iso);
  if (Number.isNaN(diffMs) || diffMs < 0) return 'Just now';
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

function ArticleImage({
  src,
  alt,
  className = '',
  priority = false,
}: {
  src: string;
  alt: string;
  className?: string;
  priority?: boolean;
}) {
  const [imgSrc, setImgSrc] = useState(src || FALLBACK_IMAGE);

  useEffect(() => {
    setImgSrc(src || FALLBACK_IMAGE);
  }, [src]);

  return (
    <img
      src={imgSrc}
      alt={alt}
      loading={priority ? 'eager' : 'lazy'}
      referrerPolicy="no-referrer"
      onError={() => {
        if (imgSrc !== FALLBACK_IMAGE) {
          setImgSrc(FALLBACK_IMAGE);
        }
      }}
      className={className}
    />
  );
}

export default function NewsDashboard({
  initialData,
}: {
  initialData: FeedResponse;
}) {
  const [data, setData] = useState<FeedResponse>(initialData);
  const [country, setCountry] = useState<'All' | CountryTag>('All');
  const [category, setCategory] = useState<'All' | CategoryTag>('All');
  const [search, setSearch] = useState('');
  const [officialOnly, setOfficialOnly] = useState(false);
  const [showSavedOnly, setShowSavedOnly] = useState(false);
  const [savedItems, setSavedItems] = useState<NewsItem[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [secondsToNextSync, setSecondsToNextSync] = useState(10);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(SAVED_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as NewsItem[];
        if (Array.isArray(parsed)) setSavedItems(parsed);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const savedIds = useMemo(
    () => new Set(savedItems.map((item) => item.id)),
    [savedItems]
  );

  function toggleSave(item: NewsItem) {
    setSavedItems((prev) => {
      const exists = prev.some((s) => s.id === item.id);
      const next = exists
        ? prev.filter((s) => s.id !== item.id)
        : [item, ...prev];
      try {
        localStorage.setItem(SAVED_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }

  const runSilentPoll = useCallback(async () => {
    try {
      const res = await fetch('/api/news', { cache: 'no-store' });
      if (!res.ok) return;
      const fresh = (await res.json()) as FeedResponse;
      setData(fresh);
      setNowMs(Date.now());
    } catch {
      // Keep existing feed visible
    }
  }, []);

  useEffect(() => {
    setNowMs(Date.now());
    const timer = setInterval(() => {
      setSecondsToNextSync((prev) => {
        if (prev <= 1) {
          void runSilentPoll();
          return 10;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [runSilentPoll]);

  async function handleManualSync() {
    if (syncing) return;
    setSyncing(true);
    try {
      const res = await fetch('/api/sync', { method: 'POST', cache: 'no-store' });
      if (!res.ok) throw new Error('Sync failed');
      const fresh = (await res.json()) as FeedResponse;
      setData(fresh);
      setNowMs(Date.now());
      setSecondsToNextSync(10);
    } catch {
      // Keep current feed if transient network error
    } finally {
      setSyncing(false);
    }
  }

  async function handleCopyBrief(item: NewsItem) {
    const text = `[${item.country} • ${item.category}] ${item.title}\n\n${item.counselorBrief}\n\nSource (${item.sourceName}): ${item.link}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(item.id);
      setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 2000);
    } catch {
      // Clipboard unavailable
    }
  }

  const activePool = showSavedOnly ? savedItems : data.items;

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activePool.filter((item) => {
      if (country !== 'All' && item.country !== country) return false;
      if (category !== 'All' && item.category !== category) return false;
      if (officialOnly && !item.officialSource) return false;
      if (q) {
        const hay = `${item.title} ${item.counselorBrief} ${item.sourceName} ${item.country} ${item.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activePool, country, category, officialOnly, search]);

  const activeSources = useMemo(
    () => data.sourcesStatus.filter((s) => s.ok).length,
    [data.sourcesStatus]
  );

  const leadStory = filteredItems[0];
  const gridStories = filteredItems.slice(1);

  return (
    <div className="min-h-screen flex flex-col">
      {/* Minimalist Editorial Masthead */}
      <header className="sticky top-0 z-30 border-b border-stone-200/80 bg-[#FAF9F6]/90 backdrop-blur-md">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between gap-3 py-3.5 sm:py-4">
            <div className="flex items-center gap-3 min-w-0">
              <img
                src="/aecs-logo.jpg"
                alt="AECS Logo"
                className="h-10 w-10 sm:h-11 sm:w-11 shrink-0 rounded-full border border-stone-200 bg-white object-contain p-0.5 shadow-2xs"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-2.5">
                  <h1 className="font-serif text-2xl sm:text-3xl font-semibold tracking-tight text-stone-900">
                    AECS News
                  </h1>
                  <span className="hidden sm:inline-block rounded-full border border-stone-300 bg-white px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wider text-stone-600">
                    Abroad Education Consultancy
                  </span>
                </div>
                <p className="truncate text-xs text-stone-500">
                  12 study markets • IELTS, PTE &amp; Duolingo • 10s live wire
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowSavedOnly((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 sm:px-3 text-xs font-medium transition cursor-pointer ${
                  showSavedOnly
                    ? 'border-stone-900 bg-stone-900 text-white'
                    : 'border-stone-200 bg-white text-stone-700 hover:border-stone-300'
                }`}
                title="View saved news"
              >
                <Bookmark className={`h-3.5 w-3.5 ${showSavedOnly ? 'fill-white' : ''}`} />
                <span className="hidden sm:inline">Saved</span>
                <span className="font-mono text-[11px]">({savedItems.length})</span>
              </button>

              <div
                className="flex items-center gap-2 rounded-full border border-stone-200 bg-white px-2.5 py-1 sm:px-3 sm:py-1.5 text-[11px] text-stone-600"
                title="Auto-updates every 10 seconds"
              >
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                </span>
                <span className="hidden md:inline font-medium text-stone-700">Live</span>
                <span className="font-mono text-stone-500">
                  {secondsToNextSync}s
                </span>
              </div>

              <button
                type="button"
                onClick={handleManualSync}
                disabled={syncing}
                aria-label="Sync live feeds now"
                className="inline-flex items-center gap-1.5 rounded-full bg-stone-900 px-3 py-1.5 sm:px-4 sm:py-2 text-xs font-medium text-white transition hover:bg-stone-800 disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">
                  {syncing ? 'Syncing...' : 'Refresh'}
                </span>
              </button>
            </div>
          </div>

          {/* Horizontal Scrollable Category Bar */}
          <nav
            aria-label="Topics"
            className="no-scrollbar flex items-center gap-1.5 overflow-x-auto border-t border-stone-200/70 py-2.5"
          >
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition cursor-pointer ${
                  category === cat
                    ? 'bg-stone-900 text-white'
                    : 'text-stone-600 hover:bg-stone-200/60 hover:text-stone-900'
                }`}
              >
                {cat}
              </button>
            ))}

            <div className="ml-auto hidden lg:flex items-center gap-2 pl-4 text-[11px] text-stone-500 shrink-0">
              <Sparkles
                className={`h-3.5 w-3.5 ${
                  data.aiEnrichedCount > 0 ? 'text-amber-600' : 'text-stone-400'
                }`}
              />
              <span>
                {activeSources}/{data.sourcesStatus.length} feeds active
              </span>
            </div>
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
        {/* Search & Market Filter Strip */}
        <section aria-label="Filters" className="mb-6 sm:mb-8 space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 max-w-xl">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search visas, IELTS, PTE, Duolingo, intakes..."
                className="w-full rounded-full border border-stone-200 bg-white py-2 pl-10 pr-9 text-sm text-stone-900 placeholder:text-stone-400 focus:border-stone-400 focus:outline-none"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 sm:justify-end">
              <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
                {QUICK_WATCHLIST.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() =>
                      setSearch((prev) =>
                        prev.toLowerCase() === term.toLowerCase() ? '' : term
                      )
                    }
                    className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                      search.toLowerCase() === term.toLowerCase()
                        ? 'border-stone-900 bg-stone-900 text-white'
                        : 'border-stone-200 bg-white text-stone-600 hover:border-stone-300'
                    }`}
                  >
                    {term}
                  </button>
                ))}
              </div>

              <label className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-stone-200 bg-white px-3 py-1 text-[11px] font-medium text-stone-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={officialOnly}
                  onChange={(e) => setOfficialOnly(e.target.checked)}
                  className="h-3 w-3 rounded border-stone-300 text-stone-900 focus:ring-stone-900"
                />
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                <span>Official</span>
              </label>
            </div>
          </div>

          {/* Market Pills - Horizontal Scroll on Mobile */}
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1">
            {COUNTRIES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCountry(c)}
                className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition cursor-pointer ${
                  country === c
                    ? 'bg-stone-900 text-white'
                    : 'bg-stone-200/60 text-stone-700 hover:bg-stone-200'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </section>

        {/* Empty State */}
        {filteredItems.length === 0 ? (
          <div className="rounded-2xl border border-stone-200 bg-white p-12 text-center">
            <p className="font-serif text-xl text-stone-800">
              {showSavedOnly
                ? 'No saved news yet. Bookmark any story to keep it here.'
                : 'No dispatches match your current filters.'}
            </p>
            <button
              type="button"
              onClick={() => {
                setShowSavedOnly(false);
                setCountry('All');
                setCategory('All');
                setSearch('');
                setOfficialOnly(false);
              }}
              className="mt-4 rounded-full bg-stone-900 px-4 py-2 text-xs font-medium text-white hover:bg-stone-800 cursor-pointer"
            >
              {showSavedOnly ? 'Back to Live Feed' : 'Reset filters'}
            </button>
          </div>
        ) : (
          <div className="space-y-8 sm:space-y-10">
            {/* Lead Featured Story */}
            {leadStory && (
              <article className="group overflow-hidden rounded-2xl border border-stone-200/90 bg-white shadow-2xs transition hover:border-stone-300">
                <div className="grid grid-cols-1 lg:grid-cols-12">
                  <a
                    href={leadStory.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="relative block aspect-16/10 lg:aspect-auto lg:col-span-7 overflow-hidden bg-stone-100"
                  >
                    <ArticleImage
                      src={leadStory.imageUrl}
                      alt={leadStory.title}
                      priority
                      className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.02]"
                    />
                  </a>

                  <div className="flex flex-col justify-between p-5 sm:p-7 lg:col-span-5">
                    <div>
                      <div className="mb-3 flex flex-wrap items-center gap-2 text-[11px] font-medium">
                        <span className="uppercase tracking-wider text-stone-900">
                          {leadStory.country}
                        </span>
                        <span className="text-stone-300">/</span>
                        <span className="text-stone-500">{leadStory.category}</span>
                        {leadStory.urgency !== 'Normal' && (
                          <span className="ml-auto rounded-full bg-amber-50 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-800 border border-amber-200">
                            {leadStory.urgency}
                          </span>
                        )}
                      </div>

                      <h2 className="font-serif text-2xl sm:text-3xl font-medium leading-tight text-stone-900">
                        <a
                          href={leadStory.link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hover:text-stone-600 transition-colors"
                        >
                          {leadStory.title}
                        </a>
                      </h2>

                      <p className="mt-3 text-sm sm:text-base leading-relaxed text-stone-600">
                        {leadStory.counselorBrief}
                      </p>

                      {leadStory.actionNote && (
                        <p className="mt-3 border-l-2 border-stone-900 pl-3 text-xs font-medium text-stone-800">
                          {leadStory.actionNote}
                        </p>
                      )}
                    </div>

                    <footer className="mt-6 flex items-center justify-between gap-2 border-t border-stone-100 pt-4 text-xs text-stone-500">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {leadStory.officialSource && (
                          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                        )}
                        <span className="truncate font-medium text-stone-800">
                          {leadStory.sourceName}
                        </span>
                        <span className="text-stone-300">•</span>
                        <time
                          dateTime={leadStory.publishedAt}
                          className="shrink-0 font-mono text-[11px]"
                        >
                          {formatRelativeTime(leadStory.publishedAt, nowMs)}
                        </time>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => toggleSave(leadStory)}
                          aria-label={savedIds.has(leadStory.id) ? 'Unsave news' : 'Save news'}
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                            savedIds.has(leadStory.id)
                              ? 'border-stone-900 bg-stone-900 text-white'
                              : 'border-stone-200 text-stone-700 hover:bg-stone-100'
                          }`}
                        >
                          <Bookmark
                            className={`h-3 w-3 ${
                              savedIds.has(leadStory.id) ? 'fill-white' : ''
                            }`}
                          />
                          <span>{savedIds.has(leadStory.id) ? 'Saved' : 'Save'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyBrief(leadStory)}
                          className="inline-flex items-center gap-1 rounded-full border border-stone-200 px-2.5 py-1 text-[11px] font-medium text-stone-700 hover:bg-stone-100 cursor-pointer"
                        >
                          {copiedId === leadStory.id ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-600" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                        <a
                          href={leadStory.link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-full bg-stone-900 px-3 py-1 text-[11px] font-medium text-white hover:bg-stone-800"
                        >
                          <span>Read</span>
                          <ArrowUpRight className="h-3 w-3" />
                        </a>
                      </div>
                    </footer>
                  </div>
                </div>
              </article>
            )}

            {/* Editorial News Grid */}
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {gridStories.map((item) => {
                const isSaved = savedIds.has(item.id);
                return (
                  <article
                    key={item.id}
                    className="group flex flex-col overflow-hidden rounded-2xl border border-stone-200/90 bg-white transition hover:border-stone-300 hover:shadow-sm"
                  >
                    <a
                      href={item.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="relative block aspect-video overflow-hidden bg-stone-100"
                    >
                      <ArticleImage
                        src={item.imageUrl}
                        alt={item.title}
                        className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
                      />
                      {item.urgency !== 'Normal' && (
                        <span className="absolute left-3 top-3 rounded-full bg-white/95 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-stone-900 shadow-2xs backdrop-blur-xs">
                          {item.urgency}
                        </span>
                      )}
                    </a>

                    <div className="flex flex-1 flex-col justify-between p-5">
                      <div>
                        <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium">
                          <span className="uppercase tracking-wider text-stone-900">
                            {item.country}
                          </span>
                          <span className="text-stone-300">/</span>
                          <span className="truncate text-stone-500">
                            {item.category}
                          </span>
                        </div>

                        <h3 className="font-serif text-xl font-medium leading-snug text-stone-900">
                          <a
                            href={item.link}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="hover:text-stone-600 transition-colors"
                          >
                            {item.title}
                          </a>
                        </h3>

                        <p className="mt-2.5 line-clamp-3 text-sm leading-relaxed text-stone-600">
                          {item.counselorBrief}
                        </p>

                        {item.actionNote && (
                          <p className="mt-3 border-l-2 border-stone-300 pl-2.5 text-xs font-medium text-stone-700">
                            {item.actionNote}
                          </p>
                        )}
                      </div>

                      <footer className="mt-5 flex items-center justify-between gap-2 border-t border-stone-100 pt-3.5 text-xs text-stone-500">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {item.officialSource && (
                            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                          )}
                          <span className="truncate font-medium text-stone-700">
                            {item.sourceName}
                          </span>
                          <span className="text-stone-300">•</span>
                          <time
                            dateTime={item.publishedAt}
                            className="shrink-0 font-mono text-[11px]"
                          >
                            {formatRelativeTime(item.publishedAt, nowMs)}
                          </time>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => toggleSave(item)}
                            aria-label={isSaved ? 'Unsave news' : 'Save news'}
                            className={`rounded-full border p-1.5 transition cursor-pointer ${
                              isSaved
                                ? 'border-stone-900 bg-stone-900 text-white'
                                : 'border-stone-200 text-stone-600 hover:bg-stone-100'
                            }`}
                            title={isSaved ? 'Remove from Saved' : 'Save news for later'}
                          >
                            <Bookmark
                              className={`h-3.5 w-3.5 ${isSaved ? 'fill-white' : ''}`}
                            />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCopyBrief(item)}
                            aria-label="Copy brief"
                            className="rounded-full border border-stone-200 p-1.5 text-stone-600 hover:bg-stone-100 cursor-pointer"
                            title="Copy brief & source"
                          >
                            {copiedId === item.id ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <a
                            href={item.link}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-full bg-stone-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-stone-800"
                          >
                            <span>Source</span>
                            <ArrowUpRight className="h-3 w-3" />
                          </a>
                        </div>
                      </footer>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
