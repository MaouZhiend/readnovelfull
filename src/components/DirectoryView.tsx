import { ArrowUpDown, Bookmark, ChevronLeft, ChevronRight, Search, Star } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { getStrings } from '../i18n';
import type { AdItem, NovelWithMeta, ReadingHistoryItem, SiteLanguage } from '../types';
import { formatNumber } from '../utils/api';
import { AdSlotBanner } from './AdSlotBanner';
import { CoverArt } from './CoverArt';
import type { AppRoute } from './Navbar';

interface DirectoryViewProps {
  novels: NovelWithMeta[];
  history: ReadingHistoryItem[];
  currentPage: number;
  onPageChange: (page: number) => void;
  onNavigate: (route: AppRoute) => void;
  onToggleBookmark: (novelId: string) => void;
  language: SiteLanguage;
  ads: AdItem[];
  adsEnabled: boolean;
}

const DIRECTORY_PER_PAGE = 12;

function buildDirectoryPages(current: number, total: number): (number | 'ellipsis')[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, idx) => idx + 1);
  }
  const pages: (number | 'ellipsis')[] = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  if (start > 2) pages.push('ellipsis');
  for (let p = start; p <= end; p++) pages.push(p);
  if (end < total - 1) pages.push('ellipsis');
  pages.push(total);
  return pages;
}

