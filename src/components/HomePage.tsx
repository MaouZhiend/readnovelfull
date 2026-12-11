import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Clock,
  RefreshCw,
  Search,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { getStrings } from '../i18n';
import type {
  AdItem,
  Author,
  NovelWithMeta,
  PopularTimeframe,
  ReadingHistoryItem,
  SiteLanguage,
} from '../types';
import { formatNumber, formatRelativeTime } from '../utils/api';
import { AdSlotBanner } from './AdSlotBanner';
import { CoverArt } from './CoverArt';
import type { AppRoute } from './Navbar';

interface HomePageProps {
  novels: NovelWithMeta[];
  authors: Author[];
  history: ReadingHistoryItem[];
  searchQuery: string;
  onSearchChange: (q: string) => void;
  selectedGenre: string;
  onGenreChange: (g: string) => void;
  selectedStatus: string;
  onStatusChange: (s: string) => void;
  currentPage: number;
  onPageChange: (page: number) => void;
  onRefreshSkeleton: () => void;
  onNavigate: (route: AppRoute) => void;
  onToggleBookmark: (novelId: string) => void;
  onToggleFollowAuthor: (authorId: string) => void;
  language: SiteLanguage;
  latestReleasesPerPage: number;
  sliderLimit?: number;
  ads: AdItem[];
  adsEnabled: boolean;
}

