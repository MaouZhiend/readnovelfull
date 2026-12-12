import {
  ArrowLeft,
  ArrowUpDown,
  Bookmark,
  BookOpen,
  Search,
  Star,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type {
  AdItem,
  Author,
  ChapterSummary,
  Novel,
  ReadingHistoryItem,
  SiteLanguage,
  UserAccount,
} from '../types';
import { api, formatNumber, formatRelativeTime } from '../utils/api';
import { AdSlotBanner } from './AdSlotBanner';
import { CommentSection } from './CommentSection';
import { CoverArt } from './CoverArt';
import type { AppRoute } from './Navbar';

interface NovelDetailViewProps {
  slug: string;
  historyItem?: ReadingHistoryItem;
  currentUser: UserAccount | null;
  language: SiteLanguage;
  theme?: 'light' | 'dark';
  ads: AdItem[];
  adsEnabled: boolean;
  onNavigate: (route: AppRoute) => void;
  onBookmarkChanged: () => void;
  onRequireAuth: (mode?: 'login' | 'register') => void;
}

export function NovelDetailView({
  slug,
  historyItem,
  currentUser,
  language,
  theme = 'light',
  ads,
  adsEnabled,
  onNavigate,
  onBookmarkChanged,
  onRequireAuth,
}: NovelDetailViewProps) {
  const [novel, setNovel] = useState<Novel | null>(null);
  const [author, setAuthor] = useState<Author | null>(null);
  const [chapters, setChapters] = useState<ChapterSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [chapterSearch, setChapterSearch] = useState('');
  const [descending, setDescending] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    api
      .getNovelDetail(slug)
      .then((res) => {
        if (!active) return;
        setNovel(res.novel);
        setAuthor(res.author);
        setChapters(res.chapters);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load novel.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  const filteredChapters = useMemo(() => {
    const q = chapterSearch.trim().toLowerCase();
    const list = chapters.filter((ch) => {
      if (!q) return true;
      return (
        ch.title.toLowerCase().includes(q) ||
        `chapter ${ch.number}`.includes(q) ||
        String(ch.number) === q
      );
    });
    return descending ? [...list].sort((a, b) => b.number - a.number) : list;
  }, [chapters, chapterSearch, descending]);

  async function handleBookmark() {
    if (!novel) return;
    if (!currentUser) {
      onRequireAuth('login');
      return;
    }
    const res = await api.updateNovel(novel.id, { toggleBookmark: true });
    setNovel(res.novel);
    onBookmarkChanged();
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-[1100px] px-4 py-8 sm:px-6">
        <div className="h-6 w-32 rounded skeleton-shimmer mb-6" />
        <div className="grid grid-cols-1 gap-8 rounded-xl border border-slate-200 bg-white p-6 md:grid-cols-12 dark:border-slate-800 dark:bg-slate-900">
          <div className="md:col-span-4">
            <div className="aspect-[3/4] w-full max-w-[260px] rounded-lg skeleton-shimmer" />
          </div>
          <div className="space-y-4 md:col-span-8">
            <div className="h-8 w-3/4 rounded skeleton-shimmer" />
            <div className="h-4 w-1/2 rounded skeleton-shimmer" />
            <div className="h-24 w-full rounded skeleton-shimmer" />
          </div>
        </div>
      </main>
    );
  }

  if (error || !novel || !author) {
    return (
      <main className="mx-auto max-w-[1100px] px-4 py-12 sm:px-6 text-center">
        <p className="text-sm text-rose-600 dark:text-rose-400">
          {error || 'Novel could not be found.'}
        </p>
        <button
          type="button"
          onClick={() => onNavigate({ view: 'home' })}
          className="mt-4 inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg bg-slate-900 px-4 text-xs font-medium text-white dark:bg-indigo-600"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Releases
        </button>
      </main>
    );
  }

  const firstChapter = chapters[0]?.number || 1;
  const resumeChapter = historyItem ? historyItem.chapterNumber : firstChapter;

  return (
    <main className="mx-auto max-w-[1100px] px-4 py-8 sm:px-6 lg:px-8">
      <button
        type="button"
        onClick={() => onNavigate({ view: 'home' })}
        className="mb-6 inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Latest Releases
      </button>

      {/* Ad Slot Above Novel Info */}
      <AdSlotBanner
        slot="novel_info_top"
        ads={ads}
        adsEnabled={adsEnabled}
        className="mb-6"
      />

      {/* Novel Overview Header (FictionZone structure, zero-pill metadata) */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {novel.bigCoverUrl && (
          <div className="relative h-40 w-full overflow-hidden border-b border-slate-200 sm:h-52 dark:border-slate-800">
            <img
              src={novel.bigCoverUrl}
              alt={`${novel.title} banner`}
              className="h-full w-full object-cover"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/60 via-transparent to-transparent" />
          </div>
        )}
        <div className="grid grid-cols-1 gap-8 p-6 sm:p-8 md:grid-cols-12">
          <div className="flex justify-center md:col-span-4 md:justify-start">
            <div className="w-56 overflow-hidden rounded-lg border border-slate-200 md:w-full dark:border-slate-800">
              <CoverArt
                src={novel.coverUrl}
                title={novel.title}
                accent={novel.coverAccent}
                className="aspect-[3/4] w-full"
              />
            </div>
          </div>

          <div className="flex flex-col justify-between md:col-span-8">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                  {novel.status}
                </span>
                <span aria-hidden="true">·</span>
                <span>{novel.genres.join(' · ')}</span>
              </div>

              <h1 className="mt-2 font-serif text-2xl font-bold tracking-tight text-slate-900 [text-wrap:balance] sm:text-3xl dark:text-white">
                {novel.title}
              </h1>

              {novel.altTitle && (
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Original / Alternate Title: {novel.altTitle}
                </p>
              )}

              <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-slate-600 tabular-nums dark:text-slate-300">
                <span>
                  Author:{' '}
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate({ view: 'authors', selectedAuthorId: author.id })
                    }
                    className="cursor-pointer font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                  >
                    {author.name}
                  </button>
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-400">
                  <Star className="h-3.5 w-3.5 fill-current" />
                  {novel.rating.toFixed(1)}
                </span>
                <span aria-hidden="true">·</span>
                <span>{chapters.length} Chapters</span>
                <span aria-hidden="true">·</span>
                <span>{formatNumber(novel.views)} Views</span>
                <span aria-hidden="true">·</span>
                <span>{formatNumber(novel.followersCount)} Followers</span>
              </div>

              <div className="mt-5 border-t border-slate-100 pt-4 dark:border-slate-800">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Synopsis
                </h2>
                <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                  {novel.synopsis}
                </p>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-3 pt-2">
              {chapters.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    onNavigate({
                      view: 'read',
                      slug: novel.slug,
                      chapterNumber: resumeChapter,
                    })
                  }
                  className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg bg-indigo-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700"
                >
                  <BookOpen className="h-4 w-4" />
                  {historyItem
                    ? `Resume Ch. ${historyItem.chapterNumber} (${historyItem.scrollPercentage}%)`
                    : `Read Chapter ${firstChapter}`}
                </button>
              )}

              <button
                type="button"
                onClick={handleBookmark}
                className={`inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg border px-4 text-sm font-medium transition-colors ${
                  novel.isBookmarked
                    ? 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-300'
                    : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                <Bookmark className="h-4 w-4" />
                {novel.isBookmarked ? 'Following Updates' : 'Follow & Notify'}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Ad Slot Below Novel Info */}
      <AdSlotBanner
        slot="novel_info_bottom"
        ads={ads}
        adsEnabled={adsEnabled}
        className="mt-6"
      />

      {/* Chapter Index Section */}
      <section className="mt-8 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-serif text-xl font-bold text-slate-900 dark:text-white">
              Table of Contents
            </h2>
            <p className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
              {chapters.length} published chapters
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-0 flex-1 sm:flex-initial">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={chapterSearch}
                onChange={(e) => setChapterSearch(e.target.value)}
                placeholder="Jump to chapter..."
                className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pr-3 pl-8 text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none sm:w-48 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <button
              type="button"
              onClick={() => setDescending((prev) => !prev)}
              className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              {descending ? 'Newest First' : 'Oldest First'}
            </button>
          </div>
        </div>

        {filteredChapters.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
            No published chapters match your search.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {filteredChapters.map((ch) => {
              const isLastRead = historyItem?.chapterNumber === ch.number;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() =>
                    onNavigate({ view: 'read', slug: novel.slug, chapterNumber: ch.number })
                  }
                  className={`flex cursor-pointer items-center justify-between gap-3 rounded-lg border p-3.5 text-left transition-colors ${
                    isLastRead
                      ? 'border-indigo-300 bg-indigo-50/70 dark:border-indigo-800 dark:bg-indigo-950/40'
                      : 'border-slate-200 hover:border-indigo-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:border-slate-700 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-indigo-600 tabular-nums dark:text-indigo-400">
                        Ch. {ch.number}
                      </span>
                      {isLastRead && historyItem && (
                        <span className="font-mono text-[11px] font-medium text-indigo-700 tabular-nums dark:text-indigo-300">
                          · Last read ({historyItem.scrollPercentage}%)
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-sm font-medium text-slate-900 dark:text-white">
                      {ch.title}
                    </p>
                  </div>

                  <div className="shrink-0 text-right font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                    <div>{formatRelativeTime(ch.publishedAt)}</div>
                    <div>{ch.wordCount} words</div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Series Comments Section (Registered User, Author, Admin) */}
      <CommentSection
        targetType="novel"
        novelId={novel.id}
        currentUser={currentUser}
        language={language}
        theme={theme}
        onRequireAuth={onRequireAuth}
      />
    </main>
  );
}
