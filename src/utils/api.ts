import type {
  AdFormat,
  AdItem,
  AdSlotType,
  Author,
  CacheStatus,
  Chapter,
  ChapterSummary,
  CommentItem,
  DashboardStats,
  FullCrawlStatus,
  Novel,
  NovelDetailResponse,
  NovelStatus,
  NovelWithMeta,
  ReaderNotification,
  ReadingHistoryItem,
  ScrapePreviewResult,
  ScraperJob,
  SiteLanguage,
  SiteSettings,
  UserAccount,
  WatchlistCronStatus,
} from '../types';
import {
  clearFrontendCache,
  getCachedEntry,
  setCachedEntry,
  syncServerCacheVersion,
} from './cache';

export interface RecaptchaConfig {
  enabled: boolean;
  misconfigured: boolean;
  siteKey: string;
}

const HISTORY_STORAGE_KEY = 'katharealm_scroll_history_v1';
const THEME_STORAGE_KEY = 'katharealm_theme_v1';
const LANG_STORAGE_KEY = 'katharealm_lang_v1';

// In-memory session tokens & cache scope (never persisted in localStorage/sessionStorage;
// 24-hour persistence across refresh is backed by server-issued HttpOnly cookies)
let userAccessToken: string | null = null;
let adminAccessToken: string | null = null;
let userCacheScope: string | null = null;
let adminCacheScope: string | null = null;

export function setSessionCacheScope(scope: 'user' | 'admin', accountId: string | null): void {
  if (scope === 'admin') {
    adminCacheScope = accountId;
  } else {
    userCacheScope = accountId;
  }
}

export function setUserToken(token: string | null): void {
  userAccessToken = token;
  if (!token) userCacheScope = null;
}

export function getUserToken(): string | null {
  return userAccessToken;
}

export function setAdminToken(token: string | null): void {
  adminAccessToken = token;
  if (!token) adminCacheScope = null;
}

export function getAdminToken(): string | null {
  return adminAccessToken;
}

export function getActiveAccountToken(): string | null {
  return userAccessToken || adminAccessToken;
}

async function request<T>(
  url: string,
  options?: RequestInit & {
    useAdminToken?: boolean;
    preferAnyToken?: boolean;
    useCache?: boolean;
    noCache?: boolean;
    cacheTtlMs?: number;
  }
): Promise<T> {
  const authScope: 'admin' | 'any' | 'user' = options?.useAdminToken
    ? 'admin'
    : options?.preferAnyToken
    ? 'any'
    : 'user';

  const token = options?.useAdminToken
    ? adminAccessToken
    : options?.preferAnyToken
    ? userAccessToken || adminAccessToken
    : userAccessToken;
  const authHeaders: Record<string, string> = token
    ? { Authorization: `Bearer ${token}` }
    : {};

  const method = (options?.method || 'GET').toUpperCase();
  const isDashboardCall = Boolean(options?.useAdminToken || options?.noCache);
  const canUseCache =
    method === 'GET' && Boolean(options?.useCache) && !isDashboardCall;

  const resolvedScopeId = options?.useAdminToken
    ? adminCacheScope || (adminAccessToken ? adminAccessToken.slice(-12) : null)
    : options?.preferAnyToken
    ? userCacheScope ||
      (userAccessToken ? userAccessToken.slice(-12) : null) ||
      adminCacheScope ||
      (adminAccessToken ? adminAccessToken.slice(-12) : null)
    : userCacheScope || (userAccessToken ? userAccessToken.slice(-12) : null);

  const cacheScope = resolvedScopeId ? `auth:${resolvedScopeId}` : 'anon';
  const cacheKey = `${url}::${cacheScope}`;

  if (canUseCache) {
    const cached = getCachedEntry<T>(cacheKey);
    if (cached !== null) {
      return cached;
    }
  }

  const res = await fetch(url, {
    ...options,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      'X-Auth-Scope': authScope,
      ...(isDashboardCall ? { 'X-No-Cache': '1' } : {}),
      ...authHeaders,
      ...(options?.headers || {}),
    },
  });

  const serverVerHeader = res.headers.get('x-cache-version');
  if (serverVerHeader) {
    const parsedVer = Number.parseInt(serverVerHeader, 10);
    if (!Number.isNaN(parsedVer)) {
      syncServerCacheVersion(parsedVer);
    }
  }

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }

  if (canUseCache) {
    setCachedEntry(cacheKey, data as T, options?.cacheTtlMs);
  } else if (
    method !== 'GET' &&
    !url.includes('/reading-history') &&
    !url.includes('/track') &&
    !url.includes('/translate')
  ) {
    clearFrontendCache();
  }

  return data as T;
}

