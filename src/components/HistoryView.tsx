import { Bookmark, Clock, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { NovelWithMeta, ReadingHistoryItem } from '../types';
import { formatRelativeTime } from '../utils/api';
import { CoverArt } from './CoverArt';
import type { AppRoute } from './Navbar';

interface HistoryViewProps {
  history: ReadingHistoryItem[];
  novels: NovelWithMeta[];
  onNavigate: (route: AppRoute) => void;
  onRemoveHistory: (novelId: string) => void;
  onToggleBookmark: (novelId: string) => void;
}

export function HistoryView({
  history,
  novels,
  onNavigate,
  onRemoveHistory,
  onToggleBookmark,
}: HistoryViewProps) {
  const [tab, setTab] = useState<'history' | 'bookmarks'>('history');
  const bookmarked = novels.filter((n) => n.isBookmarked);

  return (
    <main className="mx-auto max-w-[1000px] px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-col gap-3 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between dark:border-slate-800">
        <div>
          <h1 className="font-serif text-2xl font-bold text-slate-900 sm:text-3xl dark:text-white">
            Scrolling History &amp; Reading List
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Jump right back to the exact paragraph and scroll depth where you left off.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'history'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Scroll History ({history.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('bookmarks')}
            className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'bookmarks'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Following ({bookmarked.length})
          </button>
        </div>
      </div>

      {tab === 'history' ? (
        history.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-12 text-center dark:border-slate-800 dark:bg-slate-900">
            <Clock className="mx-auto h-8 w-8 text-slate-400" />
            <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-300">
              No reading history recorded yet.
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Open any chapter and scroll to save your exact reading checkpoint automatically.
            </p>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'home' })}
              className="mt-5 inline-flex h-9 cursor-pointer items-center rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white"
            >
              Browse Latest Releases
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {history.map((item) => (
              <div
                key={item.novelId}
                className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-900"
              >
                <CoverArt
                  src={item.coverUrl}
                  title={item.novelTitle}
                  accent={item.coverAccent}
                  compact
                  className="h-24 w-18 shrink-0 rounded-lg border border-slate-200 dark:border-slate-800"
                />

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onNavigate({ view: 'novel', slug: item.novelSlug })}
                      className="cursor-pointer truncate font-serif text-base font-bold text-slate-900 hover:text-indigo-600 dark:text-white dark:hover:text-indigo-400"
                    >
                      {item.novelTitle}
                    </button>
                    <span className="shrink-0 font-mono text-xs text-slate-400 tabular-nums">
                      {formatRelativeTime(item.updatedAt)}
                    </span>
                  </div>

                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                    Last Position: <span className="font-mono font-semibold">Ch. {item.chapterNumber}</span> —{' '}
                    {item.chapterTitle}
                  </p>

                  <div className="mt-3 flex items-center gap-3">
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full bg-indigo-600 dark:bg-indigo-400"
                        style={{ width: `${item.scrollPercentage}%` }}
                      />
                    </div>
                    <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums dark:text-slate-300">
                      {item.scrollPercentage}% scrolled
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate({
                        view: 'read',
                        slug: item.novelSlug,
                        chapterNumber: item.chapterNumber,
                      })
                    }
                    className="h-9 cursor-pointer rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white hover:bg-indigo-700 whitespace-nowrap"
                  >
                    Resume Position
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveHistory(item.novelId)}
                    aria-label="Remove from scrolling history"
                    className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )
      ) : bookmarked.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-12 text-center dark:border-slate-800 dark:bg-slate-900">
          <Bookmark className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-300">
            You are not following any novels yet.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {bookmarked.map((novel) => (
            <div
              key={novel.id}
              className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <CoverArt
                src={novel.coverUrl}
                title={novel.title}
                accent={novel.coverAccent}
                compact
                className="h-24 w-18 shrink-0 rounded-lg"
              />
              <div className="min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => onNavigate({ view: 'novel', slug: novel.slug })}
                  className="cursor-pointer truncate text-left font-serif text-base font-bold text-slate-900 hover:text-indigo-600 dark:text-white dark:hover:text-indigo-400"
                >
                  {novel.title}
                </button>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {novel.chapterCount} Chapters · {novel.status}
                </p>
                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigate({ view: 'novel', slug: novel.slug })}
                    className="cursor-pointer rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white dark:bg-indigo-600"
                  >
                    Open Series
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleBookmark(novel.id)}
                    className="cursor-pointer rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 dark:border-slate-700 dark:text-slate-300"
                  >
                    Unfollow
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
