import {
  Bookmark,
  Clock,
  Crown,
  Globe,
  Languages,
  Lock,
  LogIn,
  RefreshCw,
  Save,
  Settings,
  Sparkles,
  Trash2,
  User,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { getStrings } from '../i18n';
import type {
  DiceBearStyleId,
  NovelWithMeta,
  ReadingHistoryItem,
  SiteLanguage,
  UserAccount,
} from '../types';
import { api, formatRelativeTime } from '../utils/api';
import { DICEBEAR_STYLES, normalizeDiceBearStyle } from '../utils/avatar';
import { TRANSLATE_LANGUAGES } from '../utils/translateLanguages';
import { AccountAvatar } from './AccountAvatar';
import { CoverArt } from './CoverArt';
import type { AppRoute } from './Navbar';

export type UserAccountTab = 'followed' | 'history' | 'profile';

interface UserAccountViewProps {
  initialTab?: UserAccountTab;
  currentUser: UserAccount | null;
  novels: NovelWithMeta[];
  history: ReadingHistoryItem[];
  language: SiteLanguage;
  onChangeLanguage: (lang: SiteLanguage) => void;
  onNavigate: (route: AppRoute) => void;
  onToggleBookmark: (novelId: string) => void;
  onRemoveHistory: (novelId: string) => void;
  onOpenAuth: (mode?: 'login' | 'register') => void;
  onOpenVipModal: () => void;
  onUserUpdated: (user: UserAccount) => void;
}

export function UserAccountView({
  initialTab = 'followed',
  currentUser,
  novels,
  history,
  language,
  onChangeLanguage,
  onNavigate,
  onToggleBookmark,
  onRemoveHistory,
  onOpenAuth,
  onOpenVipModal,
  onUserUpdated,
}: UserAccountViewProps) {
  const t = getStrings(language);
  const [tab, setTab] = useState<UserAccountTab>(initialTab);

  // Profile Settings form state
  const [name, setName] = useState(currentUser?.name || '');
  const [bio, setBio] = useState(currentUser?.bio || '');
  const [specialty, setSpecialty] = useState(currentUser?.specialty || '');
  const [avatarStyle, setAvatarStyle] = useState<DiceBearStyleId>(() =>
    normalizeDiceBearStyle(currentUser?.avatarStyle, currentUser?.role)
  );
  const [avatarSeed, setAvatarSeed] = useState(
    currentUser?.avatarSeed || currentUser?.id || currentUser?.email || 'katharealm'
  );
  const [preferredTranslateLanguage, setPreferredTranslateLanguage] = useState(
    currentUser?.preferredTranslateLanguage || 'site'
  );
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (currentUser) {
      setName(currentUser.name || '');
      setBio(currentUser.bio || '');
      setSpecialty(currentUser.specialty || '');
      setAvatarStyle(normalizeDiceBearStyle(currentUser.avatarStyle, currentUser.role));
      setAvatarSeed(currentUser.avatarSeed || currentUser.id || currentUser.email || currentUser.name);
      setPreferredTranslateLanguage(currentUser.preferredTranslateLanguage || 'site');
    }
  }, [currentUser]);

  const followedNovels = novels.filter((n) => n.isBookmarked);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!currentUser) return;
    setSaving(true);
    setStatusMsg(null);
    try {
      if (currentUser.role === 'admin') {
        const res = await api.updateAdminPreferences({
          preferredTranslateLanguage,
          avatarStyle,
          avatarSeed: avatarSeed.trim() || 'admin-root',
        });
        onUserUpdated(res.user);
        setStatusMsg({ type: 'success', text: t.account.profileSaved });
      } else {
        const res = await api.updateUserProfile({
          name: name.trim(),
          bio: bio.trim(),
          specialty: currentUser.role === 'author' ? specialty.trim() : undefined,
          avatarStyle,
          avatarSeed: avatarSeed.trim() || currentUser.id,
          preferredTranslateLanguage,
          currentPassword: newPassword.trim() ? currentPassword : undefined,
          newPassword: newPassword.trim() || undefined,
        });
        onUserUpdated(res.user);
        setCurrentPassword('');
        setNewPassword('');
        setStatusMsg({ type: 'success', text: t.account.profileSaved });
      }
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update profile.',
      });
    } finally {
      setSaving(false);
    }
  }

  if (!currentUser) {
    return (
      <main className="mx-auto max-w-[900px] px-4 py-12 sm:px-6 lg:px-8">
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center sm:p-12 dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
            <User className="h-6 w-6" />
          </div>
          <h1 className="mt-4 font-serif text-2xl font-bold text-slate-900 dark:text-white">
            {t.account.loginRequiredTitle}
          </h1>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-600 dark:text-slate-400">
            {t.account.loginRequiredSub}
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg bg-indigo-600 px-5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <LogIn className="h-4 w-4" />
              {t.footer.signIn}
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="inline-flex h-10 cursor-pointer items-center rounded-lg border border-slate-200 bg-white px-5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {t.footer.register}
            </button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-[1060px] px-4 py-8 sm:px-6 lg:px-8">
      {/* User Summary Header */}
      <div className="mb-6 flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-6 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-4">
          <AccountAvatar user={currentUser} size="xl" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-serif text-xl font-bold text-slate-900 sm:text-2xl dark:text-white">
                {currentUser.name}
              </h1>
              {currentUser.isPaidMember && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600 dark:text-amber-400">
                  <Crown className="h-3.5 w-3.5" />
                  VIP
                  {currentUser.vipExpiresAt && (
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      (s/d{' '}
                      {new Date(currentUser.vipExpiresAt).toLocaleDateString(
                        language === 'id' ? 'id-ID' : 'en-US',
                        { day: 'numeric', month: 'short', year: 'numeric' }
                      )}
                      )
                    </span>
                  )}
                </span>
              )}
            </div>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
              {currentUser.email} ·{' '}
              <span className="capitalize font-medium text-slate-700 dark:text-slate-300">
                {currentUser.role === 'author'
                  ? language === 'id'
                    ? 'Penulis'
                    : 'Author'
                  : currentUser.role === 'admin'
                  ? 'Administrator'
                  : language === 'id'
                  ? 'User / Pembaca'
                  : 'Reader'}
              </span>
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenVipModal}
          className={`inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg px-4 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
            currentUser.isPaidMember
              ? 'border border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300'
              : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
          }`}
        >
          <Crown className="h-4 w-4" />
          {currentUser.isPaidMember ? t.nav.vipActive : t.nav.vipMembership}
        </button>
      </div>

      {/* Navigation Tabs */}
      <div className="mb-6 flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
        {(
          [
            {
              id: 'followed',
              label: `${t.account.followedTab} (${followedNovels.length})`,
              icon: Bookmark,
            },
            {
              id: 'history',
              label: `${t.account.historyTab} (${history.length})`,
              icon: Clock,
            },
            {
              id: 'profile',
              label: t.account.profileTab,
              icon: Settings,
            },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg px-4 text-xs font-semibold transition-colors ${
                active
                  ? 'bg-indigo-600 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab 1: Followed Novels */}
      {tab === 'followed' && (
        <div>
          {followedNovels.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-12 text-center dark:border-slate-800 dark:bg-slate-900">
              <Bookmark className="mx-auto h-8 w-8 text-slate-400" />
              <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-200">
                {t.account.emptyFollowed}
              </p>
              <p className="mx-auto mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
                {t.account.emptyFollowedSub}
              </p>
              <button
                type="button"
                onClick={() => onNavigate({ view: 'directory' })}
                className="mt-5 inline-flex h-9 cursor-pointer items-center rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                {t.nav.directory}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {followedNovels.map((novel) => (
                <div
                  key={novel.id}
                  className="flex gap-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                >
                  <button
                    type="button"
                    onClick={() => onNavigate({ view: 'novel', slug: novel.slug })}
                    className="h-28 w-20 shrink-0 cursor-pointer overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800"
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
                      className="cursor-pointer truncate text-left font-serif text-base font-bold text-slate-900 hover:text-indigo-600 dark:text-white dark:hover:text-indigo-400"
                    >
                      {novel.title}
                    </button>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {novel.author.name} · {novel.chapterCount} Ch. · {novel.status}
                    </p>
                    {novel.latestChapters[0] && (
                      <p className="mt-1.5 truncate text-xs text-indigo-600 dark:text-indigo-400">
                        Ch. {novel.latestChapters[0].number}: {novel.latestChapters[0].title}
                      </p>
                    )}

                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onNavigate({ view: 'novel', slug: novel.slug })}
                        className="cursor-pointer rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500"
                      >
                        {t.account.openSeries}
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleBookmark(novel.id)}
                        className="cursor-pointer rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        {t.account.unfollow}
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Reading History */}
      {tab === 'history' && (
        <div>
          {history.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-12 text-center dark:border-slate-800 dark:bg-slate-900">
              <Clock className="mx-auto h-8 w-8 text-slate-400" />
              <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-300">
                {language === 'id'
                  ? 'Belum ada riwayat membaca.'
                  : 'No reading history recorded yet.'}
              </p>
              <button
                type="button"
                onClick={() => onNavigate({ view: 'home' })}
                className="mt-5 inline-flex h-9 cursor-pointer items-center rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white"
              >
                {t.nav.releases}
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
                      <span className="font-mono font-semibold">Ch. {item.chapterNumber}</span> —{' '}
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
                        {item.scrollPercentage}%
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
                      {t.home.resumeCh} {item.chapterNumber}
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveHistory(item.novelId)}
                      aria-label="Remove from reading history"
                      className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Profile Settings */}
      {tab === 'profile' && (
        <form
          onSubmit={handleSaveProfile}
          className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
        >
          {/* DiceBear Avatar Customizer */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3.5">
                <AccountAvatar
                  name={currentUser.name}
                  seed={avatarSeed}
                  style={avatarStyle}
                  role={currentUser.role}
                  size="xl"
                />
                <div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                    <Sparkles className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                    {language === 'id' ? 'Avatar Akun (DiceBear)' : 'Account Avatar (DiceBear)'}
                  </span>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {language === 'id'
                      ? 'Dipakai di profil akun dan semua komentar Anda.'
                      : 'Displayed on your account profile and across your comments.'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  setAvatarSeed(`${currentUser.id}-${Math.random().toString(36).slice(2, 8)}`)
                }
                className="inline-flex h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {language === 'id' ? 'Acak Avatar' : 'Randomize'}
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
              {DICEBEAR_STYLES.map((st) => {
                const selected = avatarStyle === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setAvatarStyle(st.id)}
                    className={`flex cursor-pointer items-center gap-2 rounded-lg border p-2 text-left text-xs font-medium transition-colors ${
                      selected
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-500 dark:bg-indigo-950/50 dark:text-indigo-300'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <AccountAvatar
                      name={st.label}
                      seed={avatarSeed}
                      style={st.id}
                      role={currentUser.role}
                      size="sm"
                    />
                    <span className="truncate">{st.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t.account.displayName}
              </label>
              <input
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={currentUser.role === 'admin'}
                className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t.account.emailLabel}
              </label>
              <input
                type="email"
                value={currentUser.email}
                disabled
                className="h-10 w-full rounded-lg border border-slate-200 bg-slate-100 px-3 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400"
              />
            </div>
          </div>

          {currentUser.role === 'author' && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t.account.specialtyLabel}
              </label>
              <input
                type="text"
                value={specialty}
                onChange={(e) => setSpecialty(e.target.value)}
                placeholder="e.g. Xianxia · Historical Romance"
                className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              {t.account.bioLabel}
            </label>
            <textarea
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              disabled={currentUser.role === 'admin'}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          {/* Site Language Preference */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
              <Globe className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              {t.account.languageLabel}
            </span>
            <div className="flex gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              {(['en', 'id'] as const).map((langOpt) => (
                <button
                  key={langOpt}
                  type="button"
                  onClick={() => onChangeLanguage(langOpt)}
                  className={`cursor-pointer rounded-md px-3 py-1 text-xs font-semibold uppercase ${
                    language === langOpt
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
                  }`}
                >
                  {langOpt === 'en' ? 'English (EN)' : 'Indonesia (ID)'}
                </button>
              ))}
            </div>
          </div>

          {/* Chapter Translation Language Preference */}
          <div className="flex flex-col gap-3 rounded-lg border border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
            <div>
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <Languages className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                {t.account.translateLangLabel}
              </span>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                {t.account.translateLangHint}
              </p>
            </div>
            <select
              value={preferredTranslateLanguage}
              onChange={(e) => setPreferredTranslateLanguage(e.target.value)}
              aria-label={t.account.translateLangLabel}
              className="h-10 min-w-[230px] rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <option value="site">{t.account.followSiteLang}</option>
              {TRANSLATE_LANGUAGES.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {language === 'id' ? opt.labelId : opt.labelEn}
                </option>
              ))}
            </select>
          </div>

          {currentUser.role !== 'admin' && (
            <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2 dark:border-slate-800">
              <div>
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <Lock className="h-3.5 w-3.5" />
                  {t.account.currentPasswordLabel}
                </label>
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t.account.newPasswordLabel}
                </label>
                <input
                  type="password"
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder={t.account.newPasswordPlaceholder}
                  className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
            </div>
          )}

          {statusMsg && (
            <p
              className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                statusMsg.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300'
              }`}
            >
              {statusMsg.text}
            </p>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg bg-indigo-600 px-5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? t.account.savingProfile : t.account.saveProfile}
            </button>
          </div>
        </form>
      )}
    </main>
  );
}
