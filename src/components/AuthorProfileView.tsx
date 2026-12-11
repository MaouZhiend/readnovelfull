import {
  ArrowLeft,
  Calendar,
  ExternalLink,
  MapPin,
  MessageSquare,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Author, ChapterSummary, NovelWithMeta } from '../types';
import { api, formatNumber, formatRelativeTime } from '../utils/api';
import { CoverArt } from './CoverArt';
import type { AppRoute } from './Navbar';

interface AuthorProfileViewProps {
  selectedAuthorId?: string;
  onNavigate: (route: AppRoute) => void;
  onAuthorsUpdated: () => void;
}

export function AuthorProfileView({
  selectedAuthorId,
  onNavigate,
  onAuthorsUpdated,
}: AuthorProfileViewProps) {
  const [authorsList, setAuthorsList] = useState<
    (Author & { novelsCount: number; totalChapters: number; totalViews: number })[]
  >([]);
  const [activeAuthor, setActiveAuthor] = useState<Author | null>(null);
  const [authorNovels, setAuthorNovels] = useState<NovelWithMeta[]>([]);
  const [recentChapters, setRecentChapters] = useState<
    (ChapterSummary & { novelTitle: string; novelSlug: string })[]
  >([]);
  const [activeTab, setActiveTab] = useState<'novels' | 'releases' | 'guestbook'>('novels');
  const [loading, setLoading] = useState(true);

  const [readerName, setReaderName] = useState('');
  const [noteMessage, setNoteMessage] = useState('');
  const [submittingNote, setSubmittingNote] = useState(false);

  useEffect(() => {
    let mounted = true;
    api
      .getAuthors()
      .then((res) => {
        if (!mounted) return;
        setAuthorsList(res.authors);
        const targetId = selectedAuthorId || res.authors[0]?.id;
        if (targetId) {
          return api.getAuthorDetail(targetId).then((detail) => {
            if (!mounted) return;
            setActiveAuthor(detail.author);
            setAuthorNovels(detail.novels);
            setRecentChapters(detail.recentChapters);
          });
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [selectedAuthorId]);

  async function selectAuthor(id: string) {
    setLoading(true);
    try {
      const detail = await api.getAuthorDetail(id);
      setActiveAuthor(detail.author);
      setAuthorNovels(detail.novels);
      setRecentChapters(detail.recentChapters);
      setActiveTab('novels');
    } finally {
      setLoading(false);
    }
  }

  async function handleToggleFollow(authorId: string) {
    const res = await api.updateAuthor(authorId, { toggleFollow: true });
    if (activeAuthor && activeAuthor.id === authorId) {
      setActiveAuthor(res.author);
    }
    setAuthorsList((prev) =>
      prev.map((a) =>
        a.id === authorId
          ? {
              ...a,
              isFollowed: res.author.isFollowed,
              followersCount: res.author.followersCount,
            }
          : a
      )
    );
    onAuthorsUpdated();
  }

  async function handlePostNote(e: React.FormEvent) {
    e.preventDefault();
    if (!activeAuthor || !noteMessage.trim()) return;
    setSubmittingNote(true);
    try {
      const res = await api.postAuthorNote(activeAuthor.id, {
        readerName: readerName.trim() || 'Reader',
        message: noteMessage.trim(),
      });
      setActiveAuthor(res.author);
      setNoteMessage('');
    } finally {
      setSubmittingNote(false);
    }
  }

  return (
    <main className="mx-auto max-w-[1280px] px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6 flex items-center justify-between">
        <button
          type="button"
          onClick={() => onNavigate({ view: 'home' })}
          className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Releases
        </button>
      </div>

      {/* Author Switcher Roster (Interactive 3-column selector) */}
      <section className="mb-8">
        <h1 className="font-serif text-2xl font-bold text-slate-900 dark:text-white">
          Authors &amp; Translators
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Explore creator profiles, follow release schedules, or leave a note for the author.
        </p>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {authorsList.map((a) => {
            const selected = activeAuthor?.id === a.id;
            return (
              <div
                key={a.id}
                onClick={() => selectAuthor(a.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    void selectAuthor(a.id);
                  }
                }}
                className={`flex cursor-pointer items-center gap-4 rounded-xl border p-4 transition-colors ${
                  selected
                    ? 'border-indigo-600 bg-indigo-50/50 dark:border-indigo-500 dark:bg-indigo-950/30'
                    : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700'
                }`}
              >
                {a.avatarUrl ? (
                  <img
                    src={a.avatarUrl}
                    alt={a.name}
                    referrerPolicy="no-referrer"
                    className="h-14 w-14 shrink-0 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                  />
                ) : (
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-base font-bold text-white">
                    {a.name.slice(0, 2)}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                    {a.name}
                  </p>
                  <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                    {a.specialty}
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                    {a.novelsCount} Novels · {formatNumber(a.followersCount)} Followers
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Active Author Profile Workspace */}
      {loading || !activeAuthor ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 dark:border-slate-800 dark:bg-slate-900">
          <div className="h-8 w-64 rounded skeleton-shimmer" />
          <div className="mt-4 h-20 w-full rounded skeleton-shimmer" />
        </div>
      ) : (
        <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-col gap-6 border-b border-slate-200 pb-6 md:flex-row md:items-start md:justify-between dark:border-slate-800">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
              {activeAuthor.avatarUrl ? (
                <img
                  src={activeAuthor.avatarUrl}
                  alt={activeAuthor.name}
                  referrerPolicy="no-referrer"
                  className="h-24 w-24 shrink-0 rounded-2xl object-cover border border-slate-200 dark:border-slate-700"
                />
              ) : (
                <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-2xl bg-indigo-600 text-2xl font-bold text-white">
                  {activeAuthor.name.slice(0, 2)}
                </div>
              )}

              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-serif text-2xl font-bold text-slate-900 dark:text-white">
                    {activeAuthor.name}
                  </h2>
                  <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                    {activeAuthor.handle}
                  </span>
                </div>

                <p className="mt-1 text-sm font-medium text-indigo-600 dark:text-indigo-400">
                  {activeAuthor.specialty}
                </p>

                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" />
                    {activeAuthor.location}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5" />
                    {activeAuthor.releaseSchedule}
                  </span>
                  {activeAuthor.socials.website && (
                    <span className="inline-flex items-center gap-1">
                      <ExternalLink className="h-3.5 w-3.5" />
                      {activeAuthor.socials.twitter || activeAuthor.socials.website}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <div className="text-right">
                <div className="font-mono text-lg font-bold text-slate-900 tabular-nums dark:text-white">
                  {formatNumber(activeAuthor.followersCount)}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Followers</div>
              </div>

              <button
                type="button"
                onClick={() => handleToggleFollow(activeAuthor.id)}
                className={`inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg px-4 text-xs font-semibold transition-colors ${
                  activeAuthor.isFollowed
                    ? 'border border-slate-200 bg-slate-100 text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    : 'bg-indigo-600 text-white hover:bg-indigo-700'
                }`}
              >
                {activeAuthor.isFollowed ? (
                  <>
                    <UserCheck className="h-4 w-4" />
                    Following Author
                  </>
                ) : (
                  <>
                    <UserPlus className="h-4 w-4" />
                    Follow &amp; Get Alerts
                  </>
                )}
              </button>
            </div>
          </div>

          <p className="mt-5 max-w-3xl text-sm leading-relaxed text-slate-700 dark:text-slate-300">
            {activeAuthor.bio}
          </p>

          {/* Interactive Tabs */}
          <div className="mt-6 flex items-center gap-2 border-b border-slate-200 dark:border-slate-800">
            {(
              [
                { id: 'novels', label: `Published Series (${authorNovels.length})` },
                { id: 'releases', label: `Recent Chapters (${recentChapters.length})` },
                {
                  id: 'guestbook',
                  label: `Reader Notes (${activeAuthor.guestbookNotes?.length || 0})`,
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`cursor-pointer border-b-2 px-3 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  activeTab === tab.id
                    ? 'border-indigo-600 text-indigo-600 dark:border-indigo-400 dark:text-indigo-400'
                    : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Tab Panels */}
          {activeTab === 'novels' && (
            <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2">
              {authorNovels.map((novel) => (
                <div
                  key={novel.id}
                  className="flex gap-4 rounded-xl border border-slate-200 p-4 dark:border-slate-800"
                >
                  <button
                    type="button"
                    onClick={() => onNavigate({ view: 'novel', slug: novel.slug })}
                    className="h-32 w-24 shrink-0 cursor-pointer overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800"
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
                      className="cursor-pointer text-left font-serif text-base font-bold text-slate-900 hover:text-indigo-600 dark:text-white dark:hover:text-indigo-400"
                    >
                      {novel.title}
                    </button>
                    <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                      {novel.status} · {novel.chapterCount} Chapters · {formatNumber(novel.views)} reads
                    </p>
                    <p className="mt-2 text-xs text-slate-600 line-clamp-2 dark:text-slate-300">
                      {novel.synopsis}
                    </p>
                    <button
                      type="button"
                      onClick={() => onNavigate({ view: 'novel', slug: novel.slug })}
                      className="mt-3 cursor-pointer text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                    >
                      Browse Chapters &rarr;
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeTab === 'releases' && (
            <div className="mt-6 divide-y divide-slate-100 dark:divide-slate-800">
              {recentChapters.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() =>
                    onNavigate({
                      view: 'read',
                      slug: ch.novelSlug,
                      chapterNumber: ch.number,
                    })
                  }
                  className="flex w-full cursor-pointer items-center justify-between gap-4 py-3 text-left hover:bg-slate-50/60 px-2 rounded-lg dark:hover:bg-slate-800/40"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
                      {ch.novelTitle}
                    </p>
                    <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                      Ch. {ch.number}: {ch.title}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                    {formatRelativeTime(ch.publishedAt)}
                  </span>
                </button>
              ))}
            </div>
          )}

          {activeTab === 'guestbook' && (
            <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
              <form
                onSubmit={handlePostNote}
                className="space-y-3 rounded-xl border border-slate-200 p-4 lg:col-span-5 dark:border-slate-800"
              >
                <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                  <MessageSquare className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                  Leave Appreciation Note
                </h3>
                <input
                  type="text"
                  value={readerName}
                  onChange={(e) => setReaderName(e.target.value)}
                  placeholder="Your display name"
                  className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
                <textarea
                  rows={3}
                  required
                  value={noteMessage}
                  onChange={(e) => setNoteMessage(e.target.value)}
                  placeholder="Share feedback on chapters or translations..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
                <button
                  type="submit"
                  disabled={submittingNote}
                  className="inline-flex h-9 cursor-pointer items-center rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {submittingNote ? 'Posting...' : 'Post Reader Note'}
                </button>
              </form>

              <div className="space-y-3 lg:col-span-7">
                {!activeAuthor.guestbookNotes || activeAuthor.guestbookNotes.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    No reader notes yet. Be the first to leave a message!
                  </p>
                ) : (
                  activeAuthor.guestbookNotes.map((note) => (
                    <div
                      key={note.id}
                      className="rounded-xl border border-slate-200 p-4 dark:border-slate-800"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {note.readerName}
                        </span>
                        <span className="font-mono text-slate-400 tabular-nums">
                          {formatRelativeTime(note.createdAt)}
                        </span>
                      </div>
                      <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                        {note.message}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </section>
      )}
    </main>
  );
}