export function DirectoryView({
  novels,
  history,
  currentPage,
  onPageChange,
  onNavigate,
  onToggleBookmark,
  language,
  ads,
  adsEnabled,
}: DirectoryViewProps) {
  const t = getStrings(language);
  const [query, setQuery] = useState('');
  const [genre, setGenre] = useState('all');
  const [status, setStatus] = useState('All');
  const [sort, setSort] = useState<'updated' | 'views' | 'rating'>('views');

  const genres = useMemo(() => {
    const s = new Set<string>();
    novels.forEach((n) => n.genres.forEach((g) => s.add(g)));
    return ['all', ...Array.from(s)];
  }, [novels]);

  const historyMap = useMemo(() => {
    const map = new Map<string, ReadingHistoryItem>();
    history.forEach((h) => map.set(h.novelId, h));
    return map;
  }, [history]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = novels.filter((n) => {
      if (q) {
        const hay = `${n.title} ${n.author.name} ${n.synopsis} ${n.genres.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (genre !== 'all' && !n.genres.some((g) => g.toLowerCase() === genre.toLowerCase())) {
        return false;
      }
      if (status !== 'All' && n.status !== status) return false;
      return true;
    });

    if (sort === 'views') return [...list].sort((a, b) => b.views - a.views);
    if (sort === 'rating') return [...list].sort((a, b) => b.rating - a.rating);
    return [...list].sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  }, [novels, query, genre, status, sort]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / DIRECTORY_PER_PAGE));
  const safePage = Math.min(Math.max(1, currentPage || 1), totalPages);
  const pageStartIdx = (safePage - 1) * DIRECTORY_PER_PAGE;
  const paginatedNovels = useMemo(
    () => filtered.slice(pageStartIdx, pageStartIdx + DIRECTORY_PER_PAGE),
    [filtered, pageStartIdx]
  );

  const filterKey = `${query}|${genre}|${status}|${sort}`;
  const prevFilterKeyRef = useRef(filterKey);
  useEffect(() => {
    if (prevFilterKeyRef.current !== filterKey) {
      prevFilterKeyRef.current = filterKey;
      if (currentPage !== 1) {
        onPageChange(1);
      }
    }
  }, [filterKey, currentPage, onPageChange]);

  const goToDirectoryPage = (nextPage: number) => {
    const clamped = Math.min(totalPages, Math.max(1, nextPage));
    onPageChange(clamped);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <main className="mx-auto max-w-[1280px] px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-col gap-3 border-b border-slate-200 pb-6 sm:flex-row sm:items-end sm:justify-between dark:border-slate-800">
        <div>
          <h1 className="font-serif text-2xl font-bold text-slate-900 sm:text-3xl dark:text-white">
            {t.directory.title}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {t.directory.subtitle}
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-500 tabular-nums dark:text-slate-400">
          <span>
            {filtered.length} {t.directory.available}
          </span>
        </div>
      </div>

      {/* Filters */}
      <div className="mb-8 grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-12 dark:border-slate-800 dark:bg-slate-900">
        <div className="relative md:col-span-5">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.directory.searchPlaceholder}
            className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 pr-3 pl-10 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
        </div>

        <div className="md:col-span-3">
          <select
            value={genre}
            onChange={(e) => setGenre(e.target.value)}
            aria-label="Filter by genre"
            className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            {genres.map((g) => (
              <option key={g} value={g}>
                {g === 'all' ? t.home.allGenres : g}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2">
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            aria-label="Filter by status"
            className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <option value="All">{t.home.statusAll}</option>
            <option value="Ongoing">{t.home.statusOngoing}</option>
            <option value="Completed">{t.home.statusCompleted}</option>
            <option value="Hiatus">Hiatus</option>
          </select>
        </div>

        <div className="md:col-span-2">
          <div className="relative flex items-center">
            <ArrowUpDown className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-slate-400" />
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as 'updated' | 'views' | 'rating')}
              aria-label="Sort series"
              className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 pr-3 pl-9 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="views">{t.directory.mostRead}</option>
              <option value="updated">{t.directory.recentlyUpdated}</option>
              <option value="rating">{t.directory.topRated}</option>
            </select>
          </div>
        </div>
      </div>

      {/* Ad Slot Below Filter */}
      <AdSlotBanner
        slot="directory_below_filter"
        ads={ads}
        adsEnabled={adsEnabled}
        className="mb-8"
      />

      {/* Cards Grid */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
        {paginatedNovels.map((novel) => {
          const hist = historyMap.get(novel.id);
          return (
            <article
              key={novel.id}
              className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
            >
              <div className="flex gap-4">
                <button
                  type="button"
                  onClick={() => onNavigate({ view: 'novel', slug: novel.slug })}
                  className="h-36 w-26 shrink-0 cursor-pointer overflow-hidden rounded-lg border border-slate-200 text-left dark:border-slate-800"
                >
                  <CoverArt
                    src={novel.coverUrl}
                    title={novel.title}
                    accent={novel.coverAccent}
                    compact
                    className="h-full w-full"
                  />
                </button>

                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => onNavigate({ view: 'novel', slug: novel.slug })}
                    className="cursor-pointer text-left font-serif text-base font-bold leading-snug text-slate-900 hover:text-indigo-600 line-clamp-2 dark:text-white dark:hover:text-indigo-400"
                  >
                    {novel.title}
                  </button>

                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    <button
                      type="button"
                      onClick={() =>
                        onNavigate({ view: 'authors', selectedAuthorId: novel.author.id })
                      }
                      className="cursor-pointer hover:text-indigo-600 dark:hover:text-indigo-400"
                    >
                      {novel.author.name}
                    </button>
                  </p>

                  <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                    <span className="inline-flex items-center gap-1 font-medium text-amber-600 dark:text-amber-400">
                      <Star className="h-3.5 w-3.5 fill-current" />
                      {novel.rating.toFixed(1)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{novel.chapterCount} Ch.</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatNumber(novel.views)} views</span>
                  </div>

                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    {novel.genres.slice(0, 3).join(' · ')}
                  </p>
                </div>
              </div>

              <p className="mt-4 text-xs leading-relaxed text-slate-600 line-clamp-3 dark:text-slate-300">
                {novel.synopsis}
              </p>

              <div className="mt-5 flex items-center gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() =>
                    onNavigate({
                      view: 'read',
                      slug: novel.slug,
                      chapterNumber: hist ? hist.chapterNumber : 1,
                    })
                  }
                  className="flex-1 cursor-pointer rounded-lg bg-slate-900 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500"
                >
                  {hist ? `${t.home.resumeCh} ${hist.chapterNumber}` : t.directory.readCh1}
                </button>
                <button
                  type="button"
                  onClick={() => onToggleBookmark(novel.id)}
                  aria-label="Toggle bookmark"
                  className={`flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border transition-colors ${
                    novel.isBookmarked
                      ? 'border-indigo-200 bg-indigo-50 text-indigo-600 dark:border-indigo-900 dark:bg-indigo-950 dark:text-indigo-400'
                      : 'border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800'
                  }`}
                >
                  <Bookmark className="h-4 w-4" />
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {/* Ad Slot Above Directory Pagination */}
      <AdSlotBanner
        slot="directory_above_pagination"
        ads={ads}
        adsEnabled={adsEnabled}
        className="mt-8"
      />

      {/* Directory Pagination */}
      {filtered.length > 0 && (
        <nav
          aria-label="Directory pagination"
          className="mt-8 flex flex-col items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 sm:flex-row dark:border-slate-800 dark:bg-slate-900"
        >
          <span className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {t.home.showingLabel} {pageStartIdx + 1}–
            {Math.min(pageStartIdx + paginatedNovels.length, filtered.length)}{' '}
            {t.home.ofLabel} {filtered.length} · {t.home.pageLabel} {safePage}/{totalPages}
          </span>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => goToDirectoryPage(safePage - 1)}
              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              {t.home.newerReleases}
            </button>

            {buildDirectoryPages(safePage, totalPages).map((item, idx) =>
              item === 'ellipsis' ? (
                <span
                  key={`dir-ellipsis-${idx}`}
                  className="px-1.5 font-mono text-xs text-slate-400"
                >
                  ...
                </span>
              ) : (
                <button
                  key={item}
                  type="button"
                  onClick={() => goToDirectoryPage(item)}
                  aria-current={item === safePage ? 'page' : undefined}
                  className={`h-8 min-w-8 cursor-pointer rounded-md px-2 font-mono text-xs font-semibold tabular-nums transition-colors ${
                    item === safePage
                      ? 'bg-indigo-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {item}
                </button>
              )
            )}

            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => goToDirectoryPage(safePage + 1)}
              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {t.home.olderReleases}
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </nav>
      )}
    </main>
  );
}
