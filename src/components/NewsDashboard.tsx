'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  Copy,
  Globe,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import { CategoryTag, CountryTag, FeedResponse, NewsItem } from '@/lib/types';

const COUNTRIES: ('All' | CountryTag)[] = [
  'All',
  'Australia',
  'USA',
  'UK',
  'Canada',
  'Europe',
  'Asia',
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

const QUICK_WATCHLIST = ['IELTS', 'PTE', 'Duolingo', 'Visa', 'Intake', 'Scholarship'];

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
  if (mins < 60) return `${Math.max(1, mins)}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

function getUrgencyStyles(urgency: NewsItem['urgency']) {
  if (urgency === 'Breaking') {
    return 'bg-rose-50 text-rose-700 border-rose-200';
  }
  if (urgency === 'High') {
    return 'bg-amber-50 text-amber-800 border-amber-200';
  }
  return 'bg-slate-100 text-slate-600 border-slate-200';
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
  const [syncing, setSyncing] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    setNowMs(Date.now());
  }, [data.lastSyncedAt]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.items.filter((item) => {
      if (country !== 'All' && item.country !== country) return false;
      if (category !== 'All' && item.category !== category) return false;
      if (officialOnly && !item.officialSource) return false;
      if (q) {
        const hay = `${item.title} ${item.counselorBrief} ${item.sourceName} ${item.country} ${item.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data.items, country, category, officialOnly, search]);

  const stats = useMemo(() => {
    const urgentCount = data.items.filter(
      (i) => i.urgency === 'Breaking' || i.urgency === 'High'
    ).length;
    const officialCount = data.items.filter((i) => i.officialSource).length;
    const activeSources = data.sourcesStatus.filter((s) => s.ok).length;
    return { urgentCount, officialCount, activeSources };
  }, [data]);

  async function handleSync() {
    if (syncing) return;
    setSyncing(true);
    setSyncError(null);
    try {
      const res = await fetch('/api/sync', { method: 'POST' });
      if (!res.ok) throw new Error('Sync failed');
      const fresh = (await res.json()) as FeedResponse;
      setData(fresh);
    } catch {
      setSyncError('Could not refresh feeds right now. Please try again.');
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
      // Clipboard API unavailable
    }
  }

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Intelligence Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center justify-between gap-4 py-3.5">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white shadow-sm">
                <Globe className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-lg font-semibold tracking-tight text-slate-900">
                    EduPulse Radar
                  </h1>
                  <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 border border-indigo-200/70">
                    B2B Consultancy Desk
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  Verified RSS aggregator for visas, intakes, tests &amp; higher-ed policy
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="hidden sm:flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-600">
                <Sparkles
                  className={`h-3.5 w-3.5 ${
                    data.aiEnrichedCount > 0 ? 'text-indigo-600' : 'text-slate-400'
                  }`}
                />
                <span>
                  {data.aiEnrichedCount > 0
                    ? `Gemini AI: ${data.aiEnrichedCount} briefs`
                    : data.aiEnabled
                    ? 'Gemini AI Ready'
                    : 'RSS Mode'}
                </span>
                <span className="text-slate-300">|</span>
                <span className="font-mono text-[11px] text-slate-500">
                  Synced {formatRelativeTime(data.lastSyncedAt, nowMs)}
                </span>
              </div>

              <button
                type="button"
                onClick={handleSync}
                disabled={syncing}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white shadow-sm transition hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                <span>{syncing ? 'Syncing Feeds...' : 'Sync Live Feeds'}</span>
              </button>
            </div>
          </div>

          {/* Source Health Strip */}
          <div className="flex items-center gap-2 overflow-x-auto border-t border-slate-100 py-2 text-xs">
            <span className="shrink-0 font-mono text-[11px] uppercase tracking-wider text-slate-400">
              Live Sources ({stats.activeSources}/{data.sourcesStatus.length}):
            </span>
            {data.sourcesStatus.map((src) => (
              <span
                key={src.id}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-0.5 border text-[11px] ${
                  src.ok
                    ? 'bg-emerald-50/70 border-emerald-200/70 text-emerald-800'
                    : 'bg-slate-100 border-slate-200 text-slate-400'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    src.ok ? 'bg-emerald-500' : 'bg-slate-300'
                  }`}
                />
                <span>{src.name}</span>
                {src.ok && (
                  <span className="font-mono text-[10px] opacity-75">{src.count}</span>
                )}
              </span>
            ))}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
        {syncError && (
          <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
            {syncError}
          </div>
        )}

        {/* KPI Summary Row */}
        <section
          aria-label="Feed Overview"
          className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4"
        >
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs">
            <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Total Updates
            </div>
            <div className="mt-1 font-mono text-2xl font-semibold text-slate-900">
              {data.items.length}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs">
            <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              High / Breaking
            </div>
            <div className="mt-1 font-mono text-2xl font-semibold text-amber-700">
              {stats.urgentCount}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs">
            <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Official Notices
            </div>
            <div className="mt-1 font-mono text-2xl font-semibold text-emerald-700">
              {stats.officialCount}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs">
            <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Showing Now
            </div>
            <div className="mt-1 font-mono text-2xl font-semibold text-indigo-700">
              {filteredItems.length}
            </div>
          </div>
        </section>

        {/* Filter & Search Controls */}
        <section
          aria-label="Filter News"
          className="mb-6 space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs"
        >
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search visas, IELTS, PTE, Duolingo, intakes, scholarships..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5">
                {QUICK_WATCHLIST.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() =>
                      setSearch((prev) =>
                        prev.toLowerCase() === term.toLowerCase() ? '' : term
                      )
                    }
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                      search.toLowerCase() === term.toLowerCase()
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {term}
                  </button>
                ))}
              </div>

              <label className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={officialOnly}
                  onChange={(e) => setOfficialOnly(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                <span>Official Only</span>
              </label>
            </div>
          </div>

          {/* Country Pills */}
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Market:
            </span>
            {COUNTRIES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCountry(c)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition cursor-pointer ${
                  country === c
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {c}
              </button>
            ))}
          </div>

          {/* Category Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Topic:
            </span>
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition cursor-pointer ${
                  category === cat
                    ? 'bg-indigo-600 text-white shadow-2xs'
                    : 'bg-indigo-50/70 text-indigo-800 hover:bg-indigo-100'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </section>

        {/* News Grid */}
        {filteredItems.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
            <p className="text-sm font-medium text-slate-700">
              No updates match your current filters.
            </p>
            <button
              type="button"
              onClick={() => {
                setCountry('All');
                setCategory('All');
                setSearch('');
                setOfficialOnly(false);
              }}
              className="mt-3 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer"
            >
              Reset all filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filteredItems.map((item) => (
              <article
                key={item.id}
                className="news-card flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs hover:border-slate-300 hover:shadow-md"
              >
                <div>
                  <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-medium text-white">
                        {item.country}
                      </span>
                      <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 border border-indigo-100">
                        {item.category}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {item.urgency !== 'Normal' && (
                        <span
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${getUrgencyStyles(
                            item.urgency
                          )}`}
                        >
                          {item.urgency === 'Breaking' ? (
                            <AlertTriangle className="h-3 w-3" />
                          ) : (
                            <Zap className="h-3 w-3" />
                          )}
                          {item.urgency}
                        </span>
                      )}
                    </div>
                  </header>

                  <h2 className="text-base font-semibold leading-snug text-slate-900">
                    <a
                      href={item.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:text-indigo-700 transition-colors"
                    >
                      {item.title}
                    </a>
                  </h2>

                  <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
                    {item.counselorBrief}
                  </p>

                  {item.actionNote && (
                    <div className="mt-3 rounded-lg border border-indigo-100 bg-indigo-50/60 px-3 py-1.5 text-xs font-medium text-indigo-900">
                      <span className="text-indigo-600">Counselor Action: </span>
                      {item.actionNote}
                    </div>
                  )}
                </div>

                <footer className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {item.officialSource && (
                      <ShieldCheck
                        className="h-3.5 w-3.5 shrink-0 text-emerald-600"
                        aria-label="Official Source"
                      />
                    )}
                    <span className="truncate font-medium text-slate-700">
                      {item.sourceName}
                    </span>
                    <span className="text-slate-300">•</span>
                    <time
                      dateTime={item.publishedAt}
                      className="shrink-0 font-mono text-[11px] text-slate-400"
                    >
                      {formatRelativeTime(item.publishedAt, nowMs)}
                    </time>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleCopyBrief(item)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                      title="Copy brief and source link"
                    >
                      {copiedId === item.id ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-600" />
                          <span className="text-emerald-700">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>

                    <a
                      href={item.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-slate-800"
                    >
                      <span>Source</span>
                      <ArrowUpRight className="h-3 w-3" />
                    </a>
                  </div>
                </footer>
              </article>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
