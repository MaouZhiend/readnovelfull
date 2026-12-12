import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Languages,
  List,
  Loader2,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getStrings } from '../i18n';
import type {
  AdItem,
  Author,
  Chapter,
  ChapterSummary,
  Novel,
  ReaderTheme,
  ReadingHistoryItem,
  SiteLanguage,
  UserAccount,
} from '../types';
import { api } from '../utils/api';
import {
  resolveChapterTranslateLanguage,
  TRANSLATE_LANGUAGES,
} from '../utils/translateLanguages';
import { AdSlotBanner } from './AdSlotBanner';
import { CommentSection } from './CommentSection';
import type { AppRoute } from './Navbar';

interface ChapterReaderViewProps {
  slug: string;
  chapterNumber: number;
  globalTheme: 'light' | 'dark';
  historyItem?: ReadingHistoryItem;
  onHistorySaved: (history: ReadingHistoryItem[]) => void;
  onNavigate: (route: AppRoute) => void;
  language: SiteLanguage;
  ads: AdItem[];
  adsEnabled: boolean;
  currentUser: UserAccount | null;
  onRequireAuth: (mode?: 'login' | 'register') => void;
  onChapterLoaded?: (meta: { novel: Novel; author: Author; chapter: Chapter }) => void;
}

export function ChapterReaderView({
  slug,
  chapterNumber,
  globalTheme,
  historyItem,
  onHistorySaved,
  onNavigate,
  language,
  ads,
  adsEnabled,
  currentUser,
  onRequireAuth,
  onChapterLoaded,
}: ChapterReaderViewProps) {
  const t = getStrings(language);
  const [novel, setNovel] = useState<Novel | null>(null);
  const [author, setAuthor] = useState<Author | null>(null);
  const [chapter, setChapter] = useState<Chapter | null>(null);
  const [chapters, setChapters] = useState<ChapterSummary[]>([]);
  const [prevNum, setPrevNum] = useState<number | null>(null);
  const [nextNum, setNextNum] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Reader Typography & Comfort Settings
  const [readerTheme, setReaderTheme] = useState<ReaderTheme>(
    globalTheme === 'dark' ? 'dark' : 'light'
  );
  const [fontFamily, setFontFamily] = useState<'serif' | 'sans'>('serif');
  const [fontSize, setFontSize] = useState<number>(18);
  const [showSettings, setShowSettings] = useState(false);
  const [showIndex, setShowIndex] = useState(false);

  // Chapter Translation State
  const resolvedDefaultTranslateLang = resolveChapterTranslateLanguage(
    currentUser?.preferredTranslateLanguage,
    language
  );
  const [targetTranslateLang, setTargetTranslateLang] = useState<string>(
    resolvedDefaultTranslateLang
  );
  const [manualLangPicked, setManualLangPicked] = useState(false);
  const [translationsByLang, setTranslationsByLang] = useState<
    Record<string, { translatedTitle: string; content: string[]; targetLanguage: string }>
  >({});
  const [partialTranslation, setPartialTranslation] = useState<{
    translatedTitle: string;
    content: string[];
    targetLanguage: string;
  } | null>(null);
  const [translateProgress, setTranslateProgress] = useState<{
    completed: number;
    total: number;
  } | null>(null);
  const [showTranslated, setShowTranslated] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [translateError, setTranslateError] = useState('');
  const translateAbortRef = useRef<AbortController | null>(null);

  // Scrolling History State
  const [scrollPct, setScrollPct] = useState(0);
  const [restoredNotice, setRestoredNotice] = useState<number | null>(null);
  const paragraphRefs = useRef<(HTMLParagraphElement | null)[]>([]);
  const latestDataRef = useRef<{
    novel: Novel;
    chapter: Chapter;
  } | null>(null);

  useEffect(() => {
    setReaderTheme(globalTheme === 'dark' ? 'dark' : 'light');
  }, [globalTheme]);

  useEffect(() => {
    if (!manualLangPicked) {
      setTargetTranslateLang(resolvedDefaultTranslateLang);
    }
  }, [resolvedDefaultTranslateLang, manualLangPicked]);

  useEffect(() => {
    translateAbortRef.current?.abort();
    translateAbortRef.current = null;
    setTranslationsByLang({});
    setPartialTranslation(null);
    setTranslateProgress(null);
    setTranslating(false);
    setShowTranslated(false);
    setTranslateError('');
    setManualLangPicked(false);
    setTargetTranslateLang(resolvedDefaultTranslateLang);
  }, [slug, chapterNumber]);

  useEffect(() => {
    return () => {
      translateAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setRestoredNotice(null);

    api
      .getChapter(slug, chapterNumber)
      .then((res) => {
        if (!active) return;
        setNovel(res.novel);
        setAuthor(res.author);
        setChapter(res.chapter);
        setChapters(res.chapters);
        setPrevNum(res.prevChapterNumber);
        setNextNum(res.nextChapterNumber);
        latestDataRef.current = { novel: res.novel, chapter: res.chapter };
        onChapterLoaded?.({ novel: res.novel, author: res.author, chapter: res.chapter });
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load chapter.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [slug, chapterNumber]);

  const computeScrollSnapshot = useCallback(() => {
    const doc = document.documentElement;
    const maxScroll = Math.max(1, doc.scrollHeight - window.innerHeight);
    const currentY = Math.max(0, window.scrollY);
    const pct = Math.min(100, Math.max(0, Math.round((currentY / maxScroll) * 100)));

    let lastParagraphIndex = 0;
    const midViewport = window.innerHeight * 0.4;
    for (let i = 0; i < paragraphRefs.current.length; i++) {
      const el = paragraphRefs.current[i];
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      if (rect.top <= midViewport) {
        lastParagraphIndex = i;
      }
    }

    return { pct, currentY, lastParagraphIndex };
  }, []);

  const persistScrollPosition = useCallback(async () => {
    const current = latestDataRef.current;
    if (!current) return;
    const { pct, currentY, lastParagraphIndex } = computeScrollSnapshot();
    const payload: ReadingHistoryItem = {
      novelId: current.novel.id,
      novelSlug: current.novel.slug,
      novelTitle: current.novel.title,
      coverUrl: current.novel.coverUrl,
      coverAccent: current.novel.coverAccent,
      chapterNumber: current.chapter.number,
      chapterTitle: current.chapter.title,
      scrollPercentage: pct,
      scrollY: currentY,
      lastParagraphIndex,
      updatedAt: new Date().toISOString(),
    };
    try {
      const res = await api.saveReadingHistory(payload);
      onHistorySaved(res.history);
    } catch {
      // localStorage already updated inside saveReadingHistory
    }
  }, [computeScrollSnapshot, onHistorySaved]);

  // Restore exact scrolling position if returning to the same chapter
  useEffect(() => {
    if (loading || !chapter || !novel) return;

    const matching =
      historyItem &&
      historyItem.novelId === novel.id &&
      historyItem.chapterNumber === chapter.number
        ? historyItem
        : null;

    const timer = window.setTimeout(() => {
      if (matching && matching.scrollPercentage > 3 && matching.scrollPercentage < 98) {
        const targetParagraph = paragraphRefs.current[matching.lastParagraphIndex];
        if (targetParagraph) {
          targetParagraph.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } else if (matching.scrollY > 40) {
          window.scrollTo({ top: matching.scrollY, behavior: 'smooth' });
        }
        setScrollPct(matching.scrollPercentage);
        setRestoredNotice(matching.scrollPercentage);
      } else {
        window.scrollTo({ top: 0, behavior: 'auto' });
        setScrollPct(0);
      }
    }, 120);

    return () => window.clearTimeout(timer);
  }, [loading, chapter?.id]);

  // Track & persist scroll progress
  useEffect(() => {
    if (loading || !chapter) return;

    let debounceTimer: number | undefined;

    function handleScroll() {
      const { pct } = computeScrollSnapshot();
      setScrollPct(pct);
      window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        void persistScrollPosition();
      }, 450);
    }

    window.addEventListener('scroll', handleScroll, { passive: true });
    // Save initial entry in reading history
    const initialTimer = window.setTimeout(() => {
      void persistScrollPosition();
    }, 600);

    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.clearTimeout(debounceTimer);
      window.clearTimeout(initialTimer);
      void persistScrollPosition();
    };
  }, [loading, chapter?.id, computeScrollSnapshot, persistScrollPosition]);

  const themeClasses =
    readerTheme === 'sepia'
      ? 'bg-[#FBF5E6] text-[#3B2E1E]'
      : readerTheme === 'dark'
      ? 'bg-slate-950 text-slate-200'
      : 'bg-white text-slate-900';

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 space-y-5">
        <div className="h-6 w-48 rounded skeleton-shimmer" />
        <div className="h-9 w-3/4 rounded skeleton-shimmer" />
        <div className="space-y-3 pt-4">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-5 w-full rounded skeleton-shimmer" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !novel || !chapter || !author) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <p className="text-sm text-rose-600 dark:text-rose-400">
          {error || 'Chapter not found.'}
        </p>
        <button
          type="button"
          onClick={() => onNavigate({ view: 'novel', slug })}
          className="mt-4 inline-flex h-9 cursor-pointer items-center rounded-lg bg-slate-900 px-4 text-xs font-medium text-white dark:bg-indigo-600"
        >
          Return to Series
        </button>
      </div>
    );
  }

  const activeTranslation =
    translationsByLang[targetTranslateLang] ||
    (partialTranslation?.targetLanguage === targetTranslateLang ? partialTranslation : undefined);
  const isDisplayingTranslation = Boolean(showTranslated && activeTranslation);
  const displayedTitle = isDisplayingTranslation
    ? activeTranslation!.translatedTitle
    : chapter.title;
  const displayedParagraphs = isDisplayingTranslation
    ? activeTranslation!.content
    : chapter.content;

  function handleCancelTranslate() {
    translateAbortRef.current?.abort();
    translateAbortRef.current = null;
    setTranslating(false);
    setPartialTranslation(null);
    setTranslateProgress(null);
    if (!translationsByLang[targetTranslateLang]) {
      setShowTranslated(false);
    }
  }

  async function handleTranslateChapter(langOverride?: string) {
    if (!chapter) return;
    const chosenLang = langOverride || targetTranslateLang;
    setTranslateError('');

    if (translationsByLang[chosenLang]) {
      setShowTranslated(true);
      return;
    }

    translateAbortRef.current?.abort();
    const controller = new AbortController();
    translateAbortRef.current = controller;

    setTranslating(true);
    setTranslateProgress({ completed: 0, total: chapter.content.length });
    setPartialTranslation({
      translatedTitle: chapter.title,
      content: [...chapter.content],
      targetLanguage: chosenLang,
    });

    try {
      const res = await api.translateChapterStream(chapter.id, chosenLang, {
        signal: controller.signal,
        onMeta: (info) => {
          if (!info.cached && info.totalParagraphs > 0) {
            setTranslateProgress({ completed: 0, total: info.totalParagraphs });
          }
        },
        onPatch: (patch) => {
          setShowTranslated(true);
          setPartialTranslation((prev) => {
            const base =
              prev && prev.targetLanguage === chosenLang
                ? prev
                : {
                    translatedTitle: chapter.title,
                    content: [...chapter.content],
                    targetLanguage: chosenLang,
                  };
            const nextContent =
              patch.items && patch.items.length > 0 ? [...base.content] : base.content;
            if (patch.items) {
              for (const item of patch.items) {
                if (item.index >= 0 && item.index < nextContent.length) {
                  nextContent[item.index] = item.text;
                }
              }
            }
            return {
              translatedTitle: patch.translatedTitle || base.translatedTitle,
              content: nextContent,
              targetLanguage: chosenLang,
            };
          });
          if (typeof patch.completed === 'number' && typeof patch.total === 'number') {
            setTranslateProgress({ completed: patch.completed, total: patch.total });
          }
        },
      });

      if (controller.signal.aborted) return;
      setTranslationsByLang((prev) => ({
        ...prev,
        [chosenLang]: {
          translatedTitle: res.translatedTitle,
          content: res.content,
          targetLanguage: res.targetLanguage,
        },
      }));
      setPartialTranslation(null);
      setTranslateProgress(null);
      setShowTranslated(true);
    } catch (err) {
      if (controller.signal.aborted) return;
      setPartialTranslation(null);
      setTranslateProgress(null);
      if (!translationsByLang[chosenLang]) {
        setShowTranslated(false);
      }
      setTranslateError(
        err instanceof Error ? err.message : 'Gagal menerjemahkan chapter.'
      );
    } finally {
      if (translateAbortRef.current === controller) {
        translateAbortRef.current = null;
        setTranslating(false);
      }
    }
  }

  return (
    <div className={`min-h-[calc(100vh-4rem)] transition-colors duration-200 ${themeClasses}`}>
      {/* Sticky Scrolling Progress Indicator */}
      <div className="sticky top-16 z-30 border-b border-slate-200/80 bg-inherit/95 backdrop-blur-xs dark:border-slate-800/80">
        <div className="mx-auto flex h-12 max-w-4xl items-center justify-between gap-3 px-4">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate({ view: 'novel', slug: novel.slug })}
              className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium opacity-75 hover:opacity-100 whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline truncate max-w-[180px]">{novel.title}</span>
              <span className="sm:hidden">Index</span>
            </button>
            <span className="opacity-30">/</span>
            <span className="truncate font-mono text-xs font-semibold tabular-nums">
              Ch. {chapter.number}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="font-mono text-xs opacity-70 tabular-nums">{scrollPct}%</span>

            <button
              type="button"
              onClick={() => setShowIndex((v) => !v)}
              aria-label="Open chapter list"
              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-md border border-current/15 px-2.5 text-xs font-medium hover:bg-current/5"
            >
              <List className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t.reader.chapters}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowSettings((v) => !v)}
              aria-label="Reading appearance settings"
              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-md border border-current/15 px-2.5 text-xs font-medium hover:bg-current/5"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t.reader.readerSettings}</span>
            </button>
          </div>
        </div>

        {/* Hairline Reading Scroll Progress Bar */}
        <div className="h-0.5 w-full bg-current/10">
          <div
            className="h-full bg-indigo-600 transition-[width] duration-150 dark:bg-indigo-400"
            style={{ width: `${scrollPct}%` }}
          />
        </div>
      </div>

      {/* Restored Scrolling History Banner */}
      {restoredNotice !== null && (
        <div className="mx-auto max-w-3xl px-4 pt-4">
          <div className="flex items-center justify-between gap-3 rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-xs text-indigo-900 dark:border-indigo-900 dark:bg-indigo-950/70 dark:text-indigo-200">
            <span>
              {t.reader.resumedFrom} (
              <strong className="font-mono tabular-nums">{restoredNotice}%</strong>).
            </span>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => {
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                  setRestoredNotice(null);
                }}
                className="cursor-pointer font-semibold underline underline-offset-2"
              >
                {t.reader.jumpTop}
              </button>
              <button
                type="button"
                onClick={() => setRestoredNotice(null)}
                aria-label="Dismiss notice"
                className="cursor-pointer opacity-70 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Typography & Theme Controls Drawer */}
      {showSettings && (
        <div className="mx-auto max-w-3xl px-4 pt-4">
          <div className="rounded-xl border border-current/15 bg-current/[0.03] p-4">
            <div className="flex items-center justify-between pb-3">
              <span className="text-xs font-semibold uppercase tracking-wider opacity-75">
                Reading Comfort Controls
              </span>
              <button
                type="button"
                onClick={() => setShowSettings(false)}
                className="cursor-pointer opacity-60 hover:opacity-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <span className="block text-[11px] font-medium opacity-70 mb-1.5">
                  Paper Theme
                </span>
                <div className="flex gap-1.5">
                  {(
                    [
                      { id: 'light', label: 'Light' },
                      { id: 'sepia', label: 'Sepia' },
                      { id: 'dark', label: 'Night' },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setReaderTheme(t.id)}
                      className={`flex-1 cursor-pointer rounded-md border py-1.5 text-xs font-medium ${
                        readerTheme === t.id
                          ? 'border-indigo-600 bg-indigo-600 text-white'
                          : 'border-current/20 opacity-80 hover:opacity-100'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-[11px] font-medium opacity-70 mb-1.5">
                  Typeface
                </span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setFontFamily('serif')}
                    className={`flex-1 cursor-pointer rounded-md border py-1.5 font-serif text-xs font-medium ${
                      fontFamily === 'serif'
                        ? 'border-indigo-600 bg-indigo-600 text-white'
                        : 'border-current/20 opacity-80'
                    }`}
                  >
                    Serif
                  </button>
                  <button
                    type="button"
                    onClick={() => setFontFamily('sans')}
                    className={`flex-1 cursor-pointer rounded-md border py-1.5 font-sans text-xs font-medium ${
                      fontFamily === 'sans'
                        ? 'border-indigo-600 bg-indigo-600 text-white'
                        : 'border-current/20 opacity-80'
                    }`}
                  >
                    Sans
                  </button>
                </div>
              </div>

              <div>
                <span className="block text-[11px] font-medium opacity-70 mb-1.5">
                  Font Size ({fontSize}px)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setFontSize((s) => Math.max(15, s - 1))}
                    className="h-8 flex-1 cursor-pointer rounded-md border border-current/20 text-xs font-semibold"
                  >
                    A-
                  </button>
                  <button
                    type="button"
                    onClick={() => setFontSize((s) => Math.min(23, s + 1))}
                    className="h-8 flex-1 cursor-pointer rounded-md border border-current/20 text-xs font-semibold"
                  >
                    A+
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Quick Chapter Index Overlay */}
      {showIndex && (
        <div className="mx-auto max-w-3xl px-4 pt-4">
          <div className="max-h-72 overflow-y-auto rounded-xl border border-current/15 bg-current/[0.03] p-4">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold">All Chapters ({chapters.length})</span>
              <button
                type="button"
                onClick={() => setShowIndex(false)}
                className="cursor-pointer opacity-70 hover:opacity-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {chapters.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => {
                    setShowIndex(false);
                    onNavigate({
                      view: 'read',
                      slug: novel.slug,
                      chapterNumber: ch.number,
                    });
                  }}
                  className={`cursor-pointer truncate rounded-md px-3 py-2 text-left text-xs ${
                    ch.number === chapter.number
                      ? 'bg-indigo-600 font-semibold text-white'
                      : 'hover:bg-current/10'
                  }`}
                >
                  Ch. {ch.number} — {ch.title}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Main Chapter Prose */}
      <article className="mx-auto max-w-3xl px-5 py-10 sm:px-8">
        <header className="mb-8 border-b border-current/15 pb-6">
          <p className="text-xs font-medium opacity-70">
            {novel.title} · Written by{' '}
            <button
              type="button"
              onClick={() =>
                onNavigate({ view: 'authors', selectedAuthorId: author.id })
              }
              className="cursor-pointer underline underline-offset-2 hover:opacity-100"
            >
              {author.name}
            </button>
          </p>
          <h1 className="mt-2 font-serif text-2xl font-bold leading-tight [text-wrap:balance] sm:text-3xl">
            Chapter {chapter.number}: {displayedTitle}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 font-mono text-xs opacity-65 tabular-nums">
            <span>
              {chapter.wordCount} words · {chapter.views.toLocaleString('en-US')} views
            </span>
            {isDisplayingTranslation && (
              <span className="rounded bg-indigo-600/15 px-2 py-0.5 font-sans text-[11px] font-semibold text-indigo-600 dark:bg-indigo-400/20 dark:text-indigo-300">
                {t.reader.translatedBadge} (
                {TRANSLATE_LANGUAGES.find((l) => l.code === targetTranslateLang)?.code.toUpperCase()}
                )
              </span>
            )}
          </div>

          {/* Chapter Translation Control Bar */}
          <div className="mt-4 flex flex-col gap-2.5 rounded-xl border border-current/15 bg-current/[0.03] p-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <Languages className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
              <span>{t.reader.translateLabel}</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="chapter-translate-select" className="sr-only">
                {t.reader.translateTo}
              </label>
              <select
                id="chapter-translate-select"
                value={targetTranslateLang}
                disabled={translating}
                onChange={(e) => {
                  const next = e.target.value;
                  setTranslateError('');
                  setManualLangPicked(true);
                  setTargetTranslateLang(next);
                  if (showTranslated && !translationsByLang[next]) {
                    void handleTranslateChapter(next);
                  }
                }}
                className="h-9 rounded-lg border border-current/20 bg-transparent px-2.5 text-xs font-medium focus:border-indigo-500 focus:outline-none disabled:opacity-60"
              >
                {TRANSLATE_LANGUAGES.map((opt) => (
                  <option
                    key={opt.code}
                    value={opt.code}
                    className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100"
                  >
                    {language === 'id' ? opt.labelId : opt.labelEn}
                  </option>
                ))}
              </select>

              {translating ? (
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600/90 px-3.5 text-xs font-semibold text-white">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    {translateProgress && translateProgress.total > 0
                      ? `${t.reader.translatingBtn} (${translateProgress.completed}/${translateProgress.total})`
                      : t.reader.translatingBtn}
                  </span>
                  <button
                    type="button"
                    onClick={handleCancelTranslate}
                    className="inline-flex h-9 cursor-pointer items-center rounded-lg border border-current/20 px-2.5 text-xs font-medium hover:bg-current/5"
                  >
                    {t.reader.cancelTranslate}
                  </button>
                </div>
              ) : translationsByLang[targetTranslateLang] ? (
                <button
                  type="button"
                  onClick={() => setShowTranslated((prev) => !prev)}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {showTranslated ? t.reader.showOriginal : t.reader.showTranslated}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={translating}
                  onClick={() => void handleTranslateChapter()}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  <Languages className="h-3.5 w-3.5" />
                  {t.reader.translateBtn}
                </button>
              )}
            </div>
          </div>

          {translateError && (
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-300/60 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-600 dark:text-rose-400">
              <span>{translateError}</span>
              <button
                type="button"
                onClick={() => void handleTranslateChapter()}
                className="inline-flex cursor-pointer items-center gap-1 rounded border border-rose-400/50 px-2 py-0.5 text-[11px] font-semibold hover:bg-rose-500/10"
              >
                <RotateCcw className="h-3 w-3" />
                {t.reader.retryTranslate}
              </button>
            </div>
          )}
        </header>

        {/* Top of Chapter Ad Slot (Before Chapter Content) */}
        <AdSlotBanner
          slot="chapter_top"
          ads={ads}
          adsEnabled={adsEnabled}
          className="mb-8"
        />

        <div
          className={`space-y-6 leading-[1.82] ${
            fontFamily === 'serif' ? 'font-serif' : 'font-sans'
          }`}
          style={{ fontSize: `${fontSize}px` }}
        >
          {displayedParagraphs.map((para, idx) => (
            <p
              key={idx}
              ref={(el) => {
                paragraphRefs.current[idx] = el;
              }}
              className="tracking-[0.005em]"
            >
              {para}
            </p>
          ))}
        </div>

        {/* Chapter Bottom Ad Slot */}
        <AdSlotBanner
          slot="chapter_bottom"
          ads={ads}
          adsEnabled={adsEnabled}
          className="mt-10"
        />

        {/* Bottom Chapter Navigation */}
        <nav
          aria-label="Chapter navigation"
          className="mt-10 flex items-center justify-between gap-4 border-t border-current/15 pt-6"
        >
          <button
            type="button"
            disabled={prevNum === null}
            onClick={() =>
              prevNum !== null &&
              onNavigate({ view: 'read', slug: novel.slug, chapterNumber: prevNum })
            }
            className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-current/20 px-4 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-35 hover:bg-current/5"
          >
            <ChevronLeft className="h-4 w-4" />
            {t.reader.prevChapter}
          </button>

          <button
            type="button"
            onClick={() => onNavigate({ view: 'novel', slug: novel.slug })}
            className="cursor-pointer text-xs font-medium opacity-75 hover:opacity-100"
          >
            {t.reader.seriesIndex}
          </button>

          <button
            type="button"
            disabled={nextNum === null}
            onClick={() =>
              nextNum !== null &&
              onNavigate({ view: 'read', slug: novel.slug, chapterNumber: nextNum })
            }
            className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-35 hover:bg-indigo-700"
          >
            {t.reader.nextChapter}
            <ChevronRight className="h-4 w-4" />
          </button>
        </nav>

        {/* Chapter Comments Section (Registered User, Author, Admin) */}
        <CommentSection
          targetType="chapter"
          novelId={novel.id}
          chapterId={chapter.id}
          currentUser={currentUser}
          language={language}
          theme={readerTheme === 'dark' ? 'dark' : 'light'}
          onRequireAuth={onRequireAuth}
          readerMode
        />
      </article>
    </div>
  );
}