function buildCompactPages(current: number, total: number): (number | 'ellipsis')[] {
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

export function HomePage({
  novels,
  authors,
  history,
  searchQuery,
  onSearchChange,
  selectedGenre,
  onGenreChange,
  selectedStatus,
  onStatusChange,
  currentPage,
  onPageChange,
  onRefreshSkeleton,
  onNavigate,
  onToggleBookmark,
  onToggleFollowAuthor,
  language,
  latestReleasesPerPage,
  sliderLimit = 5,
  ads,
  adsEnabled,
}: HomePageProps) {
  const t = getStrings(language);
  const allGenres = useMemo(() => {
    const set = new Set<string>();
    novels.forEach((n) => n.genres.forEach((g) => set.add(g)));
    return ['all', ...Array.from(set).slice(0, 10)];
  }, [novels]);

  const filteredNovels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return novels.filter((item) => {
      if (q) {
        const hay = `${item.title} ${item.altTitle || ''} ${item.author.name} ${item.genres.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (selectedGenre !== 'all') {
        if (!item.genres.some((g) => g.toLowerCase() === selectedGenre.toLowerCase())) {
          return false;
        }
      }
      if (selectedStatus !== 'All' && item.status !== selectedStatus) {
        return false;
      }
      return true;
    });
  }, [novels, searchQuery, selectedGenre, selectedStatus]);

  const releasesSectionRef = useRef<HTMLElement | null>(null);
  const perPage = Math.max(1, latestReleasesPerPage || 4);
  const totalReleasePages = Math.max(1, Math.ceil(filteredNovels.length / perPage));
  const currentReleasePage = Math.min(Math.max(1, currentPage || 1), totalReleasePages);

  const filterKey = `${searchQuery}|${selectedGenre}|${selectedStatus}|${perPage}`;
  const prevFilterKeyRef = useRef(filterKey);
  useEffect(() => {
    if (prevFilterKeyRef.current !== filterKey) {
      prevFilterKeyRef.current = filterKey;
      if (currentPage !== 1) {
        onPageChange(1);
      }
    }
  }, [filterKey, currentPage, onPageChange]);

  const pageStartIdx = (currentReleasePage - 1) * perPage;
  const paginatedNovels = useMemo(
    () => filteredNovels.slice(pageStartIdx, pageStartIdx + perPage),
    [filteredNovels, pageStartIdx, perPage]
  );

  const goToReleasePage = (nextPage: number) => {
    const clamped = Math.min(totalReleasePages, Math.max(1, nextPage));
    onPageChange(clamped);
    if (releasesSectionRef.current) {
      releasesSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const sliderNovels = useMemo(() => {
    const limit = Math.max(1, sliderLimit || 5);
    return novels.filter((n) => Boolean(n.featured)).slice(0, limit);
  }, [novels, sliderLimit]);

  const [slideIndex, setSlideIndex] = useState(0);
  const [sliderPaused, setSliderPaused] = useState(false);

  const safeSlideIndex = sliderNovels.length > 0 ? slideIndex % sliderNovels.length : 0;

  useEffect(() => {
    if (slideIndex >= sliderNovels.length && sliderNovels.length > 0) {
      setSlideIndex(0);
    }
  }, [sliderNovels.length, slideIndex]);

  useEffect(() => {
    if (sliderNovels.length <= 1 || sliderPaused) return;
    const timer = window.setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % sliderNovels.length);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [sliderNovels.length, sliderPaused]);

  const [popularPeriod, setPopularPeriod] = useState<PopularTimeframe>('today');

  const popularSeries = useMemo(() => {
    return [...novels]
      .sort((a, b) => {
        const aScore = a.popularStats ? a.popularStats[popularPeriod] : a.views;
        const bScore = b.popularStats ? b.popularStats[popularPeriod] : b.views;
        return bScore - aScore;
      })
      .slice(0, 5);
  }, [novels, popularPeriod]);

  const spotlightAuthor = useMemo(() => {
    return authors[0] || null;
  }, [authors]);

  const historyByNovel = useMemo(() => {
    const map = new Map<string, ReadingHistoryItem>();
    history.forEach((h) => map.set(h.novelId, h));
    return map;
  }, [history]);

  const novelById = useMemo(() => {
    const map = new Map<string, NovelWithMeta>();
    novels.forEach((n) => map.set(n.id, n));
    return map;
  }, [novels]);

  const renderNovelRow = (novel: NovelWithMeta) => {
    const hist = historyByNovel.get(novel.id);
    const twoLatestChapters = novel.latestChapters.slice(0, 2);
    return (
      <article
        key={novel.id}
        className="group grid grid-cols-[5rem_minmax(0,1fr)] gap-x-3.5 gap-y-3 p-3.5 transition-colors hover:bg-slate-50/70 sm:grid-cols-[6rem_minmax(0,1fr)] sm:gap-x-4 sm:gap-y-2.5 sm:p-5 dark:hover:bg-slate-800/40"
      >
        <button
          type="button"
          onClick={() => onNavigate({ view: 'novel', slug: novel.slug })}
          className="h-28 w-20 shrink-0 cursor-pointer overflow-hidden rounded-lg border border-slate-200 text-left sm:row-span-2 sm:h-32 sm:w-24 dark:border-slate-800"
        >
          <CoverArt
            src={novel.coverUrl}
            title={novel.title}
            accent={novel.coverAccent}
            compact
            className="h-full w-full"
          />
        </button>

        <div className="col-start-2 row-start-1 min-w-0">
          <div className="flex items-start justify-between gap-2 sm:gap-3">
            <div className="min-w-0 flex-1">
              <button
                type="button"
                onClick={() => onNavigate({ view: 'novel', slug: novel.slug })}
                className="cursor-pointer text-left font-serif text-base font-bold leading-snug text-slate-900 line-clamp-2 hover:text-indigo-600 sm:text-lg sm:line-clamp-none dark:text-white dark:hover:text-indigo-400"
              >
                {novel.title}
              </button>

              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                <button
                  type="button"
                  onClick={() =>
                    onNavigate({
                      view: 'authors',
                      selectedAuthorId: novel.author.id,
                    })
                  }
                  className="cursor-pointer font-medium text-slate-700 hover:text-indigo-600 dark:text-slate-300 dark:hover:text-indigo-400"
                >
                  {novel.author.name}
                </button>
                <span aria-hidden="true">·</span>
                <span>{novel.genres.slice(0, 2).join(', ')}</span>
                <span aria-hidden="true">·</span>
                <span>{novel.status}</span>
              </div>
            </div>

            {hist && (
              <button
                type="button"
                onClick={() =>
                  onNavigate({
                    view: 'read',
                    slug: novel.slug,
                    chapterNumber: hist.chapterNumber,
                  })
                }
                className="hidden sm:inline-flex h-8 cursor-pointer items-center gap-1 rounded-md bg-indigo-50 px-2.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 whitespace-nowrap shrink-0 dark:bg-indigo-950/70 dark:text-indigo-300 dark:hover:bg-indigo-900/70"
              >
                {t.home.resumeCh} {hist.chapterNumber} ({hist.scrollPercentage}%)
              </button>
            )}
          </div>

          {hist && (
            <button
              type="button"
              onClick={() =>
                onNavigate({
                  view: 'read',
                  slug: novel.slug,
                  chapterNumber: hist.chapterNumber,
                })
              }
              className="mt-2 inline-flex h-7 cursor-pointer items-center gap-1 rounded-md bg-indigo-50 px-2.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 whitespace-nowrap sm:hidden dark:bg-indigo-950/70 dark:text-indigo-300 dark:hover:bg-indigo-900/70"
            >
              {t.home.resumeCh} {hist.chapterNumber} ({hist.scrollPercentage}%)
            </button>
          )}
        </div>

        {/* Latest Chapter Rows (Strictly max 2 latest chapters per novel) */}
        <div className="col-span-2 row-start-2 space-y-1.5 sm:col-span-1 sm:col-start-2">
          {twoLatestChapters.length === 0 ? (
            <p className="text-xs italic text-slate-400">{t.home.noChaptersYet}</p>
          ) : (
            twoLatestChapters.map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={() =>
                  onNavigate({
                    view: 'read',
                    slug: novel.slug,
                    chapterNumber: ch.number,
                  })
                }
                className="flex min-h-[40px] w-full cursor-pointer items-center justify-between gap-2.5 rounded-md bg-slate-50 px-3 py-2 text-left text-xs transition-colors hover:bg-indigo-50/70 sm:min-h-0 sm:gap-4 dark:bg-slate-800/60 dark:hover:bg-indigo-950/40"
              >
                <span className="min-w-0 flex-1 truncate font-medium text-slate-800 dark:text-slate-200">
                  <span className="font-mono text-indigo-600 tabular-nums dark:text-indigo-400">
                    Ch. {ch.number}
                  </span>
                  <span className="mx-1.5 text-slate-300 dark:text-slate-600">—</span>
                  {ch.title}
                </span>
                <span className="shrink-0 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                  {formatRelativeTime(ch.publishedAt)}
                </span>
              </button>
            ))
          )}
        </div>
      </article>
    );
  };

  return (
    <main className="mx-auto max-w-[1280px] px-4 py-8 sm:px-6 lg:px-8">
      {/* Above-Filter Section Ad Slot */}
      <AdSlotBanner
        slot="home_section_top"
        ads={ads}
        adsEnabled={adsEnabled}
        className="mb-6"
      />

      {/* Reader Search & Filter Toolbar (below header, outside 3-zone Top Bar) */}
      <section
        aria-label="Filter releases"
        className="mb-8 flex flex-col gap-4 border-b border-slate-200 pb-5 md:flex-row md:items-center md:justify-between dark:border-slate-800"
      >
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={t.home.searchPlaceholder}
            className="h-10 w-full rounded-lg border border-slate-200 bg-white pr-4 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
            {[
              { key: 'All', label: t.home.statusAll },
              { key: 'Ongoing', label: t.home.statusOngoing },
              { key: 'Completed', label: t.home.statusCompleted },
            ].map((st) => (
              <button
                key={st.key}
                type="button"
                onClick={() => onStatusChange(st.key)}
                className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  selectedStatus === st.key
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onRefreshSkeleton}
            title={t.home.refreshFeed}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {t.home.refreshFeed}
          </button>
        </div>
      </section>

      {/* Below-Filter Section Ad Slot */}
      <AdSlotBanner
        slot="home_section_bottom"
        ads={ads}
        adsEnabled={adsEnabled}
        className="mb-8"
      />

      {/* Flowbite Default Slider (Novels with Slider = Ya, limited by Site Settings sliderLimit) */}
      {sliderNovels.length > 0 && !searchQuery && selectedGenre === 'all' && (
        <section
          aria-label="Featured translation"
          onMouseEnter={() => setSliderPaused(true)}
          onMouseLeave={() => setSliderPaused(false)}
          className="mb-10"
        >
          <div id="default-carousel" className="relative w-full" data-carousel="slide">
            {/* Carousel wrapper */}
            <div className="relative h-[330px] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm sm:h-[340px] md:h-[360px] dark:border-slate-800 dark:bg-slate-950">
              <div
                className="flex h-full transition-transform duration-700 ease-in-out"
                style={{ transform: `translateX(-${safeSlideIndex * 100}%)` }}
              >
                {sliderNovels.map((slide, idx) => {
                  const saved = historyByNovel.get(slide.id);
                  const highestCh = Math.max(
                    slide.chapterCount || 0,
                    ...slide.latestChapters.map((c) => c.number)
                  );
                  const latestChapterNumber = highestCh > 0 ? highestCh : 1;
                  const firstCh =
                    slide.latestChapters.length > 0
                      ? Math.min(...slide.latestChapters.map((c) => c.number))
                      : 1;
                  const targetCh = saved ? saved.chapterNumber : firstCh;
                  const backdropSrc = slide.bigCoverUrl || slide.coverUrl;

                  return (
                    <div
                      key={slide.id}
                      data-carousel-item={idx === safeSlideIndex ? 'active' : ''}
                      className="relative h-full w-full shrink-0 overflow-hidden"
                    >
                      {/* Blurred Big Cover Background (airy frosted tint in light mode, rich dark in dark mode) */}
                      {backdropSrc ? (
                        <img
                          src={backdropSrc}
                          alt=""
                          aria-hidden="true"
                          referrerPolicy="no-referrer"
                          className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-45 blur-xl brightness-110 saturate-125 dark:opacity-100 dark:blur-md dark:brightness-[0.55] dark:saturate-100"
                        />
                      ) : (
                        <>
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-0 bg-slate-100 dark:hidden"
                            style={{
                              background: `linear-gradient(135deg, ${slide.coverAccent}1F 0%, #F8FAFC 100%)`,
                            }}
                          />
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-0 hidden dark:block"
                            style={{
                              background: `linear-gradient(135deg, ${slide.coverAccent} 0%, #090D16 100%)`,
                            }}
                          />
                        </>
                      )}
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 bg-gradient-to-r from-white/95 via-white/80 to-white/40 dark:from-slate-950/90 dark:via-slate-950/65 dark:to-slate-950/35"
                      />

                      {/* Slanted Cover on the Right */}
                      <button
                        type="button"
                        onClick={() => onNavigate({ view: 'novel', slug: slide.slug })}
                        aria-label={slide.title}
                        className="group absolute inset-y-0 right-4 z-10 hidden w-[40%] cursor-pointer overflow-hidden sm:block md:right-10 md:w-[39%] lg:w-[38%]"
                        style={{ clipPath: 'polygon(18% 0%, 100% 0%, 82% 100%, 0% 100%)' }}
                      >
                        <CoverArt
                          src={slide.coverUrl}
                          title={slide.title}
                          accent={slide.coverAccent}
                          className="h-full w-full"
                        />
                      </button>

                      {/* Left Content Overlay */}
                      <div className="relative z-20 flex h-full max-w-full flex-col justify-center px-12 pt-5 pb-10 sm:max-w-[60%] sm:px-14 sm:py-6 md:max-w-[58%]">
                        <p className="text-sm font-bold tracking-tight text-slate-700 sm:text-base dark:text-white">
                          Chapter: {latestChapterNumber}
                          {slide.status === 'Completed' ? ' End' : ` · ${slide.status}`}
                        </p>

                        <h1 className="mt-1 line-clamp-2 text-2xl font-extrabold leading-tight tracking-tight text-slate-900 sm:text-3xl md:text-[32px] dark:text-white">
                          <button
                            type="button"
                            onClick={() => onNavigate({ view: 'novel', slug: slide.slug })}
                            className="cursor-pointer text-left underline-offset-4 hover:underline"
                          >
                            {slide.title}
                          </button>
                        </h1>

                        <p className="mt-2.5 line-clamp-3 max-w-xl text-xs leading-relaxed text-slate-600 sm:text-sm dark:text-slate-100/90">
                          {slide.synopsis}
                        </p>

                        {slide.genres.length > 0 && (
                          <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
                            {slide.genres.slice(0, 5).map((genre) => (
                              <span
                                key={genre}
                                className="rounded border border-slate-300 bg-white/80 px-2.5 py-0.5 text-[11px] font-medium text-slate-700 backdrop-blur-[2px] dark:border-white/35 dark:bg-black/25 dark:text-white"
                              >
                                {genre}
                              </span>
                            ))}
                          </div>
                        )}

                        <div className="mt-4">
                          <button
                            type="button"
                            onClick={() =>
                              onNavigate({
                                view: 'read',
                                slug: slide.slug,
                                chapterNumber: targetCh,
                              })
                            }
                            className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg bg-indigo-600 px-5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 whitespace-nowrap shrink-0"
                          >
                            {saved
                              ? `${t.home.resumeCh} ${saved.chapterNumber}`
                              : t.home.startReading}
                            <ArrowRight className="h-4 w-4 stroke-[2.25]" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Slider indicators (Flowbite Default Slider, bottom-right) */}
              {sliderNovels.length > 1 && (
                <div
                  className="absolute bottom-4 right-5 z-30 flex items-center space-x-2"
                  aria-label="Slider indicators"
                >
                  {sliderNovels.map((sn, idx) => {
                    const isActive = idx === safeSlideIndex;
                    return (
                      <button
                        key={sn.id}
                        type="button"
                        onClick={() => setSlideIndex(idx)}
                        aria-current={isActive ? 'true' : 'false'}
                        aria-label={`Slide ${idx + 1}: ${sn.title}`}
                        data-carousel-slide-to={idx}
                        className={`h-2.5 w-2.5 cursor-pointer rounded-full transition-colors ${
                          isActive
                            ? 'bg-indigo-600 dark:bg-indigo-500'
                            : 'bg-slate-900/25 hover:bg-slate-900/50 dark:bg-white/40 dark:hover:bg-white/75'
                        }`}
                      />
                    );
                  })}
                </div>
              )}

              {/* Slider controls (Flowbite Default Slider prev/next) */}
              {sliderNovels.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setSlideIndex(
                        (prev) => (prev - 1 + sliderNovels.length) % sliderNovels.length
                      )
                    }
                    data-carousel-prev
                    aria-label={t.home.prevSlide}
                    className="group absolute start-0 top-0 z-30 flex h-full cursor-pointer items-center justify-center px-2.5 focus:outline-none"
                  >
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-slate-200/90 bg-white/85 text-slate-800 shadow-xs backdrop-blur-xs transition-colors group-hover:bg-white group-focus:ring-2 group-focus:ring-slate-400/50 dark:border-transparent dark:bg-white/20 dark:text-white dark:group-hover:bg-white/35 dark:group-focus:ring-white/60">
                      <ChevronLeft className="h-4 w-4" />
                      <span className="sr-only">{t.home.prevSlide}</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSlideIndex((prev) => (prev + 1) % sliderNovels.length)}
                    data-carousel-next
                    aria-label={t.home.nextSlide}
                    className="group absolute end-0 top-0 z-30 flex h-full cursor-pointer items-center justify-center px-2.5 focus:outline-none"
                  >
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-slate-200/90 bg-white/85 text-slate-800 shadow-xs backdrop-blur-xs transition-colors group-hover:bg-white group-focus:ring-2 group-focus:ring-slate-400/50 dark:border-transparent dark:bg-white/20 dark:text-white dark:group-hover:bg-white/35 dark:group-focus:ring-white/60">
                      <ChevronRight className="h-4 w-4" />
                      <span className="sr-only">{t.home.nextSlide}</span>
                    </span>
                  </button>
                </>
              )}
            </div>
          </div>
        </section>
      )}

      {/* LazyGirlTranslations-modeled Two-Column Main Content */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Main Column: Chronological Latest Releases Feed */}
        <section
          ref={releasesSectionRef}
          aria-label="Latest chapter releases"
          className="lg:col-span-8 scroll-mt-20"
        >
          <div className="mb-4 flex flex-wrap items-end justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
            <div className="min-w-0">
              <h2 className="font-serif text-lg font-bold text-slate-900 sm:text-xl dark:text-white">
                {t.home.latestReleasesTitle}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.home.latestReleasesSub}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'directory' })}
              className="cursor-pointer text-xs font-semibold text-indigo-600 hover:text-indigo-700 whitespace-nowrap shrink-0 dark:text-indigo-400"
            >
              {t.home.viewAllSeries}
            </button>
          </div>

          {filteredNovels.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                {t.home.noMatches}
              </p>
              <button
                type="button"
                onClick={() => {
                  onSearchChange('');
                  onGenreChange('all');
                  onStatusChange('All');
                }}
                className="mt-4 inline-flex h-9 cursor-pointer items-center rounded-lg bg-slate-900 px-4 text-xs font-medium text-white dark:bg-indigo-600"
              >
                {t.home.resetFilters}
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
                {paginatedNovels.slice(0, 2).map(renderNovelRow)}
              </div>

              {/* In-Feed Native Ad Slot */}
              <AdSlotBanner slot="in_feed_native" ads={ads} adsEnabled={adsEnabled} />

              {paginatedNovels.length > 2 && (
                <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
                  {paginatedNovels.slice(2).map(renderNovelRow)}
                </div>
              )}

              {/* Latest Releases Navigation (Newer / Page Numbers / Older Releases) */}
              <nav
                aria-label="Latest releases navigation"
                className="flex flex-col items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-3 sm:flex-row sm:px-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <span className="text-center text-xs text-slate-500 tabular-nums sm:text-left dark:text-slate-400">
                  {t.home.showingLabel} {pageStartIdx + 1}–
                  {Math.min(pageStartIdx + paginatedNovels.length, filteredNovels.length)}{' '}
                  {t.home.ofLabel} {filteredNovels.length} · {t.home.pageLabel}{' '}
                  {currentReleasePage}/{totalReleasePages}
                </span>

                <div className="flex flex-wrap items-center justify-center gap-1.5">
                  <button
                    type="button"
                    disabled={currentReleasePage <= 1}
                    onClick={() => goToReleasePage(currentReleasePage - 1)}
                    className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap sm:h-8 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">{t.home.newerReleases}</span>
                    <span className="sm:hidden">{language === 'id' ? 'Baru' : 'Newer'}</span>
                  </button>

                  {buildCompactPages(currentReleasePage, totalReleasePages).map((item, idx) =>
                    item === 'ellipsis' ? (
                      <span
                        key={`ellipsis-${idx}`}
                        className="px-1 font-mono text-xs text-slate-400"
                      >
                        ...
                      </span>
                    ) : (
                      <button
                        key={item}
                        type="button"
                        onClick={() => goToReleasePage(item)}
                        aria-current={item === currentReleasePage ? 'page' : undefined}
                        className={`h-9 min-w-9 cursor-pointer rounded-md px-2 font-mono text-xs font-semibold tabular-nums transition-colors sm:h-8 sm:min-w-8 ${
                          item === currentReleasePage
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
                    disabled={currentReleasePage >= totalReleasePages}
                    onClick={() => goToReleasePage(currentReleasePage + 1)}
                    className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap sm:h-8 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <span className="hidden sm:inline">{t.home.olderReleases}</span>
                    <span className="sm:hidden">{language === 'id' ? 'Lama' : 'Older'}</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </nav>

              {/* Ad Slot below Latest Chapter Releases Navigation */}
              <AdSlotBanner
                slot="header_leaderboard"
                ads={ads}
                adsEnabled={adsEnabled}
              />
            </div>
          )}
        </section>

        {/* Right Sidebar: Continue Reading, Sidebar Ad, Popular Series, Genres, Author Spotlight */}
        <aside className="space-y-6 lg:col-span-4">
          {/* Continue Reading (Scrolling History Widget) */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <Clock className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                {t.home.continueReading}
              </h3>
              <button
                type="button"
                onClick={() => onNavigate({ view: 'account', tab: 'history' })}
                className="cursor-pointer text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
              >
                {t.home.allHistory}
              </button>
            </div>

            {history.length === 0 ? (
              <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {t.home.continueReadingEmpty}
              </p>
            ) : (
              <div className="space-y-3">
                {history.slice(0, 3).map((item) => {
                  const matchedNovel = novelById.get(item.novelId);
                  const highestLatest = matchedNovel?.latestChapters?.length
                    ? Math.max(...matchedNovel.latestChapters.map((c) => c.number))
                    : 0;
                  const totalChapters = Math.max(
                    matchedNovel?.chapterCount || 0,
                    highestLatest,
                    item.chapterNumber || 1
                  );
                  const currentChapter = Math.max(0, item.chapterNumber || 0);
                  const readPct =
                    currentChapter >= totalChapters
                      ? 100
                      : Math.min(
                          99,
                          Math.max(0, Math.round((currentChapter / totalChapters) * 100))
                        );
                  const remainingPct = Math.max(0, 100 - readPct);

                  return (
                    <button
                      key={item.novelId}
                      type="button"
                      onClick={() =>
                        onNavigate({
                          view: 'read',
                          slug: item.novelSlug,
                          chapterNumber: item.chapterNumber,
                        })
                      }
                      className="flex w-full cursor-pointer items-center gap-3 rounded-lg border border-slate-100 p-2.5 text-left transition-colors hover:border-indigo-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:border-indigo-900 dark:hover:bg-slate-800/60"
                    >
                      <CoverArt
                        src={item.coverUrl}
                        title={item.novelTitle}
                        accent={item.coverAccent}
                        compact
                        className="h-14 w-10 shrink-0 rounded"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                          {item.novelTitle}
                        </p>
                        <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                          Ch. {item.chapterNumber} · {item.chapterTitle}
                        </p>
                        <div
                          className="mt-1.5 flex items-center gap-2"
                          title={`Ch. ${currentChapter}/${totalChapters} (${readPct}% · ${remainingPct}% ${language === 'id' ? 'lagi' : 'left'})`}
                        >
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                            <div
                              className="h-full rounded-full bg-indigo-600 transition-[width] duration-200 dark:bg-indigo-400"
                              style={{ width: `${readPct}%` }}
                            />
                          </div>
                          <span className="shrink-0 font-mono text-[10px] font-semibold text-slate-600 tabular-nums dark:text-slate-300">
                            {readPct}%
                            {remainingPct > 0 && (
                              <span className="ml-1 font-normal text-slate-400 dark:text-slate-400">
                                · {remainingPct}% {language === 'id' ? 'lagi' : 'left'}
                              </span>
                            )}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Sidebar Rectangle Ad Slot */}
          <AdSlotBanner slot="sidebar_rectangle" ads={ads} adsEnabled={adsEnabled} />

          {/* Popular Series Ranking with Today / Week / Month / All Time selector */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {t.home.popularSeries}
              </h3>
              <div
                role="tablist"
                aria-label={t.home.popularSeries}
                className="mt-2.5 grid grid-cols-4 gap-0.5 rounded-lg bg-slate-100 p-1 dark:bg-slate-800"
              >
                {(
                  [
                    { key: 'today', label: t.home.popToday },
                    { key: 'week', label: t.home.popWeek },
                    { key: 'month', label: t.home.popMonth },
                    { key: 'all', label: t.home.popAll },
                  ] as const
                ).map((period) => {
                  const active = popularPeriod === period.key;
                  return (
                    <button
                      key={period.key}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setPopularPeriod(period.key)}
                      className={`cursor-pointer truncate rounded-md px-1.5 py-1 text-[11px] font-semibold transition-colors ${
                        active
                          ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-900 dark:text-indigo-400'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                      }`}
                    >
                      {period.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {popularSeries.map((item, idx) => {
                const periodViews = item.popularStats
                  ? item.popularStats[popularPeriod]
                  : item.views;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate({ view: 'novel', slug: item.slug })}
                    className="flex w-full cursor-pointer items-center gap-3 py-2.5 text-left transition-colors hover:opacity-80"
                  >
                    <span className="w-6 shrink-0 font-mono text-xs font-semibold text-slate-400 tabular-nums">
                      0{idx + 1}.
                    </span>
                    <CoverArt
                      src={item.coverUrl}
                      title={item.title}
                      accent={item.coverAccent}
                      compact
                      className="h-12 w-9 shrink-0 rounded"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                        {item.title}
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                        {item.author.name} · {formatNumber(periodViews)} {t.home.viewsLabel}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Genre Filter Directory */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="mb-3 text-sm font-bold text-slate-900 dark:text-white">
              {t.home.browseGenre}
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {allGenres.map((genre) => {
                const active = selectedGenre.toLowerCase() === genre.toLowerCase();
                return (
                  <button
                    key={genre}
                    type="button"
                    onClick={() => onGenreChange(genre)}
                    className={`cursor-pointer rounded-md px-2.5 py-1.5 text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                    }`}
                  >
                    {genre === 'all' ? t.home.allGenres : genre}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Featured Author Spotlight */}
          {spotlightAuthor && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-3">
                {spotlightAuthor.avatarUrl ? (
                  <img
                    src={spotlightAuthor.avatarUrl}
                    alt={spotlightAuthor.name}
                    referrerPolicy="no-referrer"
                    className="h-12 w-12 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                  />
                ) : (
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-indigo-600 text-sm font-bold text-white">
                    {spotlightAuthor.name.slice(0, 2)}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
                    {t.home.authorSpotlight}
                  </p>
                  <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                    {spotlightAuthor.name}
                  </p>
                  <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                    {spotlightAuthor.specialty}
                  </p>
                </div>
              </div>

              <p className="mt-3 text-xs leading-relaxed text-slate-600 line-clamp-3 dark:text-slate-300">
                {spotlightAuthor.bio}
              </p>

              <div className="mt-4 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onNavigate({ view: 'authors', selectedAuthorId: spotlightAuthor.id })
                  }
                  className="flex-1 cursor-pointer rounded-lg border border-slate-200 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {t.home.openProfile}
                </button>
                <button
                  type="button"
                  onClick={() => onToggleFollowAuthor(spotlightAuthor.id)}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                    spotlightAuthor.isFollowed
                      ? 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200'
                      : 'bg-indigo-600 text-white hover:bg-indigo-700'
                  }`}
                >
                  {spotlightAuthor.isFollowed ? (
                    <>
                      <UserCheck className="h-3.5 w-3.5" />
                      {t.home.following}
                    </>
                  ) : (
                    <>
                      <UserPlus className="h-3.5 w-3.5" />
                      {t.home.follow}
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}
