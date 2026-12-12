import { Crown, LogIn, MessageSquare, Send, Smile, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { getStrings } from '../i18n';
import type { CommentItem, SiteLanguage, UserAccount } from '../types';
import { api, formatRelativeTime } from '../utils/api';
import { AccountAvatar } from './AccountAvatar';
import { RecaptchaWidget, type RecaptchaWidgetHandle } from './RecaptchaWidget';

const COMMENT_EMOTICONS = [
  '😀', '😁', '😂', '🤣', '😊', '😍', '🥰',
  '😎', '🤩', '🤔', '😮', '😢', '😭', '😡',
  '😱', '🤯', '👏', '🙏', '❤️', '🔥', '✨',
  '⭐', '💯', '📖', '⚔️', '👑', '🎉', '👍',
];

interface CommentSectionProps {
  targetType: 'novel' | 'chapter';
  novelId: string;
  chapterId?: string;
  currentUser: UserAccount | null;
  language: SiteLanguage;
  theme?: 'light' | 'dark';
  onRequireAuth: (mode?: 'login' | 'register') => void;
  readerMode?: boolean;
}

export function CommentSection({
  targetType,
  novelId,
  chapterId,
  currentUser,
  language,
  theme = 'light',
  onRequireAuth,
  readerMode = false,
}: CommentSectionProps) {
  const t = getStrings(language);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [body, setBody] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [recaptchaToken, setRecaptchaToken] = useState('');
  const [recaptchaEnabled, setRecaptchaEnabled] = useState(false);
  const [recaptchaMisconfigured, setRecaptchaMisconfigured] = useState(false);
  const recaptchaRef = useRef<RecaptchaWidgetHandle | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const emojiContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (
        showEmojiPicker &&
        emojiContainerRef.current &&
        !emojiContainerRef.current.contains(e.target as Node)
      ) {
        setShowEmojiPicker(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [showEmojiPicker]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getComments({ targetType, novelId, chapterId })
      .then((res) => {
        if (!active) return;
        setComments(res.comments);
      })
      .catch(() => {
        if (!active) return;
        setComments([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [targetType, novelId, chapterId]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth('login');
      return;
    }
    if (!body.trim()) return;
    if (recaptchaMisconfigured) {
      setError('Konfigurasi Google reCAPTCHA di server belum lengkap.');
      return;
    }
    if (recaptchaEnabled && !recaptchaToken) {
      setError('Silakan centang verifikasi Google reCAPTCHA terlebih dahulu.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const res = await api.postComment({
        targetType,
        novelId,
        chapterId,
        body: body.trim(),
        recaptchaToken: recaptchaToken || undefined,
      });
      setComments((prev) => [res.comment, ...prev]);
      setBody('');
      recaptchaRef.current?.reset();
    } catch (err) {
      recaptchaRef.current?.reset();
      setError(err instanceof Error ? err.message : 'Failed to post comment.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id: string) {
    try {
      await api.deleteComment(id);
      setComments((prev) => prev.filter((c) => c.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete comment.');
    }
  }

  function roleLabel(role: CommentItem['userRole']) {
    if (role === 'admin') return t.comments.roleAdmin;
    if (role === 'author') return t.comments.roleAuthor;
    return t.comments.roleReader;
  }

  function handleInsertEmoticon(emoji: string) {
    const el = textareaRef.current;
    if (!el) {
      setBody((prev) => `${prev}${emoji}`.slice(0, 1000));
      return;
    }
    const start = el.selectionStart ?? body.length;
    const end = el.selectionEnd ?? body.length;
    const nextValue = `${body.slice(0, start)}${emoji}${body.slice(end)}`.slice(0, 1000);
    setBody(nextValue);
    window.requestAnimationFrame(() => {
      el.focus();
      const caret = Math.min(nextValue.length, start + emoji.length);
      el.setSelectionRange(caret, caret);
    });
  }

  return (
    <section
      aria-label={targetType === 'chapter' ? t.comments.chapterTitle : t.comments.seriesTitle}
      className={
        readerMode
          ? 'mt-10 rounded-xl border border-current/15 bg-current/[0.02] p-5 sm:p-6'
          : 'mt-8 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900'
      }
    >
      <div className="mb-5 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-serif text-lg font-bold">
          <MessageSquare className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          <span>
            {targetType === 'chapter' ? t.comments.chapterTitle : t.comments.seriesTitle}
          </span>
          <span className="font-mono text-xs opacity-60 tabular-nums">({comments.length})</span>
        </h2>
      </div>

      {/* Composer (Only signed-in Reader, Author, or Administrator) */}
      {currentUser ? (
        <form onSubmit={handleSubmit} className="mb-6 space-y-3">
          <div className="flex items-center gap-2.5 text-xs">
            <AccountAvatar user={currentUser} size="sm" />
            <div className="flex items-center gap-2 opacity-85">
              <span className="font-semibold">{currentUser.name}</span>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-indigo-600 dark:text-indigo-400">
                {roleLabel(currentUser.role)}
              </span>
            </div>
          </div>

          <textarea
            ref={textareaRef}
            rows={3}
            required
            minLength={2}
            maxLength={1000}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={t.comments.placeholder}
            className={
              readerMode
                ? 'w-full rounded-lg border border-current/20 bg-transparent p-3 text-sm focus:border-indigo-500 focus:outline-none'
                : 'w-full rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100'
            }
          />

          <RecaptchaWidget
            ref={recaptchaRef}
            theme={theme}
            onTokenChange={setRecaptchaToken}
            onConfigLoaded={(cfg) => {
              setRecaptchaEnabled(cfg.enabled);
              setRecaptchaMisconfigured(cfg.misconfigured);
            }}
          />

          {error && (
            <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>
          )}

          <div className="flex items-center justify-between gap-3">
            <div ref={emojiContainerRef} className="relative">
              <button
                type="button"
                onClick={() => setShowEmojiPicker((v) => !v)}
                aria-expanded={showEmojiPicker}
                aria-label={t.comments.emojiTitle}
                className={
                  readerMode
                    ? 'inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-current/20 px-3 text-xs font-medium hover:bg-current/5'
                    : 'inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                }
              >
                <Smile className="h-4 w-4 text-amber-500" />
                <span>{t.comments.emojiBtn}</span>
              </button>

              {showEmojiPicker && (
                <div
                  role="dialog"
                  aria-label={t.comments.emojiTitle}
                  className="absolute bottom-11 left-0 z-30 w-64 rounded-xl border border-slate-200 bg-white p-2.5 shadow-lg dark:border-slate-700 dark:bg-slate-900"
                >
                  <p className="mb-1.5 px-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {t.comments.emojiTitle}
                  </p>
                  <div className="grid grid-cols-7 gap-1">
                    {COMMENT_EMOTICONS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => handleInsertEmoticon(emoji)}
                        className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-base transition-transform hover:scale-110 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting || body.trim().length < 2}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              {submitting ? t.comments.submitting : t.comments.submit}
            </button>
          </div>
        </form>
      ) : (
        <div
          className={
            readerMode
              ? 'mb-6 flex flex-col items-start justify-between gap-3 rounded-lg border border-current/15 p-4 sm:flex-row sm:items-center'
              : 'mb-6 flex flex-col items-start justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-800/50'
          }
        >
          <p className="text-xs leading-relaxed opacity-80">{t.comments.loginPrompt}</p>
          <button
            type="button"
            onClick={() => onRequireAuth('login')}
            className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <LogIn className="h-3.5 w-3.5" />
            {t.comments.loginBtn}
          </button>
        </div>
      )}

      {/* Comments List */}
      {loading ? (
        <div className="space-y-3">
          <div className="h-16 w-full rounded-lg skeleton-shimmer" />
          <div className="h-16 w-full rounded-lg skeleton-shimmer" />
        </div>
      ) : comments.length === 0 ? (
        <p className="py-4 text-center text-xs opacity-65">{t.comments.empty}</p>
      ) : (
        <div className="space-y-3">
          {comments.map((comment) => {
            const canDelete =
              currentUser &&
              (currentUser.role === 'admin' || currentUser.id === comment.userId);
            return (
              <div
                key={comment.id}
                className={
                  readerMode
                    ? 'rounded-lg border border-current/12 p-4'
                    : 'rounded-lg border border-slate-200 p-4 dark:border-slate-800'
                }
              >
                <div className="flex items-start gap-3">
                  <AccountAvatar
                    name={comment.userName}
                    seed={comment.avatarSeed || comment.userId || comment.userName}
                    style={comment.avatarStyle}
                    role={comment.userRole}
                    size="md"
                    className="mt-0.5"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-bold">{comment.userName}</span>
                        <span
                          className={`text-[11px] font-semibold ${
                            comment.userRole === 'admin'
                              ? 'text-rose-600 dark:text-rose-400'
                              : comment.userRole === 'author'
                              ? 'text-indigo-600 dark:text-indigo-400'
                              : 'opacity-70'
                          }`}
                        >
                          {roleLabel(comment.userRole)}
                        </span>
                        {comment.isPaidMember && (
                          <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                            <Crown className="h-3 w-3" />
                            VIP
                          </span>
                        )}
                        <span className="opacity-35">·</span>
                        <span className="font-mono text-[11px] opacity-60 tabular-nums">
                          {formatRelativeTime(comment.createdAt)}
                        </span>
                      </div>

                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => void handleDelete(comment.id)}
                          aria-label={t.comments.deleteLabel}
                          className="cursor-pointer opacity-55 hover:text-rose-600 hover:opacity-100 dark:hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed opacity-90">
                      {comment.body}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