export function getSavedTheme(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
  } catch {
    // ignore storage errors
  }
  return 'light';
}

export function saveThemePreference(theme: 'light' | 'dark'): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // ignore
  }
}

export function getSavedLanguage(fallback: SiteLanguage = 'en'): SiteLanguage {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'en' || saved === 'id') return saved;
  } catch {
    // ignore
  }
  return fallback;
}

export function saveLanguagePreference(lang: SiteLanguage): void {
  try {
    localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    // ignore
  }
}

export function getLocalHistory(): ReadingHistoryItem[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalHistoryItem(item: ReadingHistoryItem): ReadingHistoryItem[] {
  const current = getLocalHistory().filter((h) => h.novelId !== item.novelId);
  const next = [item, ...current];
  try {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function removeLocalHistoryItem(novelId: string): ReadingHistoryItem[] {
  const next = getLocalHistory().filter((h) => h.novelId !== novelId);
  try {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function formatRelativeTime(isoDate: string): string {
  const diffMs = Date.now() - new Date(isoDate).getTime();
  const mins = Math.max(0, Math.floor(diffMs / 60000));
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(isoDate).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

export function formatNumber(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString('en-US');
}

export const api = {
  getSession() {
    return request<{ user: UserAccount | null; adminUser: UserAccount | null }>(
      '/api/auth/session',
      { noCache: true }
    );
  },

  getMe(useAdminToken = false) {
    return request<{ user: UserAccount | null }>('/api/auth/me', {
      useAdminToken,
      noCache: true,
    });
  },

  async logout(scope: 'user' | 'all' = 'user') {
    const res = await request<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
      body: JSON.stringify({ scope }),
    });
    setUserToken(null);
    if (scope === 'all') {
      setAdminToken(null);
    }
    clearFrontendCache(false);
    return res;
  },

  getUserProfile() {
    return request<{ user: UserAccount }>('/api/user/profile');
  },

  updateUserProfile(payload: {
    name?: string;
    bio?: string;
    specialty?: string;
    avatarStyle?: string;
    avatarSeed?: string;
    preferredTranslateLanguage?: string;
    currentPassword?: string;
    newPassword?: string;
  }) {
    return request<{ user: UserAccount }>('/api/user/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  updateAdminPreferences(payload: {
    preferredTranslateLanguage?: string;
    avatarStyle?: string;
    avatarSeed?: string;
  }) {
    return request<{ user: UserAccount }>('/api/admin/preferences', {
      method: 'PATCH',
      useAdminToken: true,
      body: JSON.stringify(payload),
    });
  },

  getRecaptchaConfig() {
    return request<RecaptchaConfig>('/api/recaptcha/config', {
      noCache: true,
    });
  },

  register(payload: {
    name: string;
    email: string;
    password: string;
    role: 'reader' | 'author';
    specialty?: string;
    bio?: string;
    recaptchaToken?: string;
  }) {
    return request<{ user: UserAccount; token: string; message: string }>(
      '/api/auth/register',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  login(payload: { email: string; password: string; recaptchaToken?: string }) {
    return request<{ user: UserAccount; token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getAdminAuthStatus() {
    return request<{
      configured: boolean;
      envConfigured: boolean;
      claimed: boolean;
      authenticated?: boolean;
      user?: UserAccount | null;
    }>('/api/admin/auth/status', {
      useAdminToken: true,
      noCache: true,
    });
  },

  async logoutAdmin() {
    const res = await request<{ ok: boolean }>('/api/admin/auth/logout', {
      method: 'POST',
      useAdminToken: true,
    });
    setAdminToken(null);
    clearFrontendCache(false);
    return res;
  },

  claimAdmin(password: string, recaptchaToken?: string) {
    return request<{ token: string; user: UserAccount }>('/api/admin/auth/claim', {
      method: 'POST',
      body: JSON.stringify({ password, recaptchaToken }),
    });
  },

  loginAdmin(password: string, recaptchaToken?: string) {
    return request<{ token: string; user: UserAccount }>('/api/admin/auth/login', {
      method: 'POST',
      body: JSON.stringify({ password, recaptchaToken }),
    });
  },

  getAdminUsers() {
    return request<{ users: UserAccount[] }>('/api/admin/users', {
      useAdminToken: true,
    });
  },

  createAdminUser(payload: {
    name: string;
    email: string;
    password: string;
    role: 'reader' | 'author';
    status: 'active' | 'pending' | 'rejected';
    specialty?: string;
    bio?: string;
  }) {
    return request<{ user: UserAccount }>('/api/admin/users', {
      method: 'POST',
      useAdminToken: true,
      body: JSON.stringify(payload),
    });
  },

  updateAdminUser(
    id: string,
    payload: {
      name?: string;
      role?: 'reader' | 'author';
      status?: 'active' | 'pending' | 'rejected';
      specialty?: string;
      bio?: string;
      newPassword?: string;
    }
  ) {
    return request<{ user: UserAccount }>(`/api/admin/users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      useAdminToken: true,
      body: JSON.stringify(payload),
    });
  },

  deleteAdminUser(id: string) {
    return request<{ ok: boolean }>(`/api/admin/users/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      useAdminToken: true,
    });
  },

  approveAdminUser(id: string, status: 'active' | 'rejected' | 'pending') {
    return request<{ user: UserAccount }>(
      `/api/admin/users/${encodeURIComponent(id)}/approval`,
      {
        method: 'PATCH',
        useAdminToken: true,
        body: JSON.stringify({ status }),
      }
    );
  },

  toggleAdminUserMembership(
    id: string,
    isPaidMember: boolean,
    options?: {
      durationDays?: number | null;
      vipExpiresAt?: string | null;
      vipPlan?: 'monthly' | 'annual' | 'custom' | 'lifetime';
      extend?: boolean;
    }
  ) {
    return request<{ user: UserAccount }>(
      `/api/admin/users/${encodeURIComponent(id)}/membership`,
      {
        method: 'PATCH',
        useAdminToken: true,
        body: JSON.stringify({ isPaidMember, ...(options || {}) }),
      }
    );
  },

  upgradeMembership(payload: { plan: 'monthly' | 'annual'; paymentMethod: string }) {
    return request<{ user: UserAccount; message: string }>('/api/membership/upgrade', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  uploadAdminAsset(kind: 'logo' | 'favicon', dataUrl: string) {
    return request<{ url: string; settings: SiteSettings }>('/api/admin/upload-asset', {
      method: 'POST',
      useAdminToken: true,
      body: JSON.stringify({ kind, dataUrl }),
    });
  },

  getBootstrap(noCache = false) {
    return request<{
      novels: NovelWithMeta[];
      authors: (Author & {
        novelsCount: number;
        totalChapters: number;
        totalViews: number;
      })[];
      settings: SiteSettings;
      adsEnabled: boolean;
      ads: AdItem[];
    }>('/api/bootstrap', {
      preferAnyToken: true,
      useCache: !noCache,
      noCache,
    });
  },

  getNovels(params?: {
    q?: string;
    genre?: string;
    status?: string;
    sort?: string;
    noCache?: boolean;
  }) {
    const sp = new URLSearchParams();
    if (params?.q) sp.set('q', params.q);
    if (params?.genre && params.genre !== 'all') sp.set('genre', params.genre);
    if (params?.status && params.status !== 'All') sp.set('status', params.status);
    if (params?.sort) sp.set('sort', params.sort);
    const qs = sp.toString();
    return request<{ novels: NovelWithMeta[] }>(`/api/novels${qs ? `?${qs}` : ''}`, {
      preferAnyToken: true,
      useCache: !params?.noCache,
      noCache: params?.noCache,
    });
  },

  getNovelDetail(slug: string, includeDrafts = false) {
    return request<NovelDetailResponse>(
      `/api/novels/${encodeURIComponent(slug)}${includeDrafts ? '?includeDrafts=true' : ''}`,
      {
        preferAnyToken: true,
        useCache: !includeDrafts,
        noCache: includeDrafts,
      }
    );
  },

  uploadNovelCover(
    kind: 'cover' | 'bigCover',
    dataUrl: string,
    useAdminToken = true
  ) {
    return request<{ url: string }>('/api/novels/upload-cover', {
      method: 'POST',
      useAdminToken,
      preferAnyToken: !useAdminToken,
      body: JSON.stringify({ kind, dataUrl }),
    });
  },

  createNovel(
    payload: {
      title: string;
      altTitle?: string;
      authorId?: string;
      synopsis?: string;
      genres?: string[];
      status?: NovelStatus;
      coverUrl: string;
      bigCoverUrl?: string;
      featured?: boolean;
    },
    useAdminToken = false
  ) {
    return request<{ novel: Novel }>('/api/novels', {
      method: 'POST',
      useAdminToken,
      body: JSON.stringify(payload),
    });
  },

  updateNovel(
    id: string,
    payload: Partial<Novel> & { toggleBookmark?: boolean; toggleAutoSync?: boolean },
    useAdminToken = false
  ) {
    return request<{ novel: Novel }>(`/api/novels/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      useAdminToken,
      preferAnyToken: !useAdminToken && Boolean(payload.toggleBookmark || payload.isBookmarked !== undefined),
      body: JSON.stringify(payload),
    });
  },

  deleteNovel(id: string) {
    return request<{ ok: boolean }>(`/api/novels/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      useAdminToken: true,
    });
  },

  getChapter(slug: string, number: number) {
    return request<{
      novel: Novel;
      author: Author;
      chapter: Chapter;
      prevChapterNumber: number | null;
      nextChapterNumber: number | null;
      chapters: ChapterSummary[];
    }>(`/api/novels/${encodeURIComponent(slug)}/chapters/${number}`, {
      useCache: true,
    });
  },

  getChapterById(id: string) {
    return request<{ chapter: Chapter }>(`/api/chapters/${encodeURIComponent(id)}`);
  },

  translateChapter(id: string, targetLanguage: string) {
    return request<{
      translatedTitle: string;
      content: string[];
      targetLanguage: string;
      cached?: boolean;
    }>(`/api/chapters/${encodeURIComponent(id)}/translate`, {
      method: 'POST',
      preferAnyToken: true,
      body: JSON.stringify({ targetLanguage, stream: false }),
    });
  },

  async translateChapterStream(
    id: string,
    targetLanguage: string,
    callbacks: {
      signal?: AbortSignal;
      onMeta?: (info: { totalParagraphs: number; cached: boolean }) => void;
      onPatch?: (patch: {
        translatedTitle?: string;
        items?: Array<{ index: number; text: string }>;
        completed?: number;
        total?: number;
      }) => void;
    }
  ): Promise<{
    translatedTitle: string;
    content: string[];
    targetLanguage: string;
    cached?: boolean;
  }> {
    const token = userAccessToken || adminAccessToken;
    const res = await fetch(`/api/chapters/${encodeURIComponent(id)}/translate`, {
      method: 'POST',
      credentials: 'include',
      signal: callbacks.signal,
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        'X-Auth-Scope': 'any',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ targetLanguage, stream: true }),
    });

    const contentType = res.headers.get('content-type') || '';
    if (!res.ok) {
      let message = `Request failed (${res.status})`;
      try {
        const errJson = (await res.json()) as { error?: string };
        if (errJson?.error) message = errJson.error;
      } catch {
        // Ignore invalid error JSON
      }
      throw new Error(message);
    }

    if (!contentType.includes('application/x-ndjson') || !res.body) {
      return (await res.json()) as {
        translatedTitle: string;
        content: string[];
        targetLanguage: string;
        cached?: boolean;
      };
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let lineBuffer = '';
    let finalResult: {
      translatedTitle: string;
      content: string[];
      targetLanguage: string;
      cached?: boolean;
    } | null = null;

    const handleLine = (line: string) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      const evt = JSON.parse(trimmed) as {
        type: 'meta' | 'patch' | 'done' | 'error';
        totalParagraphs?: number;
        cached?: boolean;
        translatedTitle?: string;
        items?: Array<{ index: number; text: string }>;
        completed?: number;
        total?: number;
        content?: string[];
        targetLanguage?: string;
        error?: string;
      };

      if (evt.type === 'meta') {
        callbacks.onMeta?.({
          totalParagraphs: evt.totalParagraphs || 0,
          cached: Boolean(evt.cached),
        });
      } else if (evt.type === 'patch') {
        callbacks.onPatch?.({
          translatedTitle: evt.translatedTitle,
          items: evt.items,
          completed: evt.completed,
          total: evt.total,
        });
      } else if (evt.type === 'error') {
        throw new Error(evt.error || 'Gagal menerjemahkan chapter.');
      } else if (evt.type === 'done') {
        finalResult = {
          translatedTitle: evt.translatedTitle || '',
          content: Array.isArray(evt.content) ? evt.content : [],
          targetLanguage: evt.targetLanguage || targetLanguage,
          cached: Boolean(evt.cached),
        };
      }
    };

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        lineBuffer += decoder.decode(value, { stream: true });
        let nlIdx = lineBuffer.indexOf('\n');
        while (nlIdx !== -1) {
          const line = lineBuffer.slice(0, nlIdx);
          lineBuffer = lineBuffer.slice(nlIdx + 1);
          handleLine(line);
          nlIdx = lineBuffer.indexOf('\n');
        }
      }
      if (lineBuffer.trim()) {
        handleLine(lineBuffer);
      }
    } finally {
      reader.releaseLock();
    }

    if (!finalResult) {
      throw new Error('Aliran terjemahan terputus sebelum selesai. Silakan coba lagi.');
    }
    return finalResult;
  },

  createChapter(
    novelId: string,
    payload: {
      number?: number;
      title: string;
      content: string;
      status: 'published' | 'draft';
    },
    useAdminToken = false
  ) {
    return request<{ chapter: Chapter; notification: ReaderNotification | null }>(
      `/api/novels/${encodeURIComponent(novelId)}/chapters`,
      {
        method: 'POST',
        useAdminToken,
        body: JSON.stringify(payload),
      }
    );
  },

  updateChapter(
    id: string,
    payload: {
      number?: number;
      title?: string;
      content?: string;
      status?: 'published' | 'draft';
    },
    useAdminToken = false
  ) {
    return request<{ chapter: Chapter; notification: ReaderNotification | null }>(
      `/api/chapters/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        useAdminToken,
        body: JSON.stringify(payload),
      }
    );
  },

  deleteChapter(id: string, useAdminToken = false) {
    return request<{ ok: boolean }>(`/api/chapters/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      useAdminToken,
    });
  },

  getAuthors(noCache = false) {
    return request<{
      authors: (Author & {
        novelsCount: number;
        totalChapters: number;
        totalViews: number;
      })[];
    }>('/api/authors', { useCache: !noCache, noCache });
  },

  getAuthorDetail(id: string) {
    return request<{
      author: Author;
      novels: NovelWithMeta[];
      recentChapters: (ChapterSummary & { novelTitle: string; novelSlug: string })[];
    }>(`/api/authors/${encodeURIComponent(id)}`, { useCache: true });
  },

  updateAuthor(
    id: string,
    payload: {
      toggleFollow?: boolean;
      name?: string;
      bio?: string;
      specialty?: string;
      location?: string;
      releaseSchedule?: string;
      socials?: { website?: string; twitter?: string; kofi?: string };
    },
    useAdminToken = false
  ) {
    return request<{ author: Author }>(`/api/authors/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      useAdminToken,
      body: JSON.stringify(payload),
    });
  },

  postAuthorNote(id: string, payload: { readerName: string; message: string }) {
    return request<{
      note: { id: string; readerName: string; message: string; createdAt: string };
      author: Author;
    }>(`/api/authors/${encodeURIComponent(id)}/notes`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getComments(params: { targetType: 'novel' | 'chapter'; novelId: string; chapterId?: string }) {
    const sp = new URLSearchParams({
      targetType: params.targetType,
      novelId: params.novelId,
    });
    if (params.chapterId) sp.set('chapterId', params.chapterId);
    return request<{ comments: CommentItem[] }>(`/api/comments?${sp.toString()}`);
  },

  postComment(payload: {
    targetType: 'novel' | 'chapter';
    novelId: string;
    chapterId?: string;
    body: string;
    recaptchaToken?: string;
  }) {
    return request<{ comment: CommentItem }>('/api/comments', {
      method: 'POST',
      preferAnyToken: true,
      body: JSON.stringify(payload),
    });
  },

  deleteComment(id: string) {
    return request<{ ok: boolean }>(`/api/comments/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      preferAnyToken: true,
    });
  },

  getNotifications(useAdminToken = false) {
    return request<{
      notifications: ReaderNotification[];
      unreadCount: number;
      requiresAuth?: boolean;
    }>('/api/notifications', {
      useAdminToken,
      preferAnyToken: !useAdminToken,
      noCache: true,
    });
  },

  markAllNotificationsRead(useAdminToken = false) {
    return request<{
      notifications: ReaderNotification[];
      unreadCount: number;
      requiresAuth?: boolean;
    }>('/api/notifications/read-all', {
      method: 'POST',
      useAdminToken,
      preferAnyToken: !useAdminToken,
    });
  },

  markNotificationRead(id: string, useAdminToken = false) {
    return request<{
      notifications: ReaderNotification[];
      unreadCount: number;
      requiresAuth?: boolean;
    }>(`/api/notifications/${encodeURIComponent(id)}/read`, {
      method: 'PATCH',
      useAdminToken,
      preferAnyToken: !useAdminToken,
    });
  },

  getReadingHistory() {
    return request<{ history: ReadingHistoryItem[] }>('/api/reading-history');
  },

  saveReadingHistory(item: ReadingHistoryItem) {
    saveLocalHistoryItem(item);
    return request<{ history: ReadingHistoryItem[] }>('/api/reading-history', {
      method: 'POST',
      body: JSON.stringify(item),
    });
  },

  deleteReadingHistory(novelId: string) {
    removeLocalHistoryItem(novelId);
    return request<{ history: ReadingHistoryItem[] }>(
      `/api/reading-history/${encodeURIComponent(novelId)}`,
      { method: 'DELETE' }
    );
  },

  getScraperJobs() {
    return request<{ jobs: ScraperJob[] }>('/api/scraper/jobs', {
      useAdminToken: true,
    });
  },

  previewScrape(payload: {
    url?: string;
    rawHtml?: string;
    cookieHeader?: string;
    userAgent?: string;
  }) {
    return request<{ preview: ScrapePreviewResult }>('/api/scraper/preview', {
      method: 'POST',
      useAdminToken: true,
      body: JSON.stringify(payload),
    });
  },

  importScrape(payload: {
    url?: string;
    rawHtml?: string;
    rawChapterHtml?: string;
    cookieHeader?: string;
    userAgent?: string;
    maxChapters?: number | null;
    concurrency?: number;
    selectedChapters?: { number: number; title: string; url: string }[];
    previewMeta?: Partial<ScrapePreviewResult>;
    autoSync?: boolean;
  }) {
    return request<{
      novel: Novel;
      importedCount: number;
      failedCount: number;
      job: ScraperJob;
    }>('/api/scraper/import', {
      method: 'POST',
      useAdminToken: true,
      body: JSON.stringify(payload),
    });
  },

  syncNovelSource(
    novelId: string,
    options?: { cookieHeader?: string; userAgent?: string }
  ) {
    return request<{ importedCount: number; durationMs?: number; message?: string }>(
      `/api/scraper/sync/${encodeURIComponent(novelId)}`,
      {
        method: 'POST',
        useAdminToken: true,
        body: options ? JSON.stringify(options) : undefined,
      }
    );
  },

  getFullCrawlStatus() {
    return request<{ crawl: FullCrawlStatus }>('/api/scraper/full-crawl/status', {
      useAdminToken: true,
    });
  },

  startFullCrawl(payload: {
    listingUrl: string;
    startPage: number;
    endPage: number;
    concurrency: number;
    skipExisting: boolean;
    cookieHeader?: string;
    userAgent?: string;
  }) {
    return request<{ crawl: FullCrawlStatus }>('/api/scraper/full-crawl/start', {
      method: 'POST',
      useAdminToken: true,
      body: JSON.stringify(payload),
    });
  },

  stopFullCrawl() {
    return request<{ crawl: FullCrawlStatus }>('/api/scraper/full-crawl/stop', {
      method: 'POST',
      useAdminToken: true,
    });
  },

  getCronStatus() {
    return request<{ cron: WatchlistCronStatus }>('/api/scraper/cron/status', {
      useAdminToken: true,
    });
  },

  runCronNow() {
    return request<{ cron: WatchlistCronStatus }>('/api/scraper/cron/run-now', {
      method: 'POST',
      useAdminToken: true,
    });
  },

  toggleCron(enabled?: boolean) {
    return request<{ cron: WatchlistCronStatus }>('/api/scraper/cron/toggle', {
      method: 'PATCH',
      useAdminToken: true,
      body: JSON.stringify({ enabled }),
    });
  },

  getCacheStatus() {
    return request<{ cache: CacheStatus }>('/api/admin/cache/status', {
      useAdminToken: true,
    });
  },

  async purgeCache() {
    const res = await request<{
      ok: boolean;
      clearedEntries: number;
      cache: CacheStatus;
    }>('/api/admin/cache/purge', {
      method: 'POST',
      useAdminToken: true,
    });
    const frontendCleared = clearFrontendCache(false);
    syncServerCacheVersion(res.cache.cacheVersion);
    return { ...res, frontendCleared };
  },

  getDashboardStats() {
    return request<{ stats: DashboardStats }>('/api/dashboard/stats', {
      useAdminToken: true,
    });
  },

  getSettings(noCache = false) {
    return request<{ settings: SiteSettings }>('/api/settings', {
      useCache: !noCache,
      noCache,
    });
  },

  updateAdminSettings(payload: Partial<SiteSettings>) {
    return request<{ settings: SiteSettings }>('/api/admin/settings', {
      method: 'PATCH',
      useAdminToken: true,
      body: JSON.stringify(payload),
    });
  },

  getPublicAds(noCache = false) {
    return request<{ adsEnabled: boolean; ads: AdItem[] }>('/api/ads', {
      useCache: !noCache,
      noCache,
    });
  },

  trackAdEvent(id: string, type: 'impression' | 'click') {
    return request<{ ok: boolean; impressions: number; clicks: number }>(
      `/api/ads/${encodeURIComponent(id)}/track`,
      {
        method: 'POST',
        body: JSON.stringify({ type }),
      }
    );
  },

  getAdminAds() {
    return request<{ ads: AdItem[]; adsEnabled: boolean }>('/api/admin/ads', {
      useAdminToken: true,
    });
  },

  createAdminAd(payload: {
    name: string;
    slot: AdSlotType;
    adFormat: AdFormat;
    title?: string;
    description?: string;
    ctaLabel?: string;
    targetUrl?: string;
    imageUrl?: string;
    scriptCode?: string;
    active: boolean;
  }) {
    return request<{ ad: AdItem }>('/api/admin/ads', {
      method: 'POST',
      useAdminToken: true,
      body: JSON.stringify(payload),
    });
  },

  updateAdminAd(id: string, payload: Partial<AdItem>) {
    return request<{ ad: AdItem }>(`/api/admin/ads/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      useAdminToken: true,
      body: JSON.stringify(payload),
    });
  },

  deleteAdminAd(id: string) {
    return request<{ ok: boolean }>(`/api/admin/ads/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      useAdminToken: true,
    });
  },
};
