import 'dotenv/config';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  type AuthenticatedRequest,
  clearSessionCookie,
  extractAdminCookiePayload,
  extractBearerPayload,
  extractUserCookiePayload,
  hasSessionCookies,
  hasValidCsrfProtection,
  hashPassword,
  requireAdmin,
  requireApprovedAuthorOrAdmin,
  requireAuth,
  SESSION_TTL_HOURS,
  SESSION_TTL_SECONDS,
  setSessionCookie,
  signToken,
  verifyPassword,
} from './server/auth.ts';
import {
  buildPaginatedListingUrl,
  parseRawChapterSnapshots,
  parseScraperBundleInput,
  previewTargetNovel,
  sanitizeImageUrl,
  scrapeChaptersBatch,
  scrapeLatestReleaseListingPage,
  validateExternalUrl,
  type ScrapeFetchOptions,
} from './server/scraper.ts';
import {
  deleteAllNovelChapterContents,
  deleteAllNovelTranslations,
  deleteChapterContent,
  deleteChapterTranslations,
  flushPendingDbSave,
  getCachedChapterTranslation,
  getChapterContent,
  getDb,
  getDayKey,
  isVipActive,
  saveChapterContent,
  saveChapterTranslation,
  saveDb,
  saveNovelChaptersBatch,
  scheduleSaveDb,
  slugify,
  type StoredUser,
  toPublicUser,
} from './server/store.ts';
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
  DiceBearStyleId,
  FullCrawlLogItem,
  FullCrawlStatus,
  Novel,
  NovelStatus,
  NovelWithMeta,
  ReaderNotification,
  ReadingHistoryItem,
  SiteSettings,
  WatchlistCronStatus,
} from './src/types.ts';
import {
  ALLOWED_TRANSLATE_PREFERENCE_CODES,
  ALLOWED_TRANSLATE_TARGET_CODES,
  TRANSLATE_LANGUAGES,
} from './src/utils/translateLanguages.ts';

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_PUBLIC_CACHE_ENTRIES = 1000;
const WATCHLIST_CRON_INTERVAL_MS = 12 * 60 * 60 * 1000;

let serverCacheVersion = 1;
let serverCacheHits = 0;
let serverCacheMisses = 0;
let serverCacheLastPurgedAt = new Date().toISOString();
const publicResponseCache = new Map<string, { payload: unknown; expiresAt: number }>();

function invalidateServerCache(recordPurgeTimestamp = false): number {
  const cleared = publicResponseCache.size;
  publicResponseCache.clear();
  serverCacheVersion += 1;
  if (recordPurgeTimestamp) {
    serverCacheLastPurgedAt = new Date().toISOString();
  }
  return cleared;
}

function getServerCacheStatus(): CacheStatus {
  const now = Date.now();
  for (const [k, v] of publicResponseCache.entries()) {
    if (v.expiresAt <= now) {
      publicResponseCache.delete(k);
    }
  }
  return {
    cacheVersion: serverCacheVersion,
    entriesCount: publicResponseCache.size,
    hits: serverCacheHits,
    misses: serverCacheMisses,
    ttlSeconds: Math.round(PUBLIC_CACHE_TTL_MS / 1000),
    lastPurgedAt: serverCacheLastPurgedAt,
  };
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function computeChapterContentHash(title: string, paragraphs: string[]): string {
  return crypto
    .createHash('sha1')
    .update(title)
    .update('\n---\n')
    .update(paragraphs.join('\n'))
    .digest('hex')
    .slice(0, 16);
}

interface TranslateBatchItem {
  index: number;
  text: string;
}

function buildTranslationBatches(paragraphs: string[]): TranslateBatchItem[][] {
  const totalChars = paragraphs.reduce((sum, p) => sum + p.length, 0);
  if (paragraphs.length <= 24 && totalChars <= 4200) {
    return [paragraphs.map((text, index) => ({ index, text }))];
  }

  const batches: TranslateBatchItem[][] = [];
  let current: TranslateBatchItem[] = [];
  let currentChars = 0;

  for (let i = 0; i < paragraphs.length; i++) {
    const text = paragraphs[i];
    const isFirstBatch = batches.length === 0;
    const maxItems = isFirstBatch ? 14 : 24;
    const maxChars = isFirstBatch ? 2200 : 3800;
    if (current.length >= maxItems || (current.length > 0 && currentChars + text.length > maxChars)) {
      batches.push(current);
      current = [];
      currentChars = 0;
    }
    current.push({ index: i, text });
    currentChars += text.length;
  }
  if (current.length > 0) {
    batches.push(current);
  }
  return batches;
}

function classifyGeminiTranslationError(err: unknown): { status: number; message: string; retryable: boolean } {
  const raw = err instanceof Error ? err.message : String(err || '');
  const lower = raw.toLowerCase();

  if (lower.includes('api_key_invalid') || lower.includes('api key not valid') || /\b400\b/.test(raw)) {
    return {
      status: 400,
      message: 'API key Gemini tidak valid. Periksa kembali GEMINI_API_KEY di Settings > Secrets atau .env server.',
      retryable: false,
    };
  }
  if (lower.includes('permission_denied') || /\b403\b/.test(raw)) {
    return {
      status: 403,
      message: 'Akses API Gemini ditolak (403). Periksa izin atau status GEMINI_API_KEY di Settings > Secrets.',
      retryable: false,
    };
  }
  if (lower.includes('generate_content_free_tier_requests') || lower.includes('quota exceeded') || lower.includes('resource_exhausted')) {
    const isDailyExhausted = lower.includes('perday') || lower.includes('daily') || lower.includes('retrydelay') && !lower.includes('perminute');
    return {
      status: 429,
      message: 'Kuota API terjemahan sedang penuh sementara. Coba lagi sebentar lagi atau tingkatkan kuota GEMINI_API_KEY.',
      retryable: !isDailyExhausted,
    };
  }
  if (/\b429\b/.test(raw)) {
    return {
      status: 429,
      message: 'Terlalu banyak permintaan terjemahan sekaligus. Silakan tunggu beberapa detik dan coba lagi.',
      retryable: true,
    };
  }
  if (/\b503\b/.test(raw) || lower.includes('unavailable') || lower.includes('high demand') || /\b500\b/.test(raw) || lower.includes('timeout') || lower.includes('fetch failed')) {
    return {
      status: 503,
      message: 'Server terjemahan sedang padat sementara. Silakan coba lagi dalam beberapa detik.',
      retryable: true,
    };
  }
  return {
    status: 502,
    message: 'Gagal menerjemahkan chapter saat ini. Silakan coba beberapa saat lagi.',
    retryable: true,
  };
}

async function translateBatchStreamed(options: {
  ai: GoogleGenAI;
  targetName: string;
  includeTitle: boolean;
  chapterTitle: string;
  items: TranslateBatchItem[];
  signal?: AbortSignal;
  onTitle?: (translatedTitle: string) => void;
  onParagraph?: (index: number, text: string) => void;
}): Promise<{ translatedTitle?: string; paragraphs: Map<number, string> }> {
  const { ai, targetName, includeTitle, chapterTitle, items, signal, onTitle, onParagraph } = options;
  const prompt =
    (includeTitle ? `[[TITLE]]\n${chapterTitle}\n` : '') +
    items.map((it) => `[[P${it.index}]]\n${it.text}`).join('\n');

  const systemInstruction =
    `You are a professional literary webnovel translator. Translate naturally and fluently into ${targetName}, preserving character names, martial/fantasy terminology, tone, and dialogue formatting. ` +
    `Keep EVERY marker tag (such as ${includeTitle ? '[[TITLE]], ' : ''}[[P0]], [[P1]], etc.) verbatim on its own line immediately before its translated text. Do not merge, skip, or renumber markers. Output ONLY the marker lines and translated text without extra notes.`;

  const maxAttempts = 3;
  let lastError: unknown;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (signal?.aborted) {
      throw new Error('Translation aborted');
    }

    const paragraphs = new Map<number, string>();
    let resolvedTitle: string | undefined;
    let buffer = '';
    let activeTag: { type: 'title' } | { type: 'para'; index: number } | null = null;
    const markerRegex = /\[\[(TITLE|P(\d+))\]\]\s*/g;

    const flushSegment = (tag: { type: 'title' } | { type: 'para'; index: number }, segment: string) => {
      const cleaned = segment.replace(/^\s+|\s+$/g, '');
      if (!cleaned) return;
      if (tag.type === 'title') {
        resolvedTitle = cleaned;
        onTitle?.(cleaned);
      } else {
        paragraphs.set(tag.index, cleaned);
        onParagraph?.(tag.index, cleaned);
      }
    };

    try {
      const stream = await ai.models.generateContentStream({
        model: 'gemini-3.5-flash-lite',
        contents: prompt,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        },
      });

      for await (const chunk of stream) {
        if (signal?.aborted) {
          throw new Error('Translation aborted');
        }
        const text = chunk.text || '';
        if (!text) continue;
        buffer += text;

        // Parse complete markers while retaining trailing partial marker prefix safely
        while (true) {
          markerRegex.lastIndex = 0;
          const match = markerRegex.exec(buffer);
          if (!match) break;

          const before = buffer.slice(0, match.index);
          if (activeTag) {
            flushSegment(activeTag, before);
          }

          if (match[1] === 'TITLE') {
            activeTag = { type: 'title' };
          } else {
            activeTag = { type: 'para', index: Number.parseInt(match[2], 10) };
          }
          buffer = buffer.slice(match.index + match[0].length);
        }
      }

      if (activeTag && buffer.trim()) {
        flushSegment(activeTag, buffer);
      }

      if (paragraphs.size === 0 && items.length > 0) {
        throw new Error('Empty translation marker output');
      }

      return { translatedTitle: resolvedTitle, paragraphs };
    } catch (err) {
      lastError = err;
      if (signal?.aborted) throw err;
      const classified = classifyGeminiTranslationError(err);
      if (!classified.retryable || attempt === maxAttempts - 1) {
        throw err;
      }
      const backoffMs = 550 * Math.pow(2, attempt) + Math.floor(Math.random() * 250);
      await new Promise((resolve) => setTimeout(resolve, backoffMs));
    }
  }

  throw lastError;
}

function sanitizeExternalHttpUrl(raw?: string): string {
  if (!raw || !raw.trim()) return '';
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

const GOOGLE_RECAPTCHA_VERIFY_URL = 'https://www.google.com/recaptcha/api/siteverify';

function getRecaptchaRuntimeConfig(): {
  enabled: boolean;
  misconfigured: boolean;
  siteKey: string;
} {
  const siteKey = (process.env.RECAPTCHA_SITE_KEY || process.env.VITE_RECAPTCHA_SITE_KEY || '').trim();
  const secretKey = (process.env.RECAPTCHA_SECRET_KEY || '').trim();
  const hasSite = siteKey.length > 0;
  const hasSecret = secretKey.length > 0;
  return {
    enabled: hasSite && hasSecret,
    misconfigured: hasSite !== hasSecret,
    siteKey: hasSite && hasSecret ? siteKey : '',
  };
}

async function verifyRecaptchaToken(
  req: express.Request,
  rawToken: unknown
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const siteKey = (process.env.RECAPTCHA_SITE_KEY || process.env.VITE_RECAPTCHA_SITE_KEY || '').trim();
  const secretKey = (process.env.RECAPTCHA_SECRET_KEY || '').trim();

  if (!siteKey && !secretKey) {
    return { ok: true };
  }
  if (!siteKey || !secretKey) {
    return {
      ok: false,
      status: 503,
      error:
        'Konfigurasi Google reCAPTCHA di server belum lengkap. Pastikan RECAPTCHA_SITE_KEY dan RECAPTCHA_SECRET_KEY keduanya sudah diatur.',
    };
  }

  const token = typeof rawToken === 'string' ? rawToken.trim() : '';
  if (token.length < 10 || token.length > 4096) {
    return {
      ok: false,
      status: 400,
      error: 'Silakan selesaikan verifikasi Google reCAPTCHA terlebih dahulu.',
    };
  }

  const formBody = new URLSearchParams();
  formBody.set('secret', secretKey);
  formBody.set('response', token);

  const clientIp = typeof req.ip === 'string' ? req.ip.trim() : '';
  if (clientIp && clientIp.length <= 64) {
    formBody.set('remoteip', clientIp);
  }

  try {
    const verifyRes = await fetch(GOOGLE_RECAPTCHA_VERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: formBody.toString(),
      signal: AbortSignal.timeout(8000),
    });

    if (!verifyRes.ok) {
      return {
        ok: false,
        status: 503,
        error: 'Layanan verifikasi Google reCAPTCHA sedang tidak tersedia. Silakan coba lagi.',
      };
    }

    const payload = (await verifyRes.json()) as { success?: boolean };
    if (payload.success !== true) {
      return {
        ok: false,
        status: 400,
        error: 'Verifikasi Google reCAPTCHA gagal atau sudah kedaluwarsa. Silakan centang ulang.',
      };
    }

    return { ok: true };
  } catch {
    return {
      ok: false,
      status: 503,
      error: 'Gagal menghubungi server verifikasi Google reCAPTCHA. Silakan coba lagi.',
    };
  }
}

function escapeHtmlAttr(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function getBaseUrl(req: express.Request): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && /^https?:\/\//i.test(envUrl)) {
    return envUrl.replace(/\/+$/, '');
  }
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const host = req.get('host') || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

function injectSeoIntoHtml(html: string, settings: SiteSettings): string {
  const fullTitle = escapeHtmlAttr(`${settings.siteTitle} – ${settings.tagline}`);
  const desc = escapeHtmlAttr((settings.metaDescription || '').slice(0, 160));
  const lang = settings.defaultLanguage === 'id' ? 'id' : 'en';

  let out = html.replace(/<html lang="[^"]*">/, `<html lang="${lang}">`);
  out = out.replace(/<title>[\s\S]*?<\/title>/, `<title>${fullTitle}</title>`);
  out = out.replace(
    /<meta\s+name="description"\s+content="[^"]*"\s*\/>/,
    `<meta name="description" content="${desc}" />`
  );
  out = out.replace(
    /<meta\s+property="og:site_name"\s+content="[^"]*"\s*\/>/,
    `<meta property="og:site_name" content="${escapeHtmlAttr(settings.siteTitle)}" />`
  );
  out = out.replace(
    /<meta\s+property="og:title"\s+content="[^"]*"\s*\/>/,
    `<meta property="og:title" content="${fullTitle}" />`
  );
  out = out.replace(
    /<meta\s+property="og:description"\s+content="[^"]*"\s*\/>/,
    `<meta property="og:description" content="${desc}" />`
  );

  const verificationTags: string[] = [];
  if (settings.googleVerification.trim()) {
    verificationTags.push(
      `<meta name="google-site-verification" content="${escapeHtmlAttr(settings.googleVerification.trim())}" />`
    );
  }
  if (settings.bingVerification.trim()) {
    verificationTags.push(
      `<meta name="msvalidate.01" content="${escapeHtmlAttr(settings.bingVerification.trim())}" />`
    );
  }
  if (settings.yandexVerification.trim()) {
    verificationTags.push(
      `<meta name="yandex-verification" content="${escapeHtmlAttr(settings.yandexVerification.trim())}" />`
    );
  }

  if (settings.faviconUrl && settings.faviconUrl.trim()) {
    verificationTags.push(
      `<link rel="icon" href="${escapeHtmlAttr(settings.faviconUrl.trim())}" />`
    );
  }

  if (verificationTags.length > 0) {
    out = out.replace('</head>', `    ${verificationTags.join('\n    ')}\n  </head>`);
  }

  return out;
}

function sanitizeAssetOrImageUrl(raw?: string): string {
  if (!raw || !raw.trim()) return '';
  const trimmed = raw.trim();
  if (/^\/uploads\/[a-zA-Z0-9._-]+$/.test(trimmed)) return trimmed;
  if (/^\/src\/[a-zA-Z0-9/._-]+$/.test(trimmed)) return trimmed;
  return sanitizeImageUrl(trimmed);
}

const ALLOWED_DICEBEAR_STYLE_IDS = new Set<DiceBearStyleId>([
  'adventurer',
  'avataaars',
  'bottts-neutral',
  'fun-emoji',
  'lorelei',
  'micah',
  'notionists',
  'open-peeps',
  'pixel-art',
  'thumbs',
]);

function buildAdminPublicUser(
  db: ReturnType<typeof getDb>,
  id = 'admin-root',
  name = 'Administrator',
  email = 'admin@katharealm.local'
) {
  return {
    id,
    name,
    email,
    role: 'admin' as const,
    status: 'active' as const,
    avatarStyle: (db.adminAvatarStyle || 'bottts-neutral') as DiceBearStyleId,
    avatarSeed: db.adminAvatarSeed || 'admin-root',
    preferredTranslateLanguage: db.adminTranslateLanguage || 'site',
    followedNovelIds: db.adminFollowedNovelIds || [],
    createdAt: new Date().toISOString(),
  };
}

function isRequestFromPaidMember(req: express.Request): boolean {
  const payload = extractBearerPayload(req);
  if (!payload || payload.role === 'admin') return false;
  const db = getDb();
  const user = db.users.find((u) => u.id === payload.sub);
  return isVipActive(user);
}

function getFollowedNovelSetForRequest(req: express.Request): Set<string> {
  const payload = extractBearerPayload(req);
  if (!payload) return new Set();
  const db = getDb();
  if (payload.role === 'admin') {
    return new Set(db.adminFollowedNovelIds || []);
  }
  const user = db.users.find((u) => u.id === payload.sub);
  return new Set(user?.followedNovelIds || []);
}

function toChapterSummary(ch: Chapter): ChapterSummary {
  return {
    id: ch.id,
    novelId: ch.novelId,
    number: ch.number,
    title: ch.title,
    slug: ch.slug,
    wordCount: ch.wordCount,
    status: ch.status,
    publishedAt: ch.publishedAt,
    views: ch.views,
    sourceUrl: ch.sourceUrl,
  };
}

function computePopularStats(novel: Novel): NovelWithMeta['popularStats'] {
  const daily = novel.dailyViews || {};
  const todayKey = getDayKey(0);
  const today = Math.max(0, Number(daily[todayKey] || 0));

  let rawWeek = 0;
  for (let i = 0; i < 7; i++) {
    rawWeek += Math.max(0, Number(daily[getDayKey(i)] || 0));
  }

  let rawMonth = 0;
  for (let i = 0; i < 30; i++) {
    rawMonth += Math.max(0, Number(daily[getDayKey(i)] || 0));
  }

  const week = Math.max(today, rawWeek);
  const month = Math.max(week, rawMonth);
  const all = Math.max(month, novel.views);

  return { today, week, month, all };
}

function createReleaseNotification(
  novel: Novel,
  chapter: Chapter,
  authorName: string,
  type: ReaderNotification['type'] = 'new_chapter',
  customMessage?: string
): ReaderNotification {
  return {
    id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    type,
    novelId: novel.id,
    novelSlug: novel.slug,
    novelTitle: novel.title,
    coverUrl: novel.coverUrl,
    chapterNumber: chapter.number,
    chapterTitle: chapter.title,
    authorName,
    message:
      customMessage ||
      `${authorName} released Chapter ${chapter.number}: ${chapter.title} in ${novel.title}.`,
    createdAt: new Date().toISOString(),
    isRead: false,
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '50mb' }));

  const UPLOADS_DIR = path.resolve(process.cwd(), 'data', 'uploads');
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
  app.use(
    '/uploads',
    express.static(UPLOADS_DIR, {
      maxAge: '1h',
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'public, max-age=3600');
      },
    })
  );

  // Public API response cache & Dashboard/Admin no-store enforcement + Cookie CSRF guard
  app.use('/api', (req, res, next) => {
    res.setHeader('X-Cache-Version', String(serverCacheVersion));

    const isMutating =
      req.method === 'POST' ||
      req.method === 'PUT' ||
      req.method === 'PATCH' ||
      req.method === 'DELETE';
    if (
      isMutating &&
      hasSessionCookies(req) &&
      !req.headers.authorization?.startsWith('Bearer ') &&
      !hasValidCsrfProtection(req)
    ) {
      res.status(403).json({ error: 'Permintaan tidak diizinkan (verifikasi asal request gagal).' });
      return;
    }

    const pathOnly = req.path || '';
    const isDashboardOrPrivate =
      req.method !== 'GET' ||
      pathOnly.startsWith('/admin') ||
      pathOnly.startsWith('/dashboard') ||
      pathOnly.startsWith('/scraper') ||
      pathOnly.startsWith('/auth') ||
      pathOnly.startsWith('/notifications') ||
      pathOnly.startsWith('/reading-history') ||
      pathOnly.startsWith('/user') ||
      req.query.includeDrafts === 'true' ||
      req.headers['x-no-cache'] === '1';

    if (isDashboardOrPrivate) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.setHeader('Pragma', 'no-cache');

      const isNonMutatingPost =
        pathOnly === '/auth/login' ||
        pathOnly === '/auth/register' ||
        pathOnly === '/auth/logout' ||
        pathOnly === '/admin/auth/login' ||
        pathOnly === '/admin/auth/logout' ||
        pathOnly === '/ads/track' ||
        /^\/ads\/[^/]+\/track$/.test(pathOnly) ||
        /^\/chapters\/[^/]+\/translate$/.test(pathOnly) ||
        pathOnly === '/reading-history' ||
        pathOnly.startsWith('/notifications');

      if (req.method !== 'GET' && !isNonMutatingPost) {
        res.on('finish', () => {
          if (res.statusCode >= 200 && res.statusCode < 400) {
            invalidateServerCache(false);
          }
        });
      }
      next();
      return;
    }

    const isPublicCacheable =
      pathOnly === '/bootstrap' ||
      pathOnly === '/novels' ||
      pathOnly.startsWith('/novels/') ||
      pathOnly === '/authors' ||
      pathOnly.startsWith('/authors/') ||
      pathOnly === '/ads' ||
      pathOnly === '/settings';

    if (!isPublicCacheable) {
      next();
      return;
    }

    const caller = extractBearerPayload(req);
    const paidTag = isRequestFromPaidMember(req) ? 'vip' : 'free';
    const cacheKey = `${req.originalUrl}::${caller?.sub || 'anon'}::${paidTag}`;
    const existing = publicResponseCache.get(cacheKey);
    const now = Date.now();
    if (existing && existing.expiresAt > now) {
      serverCacheHits += 1;
      res.setHeader('X-Cache', 'HIT');
      res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
      res.json(existing.payload);
      return;
    }

    serverCacheMisses += 1;
    res.setHeader('X-Cache', 'MISS');
    res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');

    const originalJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      if (res.statusCode >= 200 && res.statusCode < 300) {
        if (publicResponseCache.size >= MAX_PUBLIC_CACHE_ENTRIES) {
          const firstKey = publicResponseCache.keys().next().value;
          if (firstKey) publicResponseCache.delete(firstKey);
        }
        publicResponseCache.set(cacheKey, {
          payload: body,
          expiresAt: Date.now() + PUBLIC_CACHE_TTL_MS,
        });
      }
      return originalJson(body);
    }) as typeof res.json;

    next();
  });

  // Health
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString(), cacheVersion: serverCacheVersion });
  });

  // --- User & Admin Session Hydration (24-hour HttpOnly cookie or Bearer token) ---
  app.get('/api/auth/session', (req, res) => {
    const db = getDb();
    const userPayload = extractUserCookiePayload(req);
    const adminPayload = extractAdminCookiePayload(req);

    const userRecord = userPayload ? db.users.find((u) => u.id === userPayload.sub) : undefined;
    const adminUser = adminPayload
      ? buildAdminPublicUser(db, adminPayload.sub, adminPayload.name, adminPayload.email)
      : null;

    res.json({
      user: userRecord ? toPublicUser(userRecord) : null,
      adminUser,
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    const scope = (req.body as { scope?: string } | undefined)?.scope;
    clearSessionCookie(req, res, 'user');
    if (scope === 'all') {
      clearSessionCookie(req, res, 'admin');
    }
    res.json({ ok: true });
  });

  // --- User Authentication (Reader & Author) ---
  app.get('/api/auth/me', (req, res) => {
    const payload = extractBearerPayload(req);
    if (!payload) {
      res.json({ user: null });
      return;
    }
    if (payload.role === 'admin') {
      const db = getDb();
      res.json({
        user: buildAdminPublicUser(db, payload.sub, payload.name, payload.email),
      });
      return;
    }
    const db = getDb();
    const user = db.users.find((u) => u.id === payload.sub);
    res.json({ user: user ? toPublicUser(user) : null });
  });

  // --- User Profile Settings (Registered Reader / Author) ---
  app.get('/api/user/profile', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    if (req.auth?.role === 'admin') {
      res.json({
        user: buildAdminPublicUser(db, req.auth.sub, req.auth.name, req.auth.email),
      });
      return;
    }
    const user = db.users.find((u) => u.id === req.auth?.sub);
    if (!user) {
      res.status(404).json({ error: 'User account not found.' });
      return;
    }
    res.json({ user: toPublicUser(user) });
  });

  app.patch('/api/user/profile', requireAuth, async (req: AuthenticatedRequest, res) => {
    if (!req.auth || req.auth.role === 'admin') {
      res.status(403).json({ error: 'Pengaturan profil ini khusus akun pembaca atau penulis.' });
      return;
    }
    const db = getDb();
    const user = db.users.find((u) => u.id === req.auth?.sub);
    if (!user) {
      res.status(404).json({ error: 'User account not found.' });
      return;
    }

    const {
      name,
      bio,
      specialty,
      avatarStyle,
      avatarSeed,
      preferredTranslateLanguage,
      currentPassword,
      newPassword,
    } = req.body as {
      name?: string;
      bio?: string;
      specialty?: string;
      avatarStyle?: string;
      avatarSeed?: string;
      preferredTranslateLanguage?: string;
      currentPassword?: string;
      newPassword?: string;
    };

    if (typeof name === 'string') {
      const cleanName = name.trim();
      if (cleanName.length < 2) {
        res.status(400).json({ error: 'Nama tampilan minimal 2 karakter.' });
        return;
      }
      user.name = cleanName.slice(0, 60);
    }

    if (typeof bio === 'string') {
      user.bio = bio.trim().slice(0, 600);
    }

    if (typeof specialty === 'string') {
      user.specialty = specialty.trim().slice(0, 120);
    }

    let avatarUpdated = false;
    if (typeof avatarStyle === 'string') {
      const cleanStyle = avatarStyle.trim() as DiceBearStyleId;
      if (!ALLOWED_DICEBEAR_STYLE_IDS.has(cleanStyle)) {
        res.status(400).json({ error: 'Gaya avatar DiceBear tidak valid.' });
        return;
      }
      user.avatarStyle = cleanStyle;
      avatarUpdated = true;
    }

    if (typeof avatarSeed === 'string') {
      const cleanSeed = avatarSeed.trim().slice(0, 80);
      if (cleanSeed) {
        user.avatarSeed = cleanSeed;
        avatarUpdated = true;
      }
    }

    if (typeof preferredTranslateLanguage === 'string') {
      const cleanLang = preferredTranslateLanguage.trim();
      if (!ALLOWED_TRANSLATE_PREFERENCE_CODES.has(cleanLang)) {
        res.status(400).json({ error: 'Pilihan bahasa terjemahan tidak valid.' });
        return;
      }
      user.preferredTranslateLanguage = cleanLang;
    }

    if (typeof newPassword === 'string' && newPassword.trim().length > 0) {
      if (newPassword.length < 6) {
        res.status(400).json({ error: 'Password baru minimal 6 karakter.' });
        return;
      }
      if (user.passwordHash) {
        const ok = await verifyPassword(String(currentPassword || ''), user.passwordHash);
        if (!ok) {
          res.status(400).json({ error: 'Password saat ini tidak sesuai.' });
          return;
        }
      }
      user.passwordHash = await hashPassword(newPassword);
    }

    // Sync linked public author profile if active author
    if (user.role === 'author' && user.authorId) {
      const author = db.authors.find((a) => a.id === user.authorId);
      if (author) {
        author.name = user.name;
        if (user.bio !== undefined) author.bio = user.bio;
        if (user.specialty !== undefined) author.specialty = user.specialty;
        if (avatarUpdated) {
          author.avatarStyle = user.avatarStyle;
          author.avatarSeed = user.avatarSeed || user.id;
          author.avatarUrl = '';
        }
      }
      db.novels.forEach((n) => {
        if (n.authorId === user.authorId) {
          n.translatorName = user.name;
        }
      });
    }

    saveDb(db);
    res.json({ user: toPublicUser(user) });
  });

  app.get('/api/recaptcha/config', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(getRecaptchaRuntimeConfig());
  });

  app.post('/api/auth/register', async (req, res) => {
    const db = getDb();
    if (!db.settings.allowRegistration) {
      res.status(403).json({
        error: 'Pendaftaran akun baru sedang dinonaktifkan oleh administrator.',
      });
      return;
    }

    const { name, email, password, role, specialty, bio, recaptchaToken } = req.body as {
      name?: string;
      email?: string;
      password?: string;
      role?: 'reader' | 'author';
      specialty?: string;
      bio?: string;
      recaptchaToken?: string;
    };

    const captcha = await verifyRecaptchaToken(req, recaptchaToken);
    if (!captcha.ok) {
      res.status(captcha.status).json({ error: captcha.error });
      return;
    }

    const cleanName = String(name || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const rawPassword = String(password || '');
    const requestedRole = role === 'author' ? 'author' : 'reader';

    if (cleanName.length < 2) {
      res.status(400).json({ error: 'Nama minimal 2 karakter.' });
      return;
    }
    if (!cleanEmail.includes('@') || cleanEmail.length < 5) {
      res.status(400).json({ error: 'Alamat email tidak valid.' });
      return;
    }
    if (rawPassword.length < 6) {
      res.status(400).json({ error: 'Password minimal 6 karakter.' });
      return;
    }
    if (db.users.some((u) => u.email.toLowerCase() === cleanEmail)) {
      res.status(409).json({ error: 'Email sudah terdaftar. Silakan login.' });
      return;
    }

    const passwordHash = await hashPassword(rawPassword);
    // Readers are immediately active; Authors follow requireAuthorApproval setting
    const needsApproval = requestedRole === 'author' && db.settings.requireAuthorApproval;
    const status = needsApproval ? 'pending' : 'active';
    const now = new Date().toISOString();

    let authorId: string | undefined;
    if (requestedRole === 'author' && status === 'active') {
      authorId = `author-${slugify(cleanName)}-${Date.now().toString().slice(-4)}`;
      db.authors.push({
        id: authorId,
        name: cleanName,
        handle: `@${slugify(cleanName).slice(0, 18)}`,
        avatarUrl: '',
        bio: String(bio || '').trim() || 'Independent webnovel writer.',
        specialty: String(specialty || '').trim() || 'Original Fiction',
        location: 'Verified Author',
        releaseSchedule: 'Weekly updates',
        joinedAt: now,
        followersCount: 1,
        isFollowed: false,
        socials: {},
        guestbookNotes: [],
      });
    }

    const newUser: StoredUser = {
      id: `user-${Date.now()}`,
      name: cleanName,
      email: cleanEmail,
      passwordHash,
      role: requestedRole,
      status,
      authorId,
      specialty:
        requestedRole === 'author'
          ? String(specialty || '').trim() || 'Original Fiction'
          : undefined,
      bio:
        requestedRole === 'author'
          ? String(bio || '').trim() || 'Independent webnovel writer.'
          : undefined,
      createdAt: now,
      reviewedAt: status === 'active' ? now : undefined,
    };

    db.users.unshift(newUser);
    saveDb(db);

    const token = signToken(
      {
        sub: newUser.id,
        role: newUser.role,
        status: newUser.status,
        name: newUser.name,
        email: newUser.email,
        authorId: newUser.authorId,
      },
      SESSION_TTL_HOURS
    );

    setSessionCookie(req, res, 'user', token);

    res.status(201).json({
      user: toPublicUser(newUser),
      token,
      expiresInSeconds: SESSION_TTL_SECONDS,
      message:
        requestedRole === 'reader'
          ? 'Akun pembaca berhasil dibuat dan langsung aktif.'
          : status === 'active'
          ? 'Akun penulis berhasil dibuat dan langsung aktif.'
          : 'Pendaftaran penulis diterima. Akun Anda menunggu persetujuan administrator.',
    });
  });

  app.post('/api/auth/login', async (req, res) => {
    const db = getDb();
    const { email, password, recaptchaToken } = req.body as {
      email?: string;
      password?: string;
      recaptchaToken?: string;
    };
    const captcha = await verifyRecaptchaToken(req, recaptchaToken);
    if (!captcha.ok) {
      res.status(captcha.status).json({ error: captcha.error });
      return;
    }
    const cleanEmail = String(email || '').trim().toLowerCase();
    const rawPassword = String(password || '');

    const user = db.users.find((u) => u.email.toLowerCase() === cleanEmail);
    if (!user || !user.passwordHash) {
      res.status(401).json({ error: 'Email atau password salah.' });
      return;
    }

    const valid = await verifyPassword(rawPassword, user.passwordHash);
    if (!valid) {
      res.status(401).json({ error: 'Email atau password salah.' });
      return;
    }

    if (user.status === 'rejected') {
      res.status(403).json({
        error: 'Pengajuan akun penulis Anda ditolak oleh administrator.',
      });
      return;
    }

    const token = signToken(
      {
        sub: user.id,
        role: user.role,
        status: user.status,
        name: user.name,
        email: user.email,
        authorId: user.authorId,
      },
      SESSION_TTL_HOURS
    );

    setSessionCookie(req, res, 'user', token);

    res.json({
      user: toPublicUser(user),
      token,
      expiresInSeconds: SESSION_TTL_SECONDS,
    });
  });

  // --- Administrator (/admin) Setup & Auth ---
  app.get('/api/admin/auth/status', (req, res) => {
    const db = getDb();
    const envConfigured = Boolean(
      process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0
    );
    const claimed = Boolean(db.adminCredentialHash);
    const adminPayload = extractBearerPayload(req, 'admin');
    const adminUser = adminPayload
      ? buildAdminPublicUser(db, adminPayload.sub, adminPayload.name, adminPayload.email)
      : null;

    res.json({
      configured: envConfigured || claimed,
      envConfigured,
      claimed,
      authenticated: Boolean(adminUser),
      user: adminUser,
    });
  });

  app.post('/api/admin/auth/logout', (req, res) => {
    clearSessionCookie(req, res, 'admin');
    res.json({ ok: true });
  });

  app.post('/api/admin/auth/claim', async (req, res) => {
    const db = getDb();
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    if (envPasscode || db.adminCredentialHash) {
      res.status(403).json({
        error: 'Administrator password is already configured. Please sign in.',
      });
      return;
    }

    const { password, recaptchaToken } = req.body as {
      password?: string;
      recaptchaToken?: string;
    };
    const captcha = await verifyRecaptchaToken(req, recaptchaToken);
    if (!captcha.ok) {
      res.status(captcha.status).json({ error: captcha.error });
      return;
    }
    const cleanPass = String(password || '');
    if (cleanPass.length < 6) {
      res.status(400).json({ error: 'Administrator password must be at least 6 characters.' });
      return;
    }

    db.adminCredentialHash = await hashPassword(cleanPass);
    saveDb(db);

    const token = signToken(
      {
        sub: 'admin-root',
        role: 'admin',
        status: 'active',
        name: 'Administrator',
        email: 'admin@katharealm.local',
      },
      SESSION_TTL_HOURS
    );

    setSessionCookie(req, res, 'admin', token);

    res.status(201).json({
      token,
      expiresInSeconds: SESSION_TTL_SECONDS,
      user: buildAdminPublicUser(db),
    });
  });

  app.post('/api/admin/auth/login', async (req, res) => {
    const db = getDb();
    const { password, recaptchaToken } = req.body as {
      password?: string;
      recaptchaToken?: string;
    };
    const captcha = await verifyRecaptchaToken(req, recaptchaToken);
    if (!captcha.ok) {
      res.status(captcha.status).json({ error: captcha.error });
      return;
    }
    const candidate = String(password || '');
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();

    let authorized = false;
    if (envPasscode) {
      const a = Buffer.from(candidate);
      const b = Buffer.from(envPasscode);
      authorized = a.length === b.length && crypto.timingSafeEqual(a, b);
    } else if (db.adminCredentialHash) {
      authorized = await verifyPassword(candidate, db.adminCredentialHash);
    } else {
      res.status(400).json({ error: 'Administrator password has not been initialized yet.' });
      return;
    }

    if (!authorized) {
      res.status(401).json({ error: 'Invalid administrator password.' });
      return;
    }

    const token = signToken(
      {
        sub: 'admin-root',
        role: 'admin',
        status: 'active',
        name: 'Administrator',
        email: 'admin@katharealm.local',
      },
      SESSION_TTL_HOURS
    );

    setSessionCookie(req, res, 'admin', token);

    res.json({
      token,
      expiresInSeconds: SESSION_TTL_SECONDS,
      user: buildAdminPublicUser(db),
    });
  });

  app.patch('/api/admin/preferences', requireAdmin, (req, res) => {
    const db = getDb();
    const { preferredTranslateLanguage, avatarStyle, avatarSeed } = req.body as {
      preferredTranslateLanguage?: string;
      avatarStyle?: string;
      avatarSeed?: string;
    };

    if (typeof preferredTranslateLanguage === 'string') {
      const cleanLang = preferredTranslateLanguage.trim();
      if (!ALLOWED_TRANSLATE_PREFERENCE_CODES.has(cleanLang)) {
        res.status(400).json({ error: 'Pilihan bahasa terjemahan tidak valid.' });
        return;
      }
      db.adminTranslateLanguage = cleanLang;
    }

    if (typeof avatarStyle === 'string') {
      const cleanStyle = avatarStyle.trim() as DiceBearStyleId;
      if (!ALLOWED_DICEBEAR_STYLE_IDS.has(cleanStyle)) {
        res.status(400).json({ error: 'Gaya avatar DiceBear tidak valid.' });
        return;
      }
      db.adminAvatarStyle = cleanStyle;
    }

    if (typeof avatarSeed === 'string') {
      const cleanSeed = avatarSeed.trim().slice(0, 80);
      if (cleanSeed) {
        db.adminAvatarSeed = cleanSeed;
      }
    }

    saveDb(db);
    res.json({
      user: buildAdminPublicUser(db),
    });
  });

  app.get('/api/admin/users', requireAdmin, (_req, res) => {
    const db = getDb();
    res.json({ users: db.users.map(toPublicUser) });
  });

  app.post('/api/admin/users', requireAdmin, async (req, res) => {
    const db = getDb();
    const {
      name,
      email,
      password,
      role,
      status,
      specialty,
      bio,
    } = req.body as {
      name?: string;
      email?: string;
      password?: string;
      role?: 'reader' | 'author';
      status?: 'active' | 'pending' | 'rejected';
      specialty?: string;
      bio?: string;
    };

    const cleanName = String(name || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const rawPassword = String(password || '');
    const targetRole: 'reader' | 'author' = role === 'author' ? 'author' : 'reader';
    const targetStatus: 'active' | 'pending' | 'rejected' =
      status === 'pending' || status === 'rejected' ? status : 'active';

    if (cleanName.length < 2) {
      res.status(400).json({ error: 'Nama minimal 2 karakter.' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ error: 'Format email tidak valid.' });
      return;
    }
    if (rawPassword.length < 6) {
      res.status(400).json({ error: 'Password minimal 6 karakter.' });
      return;
    }
    if (db.users.some((u) => u.email.toLowerCase() === cleanEmail)) {
      res.status(409).json({ error: 'Email sudah terdaftar.' });
      return;
    }

    const passwordHash = await hashPassword(rawPassword);
    const now = new Date().toISOString();
    let authorId: string | undefined;

    if (targetRole === 'author' && targetStatus === 'active') {
      authorId = `author-${slugify(cleanName)}-${Date.now().toString().slice(-4)}`;
      db.authors.push({
        id: authorId,
        name: cleanName,
        handle: `@${slugify(cleanName).slice(0, 18)}`,
        avatarUrl: '',
        bio: (bio || '').trim() || 'Verified author publishing serialized fiction.',
        specialty: (specialty || '').trim() || 'Original Fiction',
        location: 'Verified Author',
        releaseSchedule: 'Weekly updates',
        joinedAt: now,
        followersCount: 1,
        isFollowed: false,
        socials: {},
        guestbookNotes: [],
      });
    }

    const newUser: StoredUser = {
      id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName.slice(0, 80),
      email: cleanEmail.slice(0, 120),
      passwordHash,
      role: targetRole,
      status: targetStatus,
      authorId,
      specialty: targetRole === 'author' ? String(specialty || '').trim().slice(0, 100) : undefined,
      bio: String(bio || '').trim().slice(0, 400) || undefined,
      isPaidMember: false,
      followedNovelIds: [],
      createdAt: now,
      reviewedAt: now,
    };

    db.users.unshift(newUser);
    saveDb(db);
    res.status(201).json({ user: toPublicUser(newUser) });
  });

  app.patch('/api/admin/users/:id', requireAdmin, async (req, res) => {
    const db = getDb();
    const user = db.users.find((u) => u.id === req.params.id);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const {
      name,
      role,
      status,
      specialty,
      bio,
      newPassword,
    } = req.body as {
      name?: string;
      role?: 'reader' | 'author';
      status?: 'active' | 'pending' | 'rejected';
      specialty?: string;
      bio?: string;
      newPassword?: string;
    };

    if (typeof name === 'string') {
      const cleanName = name.trim();
      if (cleanName.length < 2) {
        res.status(400).json({ error: 'Nama minimal 2 karakter.' });
        return;
      }
      user.name = cleanName.slice(0, 80);
    }

    if (role === 'reader' || role === 'author') {
      user.role = role;
    }

    if (status === 'active' || status === 'pending' || status === 'rejected') {
      user.status = status;
      user.reviewedAt = new Date().toISOString();
    }

    if (typeof specialty === 'string') {
      user.specialty = specialty.trim().slice(0, 100) || undefined;
    }
    if (typeof bio === 'string') {
      user.bio = bio.trim().slice(0, 400) || undefined;
    }

    if (typeof newPassword === 'string' && newPassword.length > 0) {
      if (newPassword.length < 6) {
        res.status(400).json({ error: 'Password baru minimal 6 karakter.' });
        return;
      }
      user.passwordHash = await hashPassword(newPassword);
    }

    if (user.role === 'author' && user.status === 'active' && !user.authorId) {
      const authorId = `author-${slugify(user.name)}-${Date.now().toString().slice(-4)}`;
      db.authors.push({
        id: authorId,
        name: user.name,
        handle: `@${slugify(user.name).slice(0, 18)}`,
        avatarUrl: '',
        bio: user.bio || 'Approved creator publishing serialized stories on KathaRealm.',
        specialty: user.specialty || 'Original Fiction',
        location: 'Verified Author',
        releaseSchedule: 'Weekly updates',
        joinedAt: new Date().toISOString(),
        followersCount: 1,
        isFollowed: false,
        socials: {},
        guestbookNotes: [],
      });
      user.authorId = authorId;
    }

    saveDb(db);
    res.json({ user: toPublicUser(user) });
  });

  app.delete('/api/admin/users/:id', requireAdmin, (req, res) => {
    const db = getDb();
    const idx = db.users.findIndex((u) => u.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    db.users.splice(idx, 1);
    saveDb(db);
    res.json({ ok: true });
  });

  app.patch('/api/admin/users/:id/approval', requireAdmin, (req, res) => {
    const db = getDb();
    const user = db.users.find((u) => u.id === req.params.id);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const { status } = req.body as { status?: 'active' | 'rejected' | 'pending' };
    if (status !== 'active' && status !== 'rejected' && status !== 'pending') {
      res.status(400).json({ error: 'Invalid approval status.' });
      return;
    }

    user.status = status;
    user.reviewedAt = new Date().toISOString();

    // When approving an Author, create or link their public Author profile
    if (user.role === 'author' && status === 'active' && !user.authorId) {
      const authorId = `author-${slugify(user.name)}-${Date.now().toString().slice(-4)}`;
      const newAuthor: Author = {
        id: authorId,
        name: user.name,
        handle: `@${slugify(user.name).slice(0, 18)}`,
        avatarUrl: '',
        bio: user.bio || 'Approved creator publishing serialized stories on KathaRealm.',
        specialty: user.specialty || 'Original Fiction',
        location: 'Verified Author',
        releaseSchedule: 'Weekly updates',
        joinedAt: new Date().toISOString(),
        followersCount: 1,
        isFollowed: false,
        socials: {},
        guestbookNotes: [],
      };
      db.authors.push(newAuthor);
      user.authorId = authorId;
    }

    saveDb(db);
    res.json({ user: toPublicUser(user) });
  });

  // Paid Member Upgrade (Self-service for signed-in reader or author)
  app.post('/api/membership/upgrade', requireAuth, (req: AuthenticatedRequest, res) => {
    if (!req.auth || req.auth.role === 'admin') {
      res.status(403).json({ error: 'Use a reader or author account to activate VIP membership.' });
      return;
    }
    const db = getDb();
    const user = db.users.find((u) => u.id === req.auth?.sub);
    if (!user) {
      res.status(404).json({ error: 'User account not found.' });
      return;
    }

    const { plan } = req.body as { plan?: 'monthly' | 'annual' };
    const isAnnual = plan === 'annual';
    const days = isAnnual ? 365 : 30;
    const nowMs = Date.now();
    const currentExpMs =
      user.isPaidMember && user.vipExpiresAt ? new Date(user.vipExpiresAt).getTime() : 0;
    const baseMs = !Number.isNaN(currentExpMs) && currentExpMs > nowMs ? currentExpMs : nowMs;

    user.isPaidMember = true;
    user.paidSince = user.paidSince || new Date(nowMs).toISOString();
    user.vipPlan = isAnnual ? 'annual' : 'monthly';
    user.vipExpiresAt = new Date(baseMs + days * 86_400_000).toISOString();
    saveDb(db);

    res.json({
      user: toPublicUser(user),
      message: 'VIP Ad-Free Membership is now active. All ads and footer scripts are hidden.',
    });
  });

  // Admin VIP management: activate, set/extend duration, lifetime, or revoke VIP
  app.patch('/api/admin/users/:id/membership', requireAdmin, (req, res) => {
    const db = getDb();
    const user = db.users.find((u) => u.id === req.params.id);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const body = req.body as {
      isPaidMember?: boolean;
      durationDays?: number | null;
      vipExpiresAt?: string | null;
      vipPlan?: 'monthly' | 'annual' | 'custom' | 'lifetime';
      extend?: boolean;
    };

    const isPaid = Boolean(body?.isPaidMember);
    if (!isPaid) {
      user.isPaidMember = false;
      user.paidSince = undefined;
      user.vipExpiresAt = undefined;
      user.vipPlan = undefined;
      saveDb(db);
      res.json({ user: toPublicUser(user) });
      return;
    }

    const nowMs = Date.now();
    user.isPaidMember = true;
    user.paidSince = user.paidSince || new Date(nowMs).toISOString();

    if (body.vipPlan === 'lifetime' || body.durationDays === 0 || body.vipExpiresAt === null) {
      user.vipPlan = 'lifetime';
      user.vipExpiresAt = undefined;
    } else if (typeof body.vipExpiresAt === 'string' && body.vipExpiresAt.trim()) {
      const parsedMs = new Date(body.vipExpiresAt).getTime();
      if (Number.isNaN(parsedMs)) {
        res.status(400).json({ error: 'Format tanggal berakhir VIP tidak valid.' });
        return;
      }
      user.vipExpiresAt = new Date(parsedMs).toISOString();
      user.vipPlan = body.vipPlan || 'custom';
    } else {
      const rawDays =
        typeof body.durationDays === 'number' && !Number.isNaN(body.durationDays)
          ? body.durationDays
          : 30;
      const days = Math.min(3650, Math.max(1, Math.round(rawDays)));
      const currentExpMs = user.vipExpiresAt ? new Date(user.vipExpiresAt).getTime() : 0;
      const baseMs =
        body.extend && !Number.isNaN(currentExpMs) && currentExpMs > nowMs ? currentExpMs : nowMs;
      user.vipExpiresAt = new Date(baseMs + days * 86_400_000).toISOString();
      user.vipPlan =
        body.vipPlan || (days === 30 ? 'monthly' : days === 365 ? 'annual' : 'custom');
    }

    saveDb(db);
    res.json({ user: toPublicUser(user) });
  });

  // Admin upload for Logo & Favicon image files
  app.post('/api/admin/upload-asset', requireAdmin, (req, res) => {
    const { kind, dataUrl } = req.body as { kind?: 'logo' | 'favicon'; dataUrl?: string };
    if (kind !== 'logo' && kind !== 'favicon') {
      res.status(400).json({ error: 'Invalid asset kind. Must be logo or favicon.' });
      return;
    }
    if (typeof dataUrl !== 'string' || !dataUrl) {
      res.status(400).json({ error: 'Image file data is required.' });
      return;
    }

    const match = /^data:image\/(png|jpeg|jpg|webp|gif|x-icon|vnd\.microsoft\.icon);base64,([A-Za-z0-9+/=]+)$/.exec(
      dataUrl.trim()
    );
    if (!match) {
      res.status(400).json({
        error: 'Unsupported image format. Please upload PNG, JPG, WEBP, GIF, or ICO.',
      });
      return;
    }

    const rawSubtype = match[1];
    const ext =
      rawSubtype === 'jpeg' || rawSubtype === 'jpg'
        ? 'jpg'
        : rawSubtype === 'x-icon' || rawSubtype === 'vnd.microsoft.icon'
        ? 'ico'
        : rawSubtype;

    const buf = Buffer.from(match[2], 'base64');
    if (buf.length === 0 || buf.length > 2 * 1024 * 1024) {
      res.status(400).json({ error: 'Uploaded image must be between 1 byte and 2 MB.' });
      return;
    }

    const filename = `${kind}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
    const targetPath = path.resolve(UPLOADS_DIR, filename);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid asset path.' });
      return;
    }

    fs.writeFileSync(targetPath, buf);
    const publicUrl = `/uploads/${filename}`;

    const db = getDb();
    if (kind === 'logo') {
      db.settings.logoUrl = publicUrl;
    } else {
      db.settings.faviconUrl = publicUrl;
    }
    saveDb(db);

    res.status(201).json({ url: publicUrl, settings: db.settings });
  });

  // Upload cover / big cover image for novels (Approved Author or Admin)
  app.post('/api/novels/upload-cover', requireApprovedAuthorOrAdmin, (req, res) => {
    const { kind, dataUrl } = req.body as {
      kind?: 'cover' | 'bigCover';
      dataUrl?: string;
    };
    if (kind !== 'cover' && kind !== 'bigCover') {
      res.status(400).json({ error: 'Invalid upload kind. Must be cover or bigCover.' });
      return;
    }
    if (typeof dataUrl !== 'string' || !dataUrl.trim()) {
      res.status(400).json({ error: 'File gambar wajib dipilih.' });
      return;
    }

    const match = /^data:image\/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=]+)$/.exec(
      dataUrl.trim()
    );
    if (!match) {
      res.status(400).json({
        error: 'Format gambar tidak didukung. Gunakan PNG, JPG, WEBP, atau GIF.',
      });
      return;
    }

    const rawSubtype = match[1];
    const ext = rawSubtype === 'jpeg' || rawSubtype === 'jpg' ? 'jpg' : rawSubtype;
    const buf = Buffer.from(match[2], 'base64');
    if (buf.length === 0 || buf.length > 4 * 1024 * 1024) {
      res.status(400).json({ error: 'Ukuran gambar harus antara 1 byte hingga 4 MB.' });
      return;
    }

    const prefix = kind === 'bigCover' ? 'big-cover' : 'cover';
    const filename = `${prefix}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
    const targetPath = path.resolve(UPLOADS_DIR, filename);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid upload path.' });
      return;
    }

    fs.writeFileSync(targetPath, buf);
    res.status(201).json({ url: `/uploads/${filename}` });
  });

  function buildPublishedChapterMap(db: ReturnType<typeof getDb>) {
    const byNovel = new Map<string, Chapter[]>();
    for (const ch of db.chapters) {
      if (ch.status !== 'published') continue;
      const list = byNovel.get(ch.novelId);
      if (list) {
        list.push(ch);
      } else {
        byNovel.set(ch.novelId, [ch]);
      }
    }
    for (const list of byNovel.values()) {
      list.sort((a, b) => b.number - a.number);
    }
    return byNovel;
  }

  function buildEnrichedNovels(db: ReturnType<typeof getDb>, followedSet: Set<string>): NovelWithMeta[] {
    const authorById = new Map(db.authors.map((a) => [a.id, a]));
    const fallbackAuthor = db.authors[0];
    const chaptersByNovel = buildPublishedChapterMap(db);

    return db.novels.map((novel) => {
      const author = authorById.get(novel.authorId) || fallbackAuthor;
      const publishedChapters = chaptersByNovel.get(novel.id) || [];
      return {
        ...novel,
        isBookmarked: followedSet.has(novel.id),
        author,
        chapterCount: publishedChapters.length,
        latestChapters: publishedChapters.slice(0, 2).map(toChapterSummary),
        popularStats: computePopularStats(novel),
      };
    });
  }

  function buildAuthorsWithStats(db: ReturnType<typeof getDb>) {
    const chaptersByNovel = new Map<string, number>();
    for (const ch of db.chapters) {
      if (ch.status === 'published') {
        chaptersByNovel.set(ch.novelId, (chaptersByNovel.get(ch.novelId) || 0) + 1);
      }
    }
    const novelStatsByAuthor = new Map<string, { novelsCount: number; totalChapters: number; totalViews: number }>();
    for (const novel of db.novels) {
      const prev = novelStatsByAuthor.get(novel.authorId) || {
        novelsCount: 0,
        totalChapters: 0,
        totalViews: 0,
      };
      prev.novelsCount += 1;
      prev.totalChapters += chaptersByNovel.get(novel.id) || 0;
      prev.totalViews += novel.views;
      novelStatsByAuthor.set(novel.authorId, prev);
    }
    return db.authors.map((author) => {
      const s = novelStatsByAuthor.get(author.id) || {
        novelsCount: 0,
        totalChapters: 0,
        totalViews: 0,
      };
      return {
        ...author,
        novelsCount: s.novelsCount,
        totalChapters: s.totalChapters,
        totalViews: s.totalViews,
      };
    });
  }

  // Combined bootstrap payload for ultra-fast initial load
  app.get('/api/bootstrap', (req, res) => {
    const db = getDb();
    const followedSet = getFollowedNovelSetForRequest(req);
    const paid = isRequestFromPaidMember(req);
    const novels = buildEnrichedNovels(db, followedSet).sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
    const authors = buildAuthorsWithStats(db);
    const settings = paid ? { ...db.settings, footerCustomScript: '' } : db.settings;
    const adsEnabled = paid ? false : db.settings.adsEnabled;
    const ads = adsEnabled ? db.ads.filter((a) => a.active) : [];
    res.json({ novels, authors, settings, adsEnabled, ads });
  });

  // List novels with author & latest chapters
  app.get('/api/novels', (req, res) => {
    const db = getDb();
    const followedSet = getFollowedNovelSetForRequest(req);
    const q = String(req.query.q || '').trim().toLowerCase();
    const genre = String(req.query.genre || '').trim().toLowerCase();
    const status = String(req.query.status || '').trim();
    const sort = String(req.query.sort || 'updated');

    const enriched = buildEnrichedNovels(db, followedSet);

    const filtered = enriched.filter((item) => {
      if (q) {
        const hay = `${item.title} ${item.altTitle || ''} ${item.author.name} ${item.synopsis} ${item.genres.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (genre && genre !== 'all') {
        const hasGenre = item.genres.some((g) => g.toLowerCase() === genre);
        if (!hasGenre) return false;
      }
      if (status && status !== 'All' && item.status !== status) {
        return false;
      }
      return true;
    });

    if (sort === 'views') {
      filtered.sort((a, b) => b.views - a.views);
    } else if (sort === 'rating') {
      filtered.sort((a, b) => b.rating - a.rating);
    } else {
      filtered.sort(
        (a, b) =>
          new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      );
    }

    res.json({ novels: filtered });
  });

  // Novel detail by slug
  app.get('/api/novels/:slug', (req, res) => {
    const db = getDb();
    const followedSet = getFollowedNovelSetForRequest(req);
    const novel = db.novels.find((n) => n.slug === req.params.slug || n.id === req.params.slug);
    if (!novel) {
      res.status(404).json({ error: 'Novel not found' });
      return;
    }
    const author = db.authors.find((a) => a.id === novel.authorId) || db.authors[0];
    const includeDrafts = req.query.includeDrafts === 'true';
    const chapters = db.chapters
      .filter((c) => c.novelId === novel.id && (includeDrafts || c.status === 'published'))
      .sort((a, b) => a.number - b.number)
      .map(toChapterSummary);

    res.json({
      novel: { ...novel, isBookmarked: followedSet.has(novel.id) },
      author,
      chapters,
    });
  });

  // Create novel (Approved Author or Admin)
  app.post('/api/novels', requireApprovedAuthorOrAdmin, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const {
      title,
      altTitle,
      authorId,
      synopsis,
      genres,
      status,
      coverUrl,
      bigCoverUrl,
      coverAccent,
      featured,
    } = req.body as {
      title?: string;
      altTitle?: string;
      authorId?: string;
      synopsis?: string;
      genres?: string[];
      status?: NovelStatus;
      coverUrl?: string;
      bigCoverUrl?: string;
      coverAccent?: string;
      featured?: boolean;
    };

    if (!title || !title.trim()) {
      res.status(400).json({ error: 'Judul novel wajib diisi.' });
      return;
    }

    if (featured !== undefined && req.auth?.role !== 'admin') {
      res.status(403).json({ error: 'Pengaturan slider hanya tersedia untuk administrator.' });
      return;
    }

    const cleanCoverUrl = sanitizeAssetOrImageUrl(coverUrl);
    if (!cleanCoverUrl) {
      res.status(400).json({ error: 'Cover image wajib diunggah sebelum menambahkan novel baru.' });
      return;
    }

    const cleanBigCoverUrl = sanitizeAssetOrImageUrl(bigCoverUrl) || undefined;

    const baseSlug = slugify(title);
    const uniqueSlug = db.novels.some((n) => n.slug === baseSlug)
      ? `${baseSlug}-${Date.now().toString().slice(-4)}`
      : baseSlug;

    const targetAuthorId =
      req.auth?.role === 'author' && req.auth.authorId ? req.auth.authorId : authorId;
    const author = db.authors.find((a) => a.id === targetAuthorId) || db.authors[0];
    const now = new Date().toISOString();

    const newNovel: Novel = {
      id: `novel-${Date.now()}`,
      slug: uniqueSlug,
      title: title.trim(),
      altTitle: altTitle?.trim() || undefined,
      authorId: author.id,
      translatorName: author.name,
      coverUrl: cleanCoverUrl,
      bigCoverUrl: cleanBigCoverUrl,
      coverAccent: coverAccent || '#3C50E0',
      synopsis:
        synopsis?.trim() ||
        'A serialized webnovel published on KathaRealm.',
      genres:
        Array.isArray(genres) && genres.length > 0
          ? genres.slice(0, 6)
          : ['Fantasy'],
      status: status || 'Ongoing',
      rating: 4.8,
      views: 0,
      followersCount: 1,
      isBookmarked: false,
      featured: req.auth?.role === 'admin' ? Boolean(featured) : false,
      sourceSite: 'Studio Original',
      autoSync: false,
      dailyViews: { [getDayKey(0)]: 1 },
      createdAt: now,
      updatedAt: now,
    };

    db.novels.unshift(newNovel);
    saveDb(db);
    res.status(201).json({ novel: newNovel });
  });

  // Update novel (follow & notify requires registered user; metadata edits require approved author/admin)
  app.patch('/api/novels/:id', (req, res) => {
    const db = getDb();
    const idx = db.novels.findIndex((n) => n.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Novel not found' });
      return;
    }

    const existing = db.novels[idx];
    const body = req.body as Partial<Novel> & {
      toggleBookmark?: boolean;
      toggleAutoSync?: boolean;
      bigCoverUrl?: string | null;
    };
    const auth = extractBearerPayload(req);

    const isMetadataEdit =
      body.title !== undefined ||
      body.altTitle !== undefined ||
      body.authorId !== undefined ||
      body.synopsis !== undefined ||
      body.status !== undefined ||
      body.genres !== undefined ||
      body.coverUrl !== undefined ||
      body.bigCoverUrl !== undefined ||
      body.featured !== undefined ||
      body.toggleAutoSync !== undefined ||
      body.autoSync !== undefined;

    if (isMetadataEdit) {
      if (!auth || (auth.role !== 'admin' && !(auth.role === 'author' && auth.status === 'active'))) {
        res.status(403).json({ error: 'Approved author or administrator access required.' });
        return;
      }
      if (auth.role === 'author' && existing.authorId !== auth.authorId) {
        res.status(403).json({ error: 'You can only edit your own series.' });
        return;
      }
      if (body.featured !== undefined && auth.role !== 'admin') {
        res.status(403).json({ error: 'Pengaturan slider hanya tersedia untuk administrator.' });
        return;
      }
    }

    const isFollowAction = body.toggleBookmark === true || typeof body.isBookmarked === 'boolean';
    let isBookmarkedForCaller = false;
    let followersCount = existing.followersCount;

    if (isFollowAction) {
      if (!auth) {
        res.status(401).json({
          error: 'Follow & Notify hanya untuk user terdaftar. Silakan masuk atau daftar terlebih dahulu.',
        });
        return;
      }
      if (auth.role !== 'admin' && auth.status === 'rejected') {
        res.status(403).json({ error: 'Akun Anda tidak diizinkan melakukan aksi ini.' });
        return;
      }

      if (auth.role === 'admin') {
        const list = new Set(db.adminFollowedNovelIds || []);
        const currentlyFollowing = list.has(existing.id);
        const nextFollowing = body.toggleBookmark ? !currentlyFollowing : Boolean(body.isBookmarked);
        if (nextFollowing && !currentlyFollowing) {
          list.add(existing.id);
          followersCount += 1;
        } else if (!nextFollowing && currentlyFollowing) {
          list.delete(existing.id);
          followersCount = Math.max(0, followersCount - 1);
        }
        db.adminFollowedNovelIds = Array.from(list);
        isBookmarkedForCaller = nextFollowing;
      } else {
        const user = db.users.find((u) => u.id === auth.sub);
        if (!user) {
          res.status(401).json({ error: 'Akun tidak ditemukan.' });
          return;
        }
        const list = new Set(user.followedNovelIds || []);
        const currentlyFollowing = list.has(existing.id);
        const nextFollowing = body.toggleBookmark ? !currentlyFollowing : Boolean(body.isBookmarked);
        if (nextFollowing && !currentlyFollowing) {
          list.add(existing.id);
          followersCount += 1;
        } else if (!nextFollowing && currentlyFollowing) {
          list.delete(existing.id);
          followersCount = Math.max(0, followersCount - 1);
        }
        user.followedNovelIds = Array.from(list);
        isBookmarkedForCaller = nextFollowing;
      }
    } else if (auth) {
      const followedSet = getFollowedNovelSetForRequest(req);
      isBookmarkedForCaller = followedSet.has(existing.id);
    }

    let autoSync = existing.autoSync;
    if (body.toggleAutoSync) {
      autoSync = !existing.autoSync;
    } else if (typeof body.autoSync === 'boolean') {
      autoSync = body.autoSync;
    }

    let nextCoverUrl = existing.coverUrl;
    if (body.coverUrl !== undefined) {
      const cleanCover = sanitizeAssetOrImageUrl(body.coverUrl);
      if (!cleanCover) {
        res.status(400).json({ error: 'Cover image tidak boleh kosong atau format tidak valid.' });
        return;
      }
      nextCoverUrl = cleanCover;
    }

    let nextBigCoverUrl = existing.bigCoverUrl;
    if (body.bigCoverUrl !== undefined) {
      if (!body.bigCoverUrl) {
        nextBigCoverUrl = undefined;
      } else {
        const cleanBig = sanitizeAssetOrImageUrl(body.bigCoverUrl);
        if (!cleanBig) {
          res.status(400).json({ error: 'Format gambar Big Cover tidak valid.' });
          return;
        }
        nextBigCoverUrl = cleanBig;
      }
    }

    let nextAuthorId = existing.authorId;
    let nextTranslatorName = existing.translatorName;
    if (auth?.role === 'admin' && typeof body.authorId === 'string' && body.authorId.trim()) {
      const foundAuthor = db.authors.find((a) => a.id === body.authorId);
      if (foundAuthor) {
        nextAuthorId = foundAuthor.id;
        nextTranslatorName = foundAuthor.name;
      }
    }

    const updated: Novel = {
      ...existing,
      title: typeof body.title === 'string' && body.title.trim() ? body.title.trim() : existing.title,
      altTitle:
        body.altTitle !== undefined
          ? typeof body.altTitle === 'string' && body.altTitle.trim()
            ? body.altTitle.trim()
            : undefined
          : existing.altTitle,
      authorId: nextAuthorId,
      translatorName: nextTranslatorName,
      synopsis: typeof body.synopsis === 'string' ? body.synopsis.trim() : existing.synopsis,
      status: body.status || existing.status,
      genres: Array.isArray(body.genres) && body.genres.length > 0 ? body.genres : existing.genres,
      coverUrl: nextCoverUrl,
      bigCoverUrl: nextBigCoverUrl,
      isBookmarked: existing.isBookmarked,
      followersCount,
      autoSync,
      featured:
        auth?.role === 'admin' && typeof body.featured === 'boolean'
          ? body.featured
          : existing.featured,
      updatedAt: new Date().toISOString(),
    };

    db.novels[idx] = updated;
    saveDb(db);
    res.json({ novel: { ...updated, isBookmarked: isBookmarkedForCaller } });
  });

  // Delete novel (Admin only)
  app.delete('/api/novels/:id', requireAdmin, (req, res) => {
    const db = getDb();
    const idx = db.novels.findIndex((n) => n.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Novel not found' });
      return;
    }
    const [removed] = db.novels.splice(idx, 1);
    db.chapters = db.chapters.filter((c) => c.novelId !== removed.id);
    db.readingHistory = db.readingHistory.filter((h) => h.novelId !== removed.id);
    db.notifications = db.notifications.filter((n) => n.novelId !== removed.id);
    deleteAllNovelChapterContents(removed.id);
    deleteAllNovelTranslations(removed.id);
    saveDb(db);
    res.json({ ok: true });
  });

  // Read specific chapter
  app.get('/api/novels/:slug/chapters/:number', (req, res) => {
    const db = getDb();
    const novel = db.novels.find((n) => n.slug === req.params.slug || n.id === req.params.slug);
    if (!novel) {
      res.status(404).json({ error: 'Novel not found' });
      return;
    }

    const chNum = Number(req.params.number);
    const allPublished = db.chapters
      .filter((c) => c.novelId === novel.id && c.status === 'published')
      .sort((a, b) => a.number - b.number);

    const chIndex = allPublished.findIndex((c) => c.number === chNum);
    if (chIndex === -1) {
      res.status(404).json({ error: 'Chapter not found' });
      return;
    }

    const chapterMeta = allPublished[chIndex];
    // Increment view counts and daily popularity window (debounced async write so reading never stalls)
    chapterMeta.views += 1;
    novel.views += 1;
    const todayKey = getDayKey(0);
    const cutoffKey = getDayKey(35);
    const nextDaily: Record<string, number> = {};
    for (const [k, v] of Object.entries(novel.dailyViews || {})) {
      if (k >= cutoffKey && typeof v === 'number') {
        nextDaily[k] = v;
      }
    }
    nextDaily[todayKey] = (nextDaily[todayKey] || 0) + 1;
    novel.dailyViews = nextDaily;
    scheduleSaveDb(db);

    const content = getChapterContent(novel.id, chapterMeta.id, chapterMeta.content);
    const author = db.authors.find((a) => a.id === novel.authorId) || db.authors[0];
    const prevChapterNumber = chIndex > 0 ? allPublished[chIndex - 1].number : null;
    const nextChapterNumber =
      chIndex < allPublished.length - 1 ? allPublished[chIndex + 1].number : null;

    res.json({
      novel,
      author,
      chapter: { ...chapterMeta, content },
      prevChapterNumber,
      nextChapterNumber,
      chapters: allPublished.map(toChapterSummary),
    });
  });

  // Create chapter (Approved Author for own novel, or Admin)
  app.post('/api/novels/:novelId/chapters', requireApprovedAuthorOrAdmin, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const novel = db.novels.find((n) => n.id === req.params.novelId);
    if (!novel) {
      res.status(404).json({ error: 'Novel not found' });
      return;
    }
    if (req.auth?.role === 'author' && novel.authorId !== req.auth.authorId) {
      res.status(403).json({ error: 'You can only publish chapters to your own novels.' });
      return;
    }

    const { number, title, content, status } = req.body as {
      number?: number;
      title?: string;
      content?: string | string[];
      status?: 'published' | 'draft';
    };

    const existingNums = db.chapters
      .filter((c) => c.novelId === novel.id)
      .map((c) => c.number);
    const nextNum =
      typeof number === 'number' && number > 0
        ? number
        : (existingNums.length > 0 ? Math.max(...existingNums) : 0) + 1;

    const cleanTitle = title?.trim() || `Chapter ${nextNum}`;
    const paragraphs = Array.isArray(content)
      ? content.map((p) => p.trim()).filter(Boolean)
      : String(content || '')
          .split(/\n\s*\n|\n/)
          .map((p) => p.trim())
          .filter(Boolean);

    if (paragraphs.length === 0) {
      res.status(400).json({ error: 'Chapter content cannot be empty.' });
      return;
    }

    const wordCount = paragraphs.join(' ').split(/\s+/).filter(Boolean).length;
    const now = new Date().toISOString();
    const chapterStatus = status === 'draft' ? 'draft' : 'published';

    const chId = `ch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newChapter: Chapter = {
      id: chId,
      novelId: novel.id,
      number: nextNum,
      title: cleanTitle,
      slug: slugify(`chapter-${nextNum}-${cleanTitle}`),
      content: [],
      wordCount,
      status: chapterStatus,
      publishedAt: now,
      views: 0,
    };

    saveChapterContent(novel.id, chId, paragraphs);
    db.chapters.push(newChapter);
    novel.updatedAt = now;

    let notification: ReaderNotification | null = null;
    if (chapterStatus === 'published') {
      const author = db.authors.find((a) => a.id === novel.authorId) || db.authors[0];
      notification = createReleaseNotification(novel, newChapter, author.name);
      db.notifications.unshift(notification);
    }

    saveDb(db);
    res.status(201).json({ chapter: { ...newChapter, content: paragraphs }, notification });
  });

  // Update chapter (Approved Author for own novel, or Admin)
  app.patch('/api/chapters/:id', requireApprovedAuthorOrAdmin, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const idx = db.chapters.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Chapter not found' });
      return;
    }

    const existing = db.chapters[idx];
    const parentNovel = db.novels.find((n) => n.id === existing.novelId);
    if (req.auth?.role === 'author' && parentNovel?.authorId !== req.auth.authorId) {
      res.status(403).json({ error: 'You can only edit chapters in your own novels.' });
      return;
    }
    const body = req.body as {
      number?: number;
      title?: string;
      content?: string | string[];
      status?: 'published' | 'draft';
    };

    const existingContent = getChapterContent(existing.novelId, existing.id, existing.content);
    const paragraphs =
      body.content !== undefined
        ? Array.isArray(body.content)
          ? body.content.map((p) => p.trim()).filter(Boolean)
          : String(body.content)
              .split(/\n\s*\n|\n/)
              .map((p) => p.trim())
              .filter(Boolean)
        : existingContent;

    const wordCount = paragraphs.join(' ').split(/\s+/).filter(Boolean).length;
    const nextStatus = body.status || existing.status;
    const transitionedToPublished =
      existing.status === 'draft' && nextStatus === 'published';
    const now = new Date().toISOString();

    const updated: Chapter = {
      ...existing,
      number:
        typeof body.number === 'number' && body.number > 0
          ? body.number
          : existing.number,
      title: body.title?.trim() || existing.title,
      content: [],
      wordCount,
      status: nextStatus,
      publishedAt: transitionedToPublished ? now : existing.publishedAt,
    };

    if (body.content !== undefined) {
      saveChapterContent(existing.novelId, existing.id, paragraphs);
    }
    if (body.title !== undefined || body.content !== undefined) {
      deleteChapterTranslations(existing.novelId, existing.id);
    }
    db.chapters[idx] = updated;

    const novel = db.novels.find((n) => n.id === existing.novelId);
    let notification: ReaderNotification | null = null;
    if (novel) {
      novel.updatedAt = now;
      if (transitionedToPublished) {
        const author = db.authors.find((a) => a.id === novel.authorId) || db.authors[0];
        notification = createReleaseNotification(novel, updated, author.name);
        db.notifications.unshift(notification);
      }
    }

    saveDb(db);
    res.json({ chapter: { ...updated, content: paragraphs }, notification });
  });

  // Fetch single chapter by ID (for editor)
  app.get('/api/chapters/:id', (req, res) => {
    const db = getDb();
    const chapter = db.chapters.find((c) => c.id === req.params.id);
    if (!chapter) {
      res.status(404).json({ error: 'Chapter not found' });
      return;
    }
    const content = getChapterContent(chapter.novelId, chapter.id, chapter.content);
    res.json({ chapter: { ...chapter, content } });
  });

  // Translate chapter title and paragraphs via fast streamed, chunked Gemini Flash Lite + persistent disk cache
  app.post('/api/chapters/:id/translate', async (req, res) => {
    const db = getDb();
    const chapter = db.chapters.find((c) => c.id === req.params.id);
    if (!chapter) {
      res.status(404).json({ error: 'Chapter tidak ditemukan.' });
      return;
    }
    const chapterParagraphs = getChapterContent(chapter.novelId, chapter.id, chapter.content);

    if (chapter.status !== 'published') {
      const auth = extractBearerPayload(req);
      const parentNovel = db.novels.find((n) => n.id === chapter.novelId);
      const allowed =
        auth &&
        (auth.role === 'admin' ||
          (auth.role === 'author' &&
            auth.status === 'active' &&
            parentNovel?.authorId === auth.authorId));
      if (!allowed) {
        res.status(403).json({ error: 'Chapter draft hanya dapat diterjemahkan oleh penulisnya atau administrator.' });
        return;
      }
    }

    const { targetLanguage, stream: wantsStream } = req.body as {
      targetLanguage?: string;
      stream?: boolean;
    };
    const cleanTarget = String(targetLanguage || '').trim();
    if (!ALLOWED_TRANSLATE_TARGET_CODES.has(cleanTarget)) {
      res.status(400).json({ error: 'Bahasa tujuan terjemahan tidak didukung.' });
      return;
    }

    const contentHash = computeChapterContentHash(chapter.title, chapterParagraphs);
    const cached = getCachedChapterTranslation(
      chapter.novelId,
      chapter.id,
      cleanTarget,
      contentHash
    );
    if (cached) {
      if (wantsStream) {
        res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('X-Accel-Buffering', 'no');
        res.write(
          `${JSON.stringify({
            type: 'done',
            translatedTitle: cached.translatedTitle,
            content: cached.content,
            targetLanguage: cached.targetLanguage,
            cached: true,
          })}\n`
        );
        res.end();
      } else {
        res.json({
          translatedTitle: cached.translatedTitle,
          content: cached.content,
          targetLanguage: cached.targetLanguage,
          cached: true,
        });
      }
      return;
    }

    if (chapterParagraphs.length === 0) {
      res.status(400).json({ error: 'Konten chapter kosong sehingga tidak dapat diterjemahkan.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Layanan terjemahan belum aktif karena GEMINI_API_KEY belum dikonfigurasi di server.',
      });
      return;
    }

    const langMeta = TRANSLATE_LANGUAGES.find((item) => item.code === cleanTarget);
    const targetName = langMeta?.promptName || 'Indonesian';
    const batches = buildTranslationBatches(chapterParagraphs);
    const abortController = new AbortController();
    res.on('close', () => {
      if (!res.writableFinished) {
        abortController.abort();
      }
    });

    const writeNdjson = (payload: Record<string, unknown>) => {
      if (wantsStream && !res.writableEnded) {
        res.write(`${JSON.stringify(payload)}\n`);
      }
    };

    if (wantsStream) {
      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('X-Accel-Buffering', 'no');
      writeNdjson({
        type: 'meta',
        totalParagraphs: chapterParagraphs.length,
        cached: false,
      });
    }

    try {
      let translatedTitle = chapter.title;
      const mergedParagraphs = new Array<string>(chapterParagraphs.length);
      let translatedCount = 0;

      // Batch 0 streams first so title & opening paragraphs display within ~1-2 seconds
      const firstBatch = batches[0];
      const firstResult = await translateBatchStreamed({
        ai,
        targetName,
        includeTitle: true,
        chapterTitle: chapter.title,
        items: firstBatch,
        signal: abortController.signal,
        onTitle: (nextTitle) => {
          translatedTitle = nextTitle;
          writeNdjson({ type: 'patch', translatedTitle: nextTitle });
        },
        onParagraph: (index, text) => {
          mergedParagraphs[index] = text;
          translatedCount++;
          writeNdjson({
            type: 'patch',
            items: [{ index, text }],
            completed: translatedCount,
            total: chapterParagraphs.length,
          });
        },
      });
      if (firstResult.translatedTitle) {
        translatedTitle = firstResult.translatedTitle;
      }

      // Remaining batches execute in waves of 2 concurrent streams to maximize speed without rate spikes
      const remaining = batches.slice(1);
      for (let i = 0; i < remaining.length; i += 2) {
        if (abortController.signal.aborted) break;
        const wave = remaining.slice(i, i + 2);
        await Promise.all(
          wave.map((batch) =>
            translateBatchStreamed({
              ai,
              targetName,
              includeTitle: false,
              chapterTitle: chapter.title,
              items: batch,
              signal: abortController.signal,
              onParagraph: (index, text) => {
                mergedParagraphs[index] = text;
                translatedCount++;
                writeNdjson({
                  type: 'patch',
                  items: [{ index, text }],
                  completed: translatedCount,
                  total: chapterParagraphs.length,
                });
              },
            })
          )
        );
      }

      if (abortController.signal.aborted) {
        if (!res.writableEnded) res.end();
        return;
      }

      // If a rare paragraph index was skipped by the model, repair missing slots cleanly
      const missingIndices: TranslateBatchItem[] = [];
      for (let idx = 0; idx < chapterParagraphs.length; idx++) {
        if (!mergedParagraphs[idx]) {
          missingIndices.push({ index: idx, text: chapterParagraphs[idx] });
        }
      }
      if (missingIndices.length > 0 && missingIndices.length <= 8) {
        try {
          const repaired = await translateBatchStreamed({
            ai,
            targetName,
            includeTitle: false,
            chapterTitle: chapter.title,
            items: missingIndices,
            signal: abortController.signal,
            onParagraph: (index, text) => {
              mergedParagraphs[index] = text;
              translatedCount++;
            },
          });
          for (const [idx, text] of repaired.paragraphs.entries()) {
            mergedParagraphs[idx] = text;
          }
        } catch {
          // Fill remaining un-repaired indices with original text only if repair call failed
        }
      }

      const finalParagraphs = chapterParagraphs.map(
        (orig, idx) => mergedParagraphs[idx] || orig
      );

      // Persist complete translation on disk only if nearly all paragraphs were translated
      if (translatedCount >= Math.max(1, Math.floor(chapterParagraphs.length * 0.85))) {
        saveChapterTranslation(
          chapter.novelId,
          chapter.id,
          cleanTarget,
          contentHash,
          translatedTitle,
          finalParagraphs
        );
      }

      const resultPayload = {
        translatedTitle,
        content: finalParagraphs,
        targetLanguage: cleanTarget,
        cached: false,
      };

      if (wantsStream) {
        writeNdjson({ type: 'done', ...resultPayload });
        res.end();
      } else {
        res.json(resultPayload);
      }
    } catch (err) {
      if (abortController.signal.aborted) {
        if (!res.writableEnded) res.end();
        return;
      }
      const classified = classifyGeminiTranslationError(err);
      console.error('Chapter translate error:', err instanceof Error ? err.message : err);
      if (wantsStream) {
        if (!res.headersSent) {
          res.status(classified.status).json({ error: classified.message });
        } else {
          writeNdjson({
            type: 'error',
            error: classified.message,
            statusCode: classified.status,
          });
          res.end();
        }
      } else {
        res.status(classified.status).json({ error: classified.message });
      }
    }
  });

  // Delete chapter (Approved Author or Admin)
  app.delete('/api/chapters/:id', requireApprovedAuthorOrAdmin, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const idx = db.chapters.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Chapter not found' });
      return;
    }
    const existing = db.chapters[idx];
    const parentNovel = db.novels.find((n) => n.id === existing.novelId);
    if (req.auth?.role === 'author' && parentNovel?.authorId !== req.auth.authorId) {
      res.status(403).json({ error: 'You can only delete chapters in your own novels.' });
      return;
    }
    db.chapters.splice(idx, 1);
    deleteChapterContent(existing.novelId, existing.id);
    deleteChapterTranslations(existing.novelId, existing.id);
    saveDb(db);
    res.json({ ok: true });
  });

  // Authors endpoints
  app.get('/api/authors', (_req, res) => {
    const db = getDb();
    res.json({ authors: buildAuthorsWithStats(db) });
  });

  app.get('/api/authors/:id', (req, res) => {
    const db = getDb();
    const author = db.authors.find((a) => a.id === req.params.id);
    if (!author) {
      res.status(404).json({ error: 'Author not found' });
      return;
    }
    const novels = db.novels
      .filter((n) => n.authorId === author.id)
      .map((novel) => {
        const chs = db.chapters
          .filter((c) => c.novelId === novel.id && c.status === 'published')
          .sort((a, b) => b.number - a.number);
        return {
          ...novel,
          author,
          chapterCount: chs.length,
          latestChapters: chs.slice(0, 2).map(toChapterSummary),
          popularStats: computePopularStats(novel),
        };
      });

    const novelIds = new Set(novels.map((n) => n.id));
    const recentChapters = db.chapters
      .filter((c) => novelIds.has(c.novelId) && c.status === 'published')
      .sort(
        (a, b) =>
          new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()
      )
      .slice(0, 12)
      .map((ch) => {
        const n = novels.find((item) => item.id === ch.novelId);
        return {
          ...toChapterSummary(ch),
          novelTitle: n?.title || '',
          novelSlug: n?.slug || '',
        };
      });

    res.json({ author, novels, recentChapters });
  });

  app.patch('/api/authors/:id', (req, res) => {
    const db = getDb();
    const idx = db.authors.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Author not found' });
      return;
    }
    const existing = db.authors[idx];
    const body = req.body as {
      toggleFollow?: boolean;
      name?: string;
      bio?: string;
      specialty?: string;
      location?: string;
      releaseSchedule?: string;
      socials?: { website?: string; twitter?: string; kofi?: string };
    };

    const isProfileEdit =
      body.name !== undefined ||
      body.bio !== undefined ||
      body.specialty !== undefined ||
      body.location !== undefined ||
      body.releaseSchedule !== undefined ||
      body.socials !== undefined;

    if (isProfileEdit) {
      const auth = extractBearerPayload(req);
      if (
        !auth ||
        (auth.role !== 'admin' &&
          !(auth.role === 'author' && auth.status === 'active' && auth.authorId === existing.id))
      ) {
        res.status(403).json({ error: 'Not authorized to update this author profile.' });
        return;
      }
    }

    let isFollowed = existing.isFollowed;
    let followersCount = existing.followersCount;
    if (body.toggleFollow) {
      isFollowed = !existing.isFollowed;
      followersCount = Math.max(0, followersCount + (isFollowed ? 1 : -1));
    }

    const updated = {
      ...existing,
      name: body.name?.trim() || existing.name,
      bio: body.bio?.trim() || existing.bio,
      specialty: body.specialty?.trim() || existing.specialty,
      location: body.location?.trim() || existing.location,
      releaseSchedule: body.releaseSchedule?.trim() || existing.releaseSchedule,
      socials: body.socials ? { ...existing.socials, ...body.socials } : existing.socials,
      isFollowed,
      followersCount,
    };

    db.authors[idx] = updated;
    saveDb(db);
    res.json({ author: updated });
  });

  app.post('/api/authors/:id/notes', (req, res) => {
    const db = getDb();
    const author = db.authors.find((a) => a.id === req.params.id);
    if (!author) {
      res.status(404).json({ error: 'Author not found' });
      return;
    }
    const { readerName, message } = req.body as {
      readerName?: string;
      message?: string;
    };
    if (!message || !message.trim()) {
      res.status(400).json({ error: 'Message cannot be empty.' });
      return;
    }
    const note = {
      id: `note-${Date.now()}`,
      readerName: readerName?.trim() || 'Reader',
      message: message.trim().slice(0, 400),
      createdAt: new Date().toISOString(),
    };
    author.guestbookNotes = [note, ...(author.guestbookNotes || [])].slice(0, 30);
    saveDb(db);
    res.status(201).json({ note, author });
  });

  // Series & Chapter Comments (Registered User, Author, or Administrator only for posting)
  app.get('/api/comments', (req, res) => {
    const db = getDb();
    const targetType = req.query.targetType === 'chapter' ? 'chapter' : 'novel';
    const novelId = String(req.query.novelId || '').trim();
    const chapterId = String(req.query.chapterId || '').trim();

    const userMap = new Map(db.users.map((u) => [u.id, u]));

    const list = (db.comments || [])
      .filter((c) => {
        if (novelId && c.novelId !== novelId) return false;
        if (c.targetType !== targetType) return false;
        if (targetType === 'chapter' && chapterId && c.chapterId !== chapterId) return false;
        return true;
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((c) => {
        if (c.userRole === 'admin') {
          return {
            ...c,
            avatarStyle: c.avatarStyle || db.adminAvatarStyle || 'bottts-neutral',
            avatarSeed: c.avatarSeed || db.adminAvatarSeed || c.userId || 'admin-root',
          };
        }
        const liveUser = userMap.get(c.userId);
        return {
          ...c,
          avatarStyle:
            liveUser?.avatarStyle ||
            c.avatarStyle ||
            (c.userRole === 'author' ? 'lorelei' : 'adventurer'),
          avatarSeed: liveUser?.avatarSeed || c.avatarSeed || c.userId || c.userName,
        };
      });

    res.json({ comments: list });
  });

  app.post('/api/comments', requireAuth, async (req: AuthenticatedRequest, res) => {
    if (!req.auth) {
      res.status(401).json({ error: 'Silakan masuk terlebih dahulu untuk berkomentar.' });
      return;
    }
    if (req.auth.role !== 'admin' && req.auth.status === 'rejected') {
      res.status(403).json({ error: 'Akun Anda tidak diizinkan mengirim komentar.' });
      return;
    }

    const { targetType, novelId, chapterId, body, recaptchaToken } = req.body as {
      targetType?: 'novel' | 'chapter';
      novelId?: string;
      chapterId?: string;
      body?: string;
      recaptchaToken?: string;
    };

    const captcha = await verifyRecaptchaToken(req, recaptchaToken);
    if (!captcha.ok) {
      res.status(captcha.status).json({ error: captcha.error });
      return;
    }

    const cleanBody = String(body || '').trim();
    if (cleanBody.length < 2) {
      res.status(400).json({ error: 'Komentar minimal 2 karakter.' });
      return;
    }

    const db = getDb();
    const novel = db.novels.find((n) => n.id === novelId);
    if (!novel) {
      res.status(404).json({ error: 'Novel tidak ditemukan.' });
      return;
    }

    const resolvedTarget: 'novel' | 'chapter' = targetType === 'chapter' ? 'chapter' : 'novel';
    let resolvedChapterNum: number | undefined;
    if (resolvedTarget === 'chapter') {
      const ch = db.chapters.find((c) => c.id === chapterId && c.novelId === novel.id);
      if (!ch) {
        res.status(404).json({ error: 'Chapter tidak ditemukan.' });
        return;
      }
      resolvedChapterNum = ch.number;
    }

    const storedUser =
      req.auth.role !== 'admin' ? db.users.find((u) => u.id === req.auth?.sub) : undefined;

    const resolvedAvatarStyle: DiceBearStyleId =
      req.auth.role === 'admin'
        ? db.adminAvatarStyle || 'bottts-neutral'
        : storedUser?.avatarStyle || (req.auth.role === 'author' ? 'lorelei' : 'adventurer');
    const resolvedAvatarSeed =
      req.auth.role === 'admin'
        ? db.adminAvatarSeed || 'admin-root'
        : storedUser?.avatarSeed || storedUser?.id || req.auth.sub || req.auth.name;

    const newComment: CommentItem = {
      id: `comment-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      targetType: resolvedTarget,
      novelId: novel.id,
      chapterId: resolvedTarget === 'chapter' ? chapterId : undefined,
      chapterNumber: resolvedChapterNum,
      userId: req.auth.sub,
      userName: storedUser?.name || req.auth.name || 'User',
      userRole: req.auth.role,
      avatarStyle: resolvedAvatarStyle,
      avatarSeed: resolvedAvatarSeed,
      isPaidMember: isVipActive(storedUser),
      body: cleanBody.slice(0, 1000),
      createdAt: new Date().toISOString(),
    };

    db.comments = [newComment, ...(db.comments || [])];
    saveDb(db);
    res.status(201).json({ comment: newComment });
  });

  app.delete('/api/comments/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    if (!req.auth) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const db = getDb();
    const idx = (db.comments || []).findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Komentar tidak ditemukan.' });
      return;
    }
    const comment = db.comments[idx];
    if (req.auth.role !== 'admin' && comment.userId !== req.auth.sub) {
      res.status(403).json({ error: 'Anda hanya dapat menghapus komentar Anda sendiri.' });
      return;
    }
    db.comments.splice(idx, 1);
    saveDb(db);
    res.json({ ok: true });
  });

  function buildVisibleNotifications(
    req: express.Request,
    db: ReturnType<typeof getDb>
  ): ReaderNotification[] {
    const auth = extractBearerPayload(req);
    if (!auth) return [];

    const followedSet = getFollowedNovelSetForRequest(req);
    if (followedSet.size === 0) return [];

    // Keep ONLY chapter release notifications for novels followed by this user,
    // and deduplicate by novelId so ONLY the latest chapter update per followed novel is displayed.
    const latestByNovel = new Map<string, ReaderNotification>();
    const sorted = [...db.notifications].sort((a, b) => {
      const timeDiff = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      if (timeDiff !== 0) return timeDiff;
      return b.chapterNumber - a.chapterNumber;
    });

    for (const n of sorted) {
      if (!followedSet.has(n.novelId)) continue;
      if (n.type !== 'new_chapter' && n.type !== 'scraper_sync') continue;
      if (!latestByNovel.has(n.novelId)) {
        latestByNovel.set(n.novelId, {
          ...n,
          isRead: Boolean(n.readByUserIds?.includes(auth.sub)),
        });
      }
    }

    return Array.from(latestByNovel.values());
  }

  // Notifications (Registered Users only: strictly latest chapter updates for novels followed by caller)
  app.get('/api/notifications', (req, res) => {
    const auth = extractBearerPayload(req);
    if (!auth) {
      res.json({
        notifications: [],
        unreadCount: 0,
        requiresAuth: true,
      });
      return;
    }

    const db = getDb();
    const visible = buildVisibleNotifications(req, db);
    res.json({
      notifications: visible,
      unreadCount: visible.filter((n) => !n.isRead).length,
      requiresAuth: false,
    });
  });

  app.post('/api/notifications/read-all', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const auth = req.auth!;
    const followedSet = getFollowedNovelSetForRequest(req);

    db.notifications = db.notifications.map((n) => {
      if (!followedSet.has(n.novelId)) return n;
      const readers = new Set(n.readByUserIds || []);
      readers.add(auth.sub);
      return {
        ...n,
        readByUserIds: Array.from(readers),
      };
    });
    saveDb(db);

    const visible = buildVisibleNotifications(req, db);
    res.json({ notifications: visible, unreadCount: 0, requiresAuth: false });
  });

  app.patch('/api/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const auth = req.auth!;
    const followedSet = getFollowedNovelSetForRequest(req);
    const notif = db.notifications.find((n) => n.id === req.params.id);
    if (notif && followedSet.has(notif.novelId)) {
      const readers = new Set(notif.readByUserIds || []);
      readers.add(auth.sub);
      notif.readByUserIds = Array.from(readers);
      saveDb(db);
    }

    const visible = buildVisibleNotifications(req, db);
    res.json({
      notifications: visible,
      unreadCount: visible.filter((n) => !n.isRead).length,
      requiresAuth: false,
    });
  });

  // Scrolling / Reading History
  app.get('/api/reading-history', (_req, res) => {
    const db = getDb();
    const sorted = [...db.readingHistory].sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
    res.json({ history: sorted });
  });

  app.post('/api/reading-history', (req, res) => {
    const db = getDb();
    const item = req.body as ReadingHistoryItem;
    if (!item || !item.novelId || typeof item.chapterNumber !== 'number') {
      res.status(400).json({ error: 'Invalid reading history payload.' });
      return;
    }

    const sanitized: ReadingHistoryItem = {
      novelId: item.novelId,
      novelSlug: item.novelSlug,
      novelTitle: item.novelTitle,
      coverUrl: item.coverUrl || '',
      coverAccent: item.coverAccent || '#3C50E0',
      chapterNumber: item.chapterNumber,
      chapterTitle: item.chapterTitle,
      scrollPercentage: Math.min(100, Math.max(0, Math.round(item.scrollPercentage || 0))),
      scrollY: Math.max(0, Math.round(item.scrollY || 0)),
      lastParagraphIndex: Math.max(0, Math.round(item.lastParagraphIndex || 0)),
      updatedAt: new Date().toISOString(),
    };

    const existingIdx = db.readingHistory.findIndex((h) => h.novelId === sanitized.novelId);
    if (existingIdx >= 0) {
      db.readingHistory[existingIdx] = sanitized;
    } else {
      db.readingHistory.unshift(sanitized);
    }

    db.readingHistory.sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
    saveDb(db);
    res.json({ history: db.readingHistory });
  });

  app.delete('/api/reading-history/:novelId', (req, res) => {
    const db = getDb();
    db.readingHistory = db.readingHistory.filter((h) => h.novelId !== req.params.novelId);
    saveDb(db);
    res.json({ history: db.readingHistory });
  });

  // Scraper routes (Admin only)
  app.get('/api/scraper/jobs', requireAdmin, (_req, res) => {
    const db = getDb();
    res.json({ jobs: db.scraperJobs });
  });

  app.post('/api/scraper/preview', requireAdmin, async (req, res) => {
    const { url, rawHtml, cookieHeader, userAgent } = req.body as {
      url?: string;
      rawHtml?: string;
      cookieHeader?: string;
      userAgent?: string;
    };
    if ((!url || !url.trim()) && (!rawHtml || !rawHtml.trim())) {
      res.status(400).json({ error: 'Masukkan URL target ReadNovelFull / NovelPing / NovelRoll / NovelFull atau paste HTML sumber.' });
      return;
    }
    const fetchOptions: ScrapeFetchOptions | undefined =
      cookieHeader || userAgent
        ? {
            cookieHeader: typeof cookieHeader === 'string' ? cookieHeader : undefined,
            userAgent: typeof userAgent === 'string' ? userAgent : undefined,
          }
        : undefined;
    try {
      const preview = await previewTargetNovel(url || '', rawHtml, fetchOptions);
      res.json({ preview });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal memindai URL target.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/scraper/import', requireAdmin, async (req, res) => {
    const {
      url,
      rawHtml,
      rawChapterHtml,
      cookieHeader,
      userAgent,
      maxChapters,
      concurrency = 10,
      selectedChapters,
      previewMeta,
      autoSync = true,
    } = req.body as {
      url?: string;
      rawHtml?: string;
      rawChapterHtml?: string;
      cookieHeader?: string;
      userAgent?: string;
      maxChapters?: number | null;
      concurrency?: number;
      selectedChapters?: { number: number; title: string; url: string }[];
      previewMeta?: {
        siteName?: string;
        title?: string;
        authorName?: string;
        coverUrl?: string;
        synopsis?: string;
        genres?: string[];
        status?: NovelStatus;
      };
      autoSync?: boolean;
    };

    const db = getDb();
    const startTime = Date.now();
    const fetchOptions: ScrapeFetchOptions | undefined =
      cookieHeader || userAgent
        ? {
            cookieHeader: typeof cookieHeader === 'string' ? cookieHeader : undefined,
            userAgent: typeof userAgent === 'string' ? userAgent : undefined,
          }
        : undefined;

    try {
      const bundle =
        typeof rawHtml === 'string' && rawHtml.trim().startsWith('{')
          ? parseScraperBundleInput(rawHtml, url || '')
          : null;

      const snapshotChapters =
        typeof rawChapterHtml === 'string' && rawChapterHtml.trim().length > 40
          ? parseRawChapterSnapshots(rawChapterHtml)
          : [];

      const applyLimit = <T,>(items: T[]): T[] =>
        typeof maxChapters === 'number' && maxChapters > 0
          ? items.slice(0, Math.floor(maxChapters))
          : items;

      let meta = bundle?.preview || previewMeta;
      let chaptersToFetch = selectedChapters || [];

      if (!meta || (chaptersToFetch.length === 0 && snapshotChapters.length === 0 && !bundle?.bundledChapters.length)) {
        const preview = await previewTargetNovel(url || '', rawHtml, fetchOptions);
        if (preview.blockedByRemote && snapshotChapters.length === 0) {
          res.status(422).json({
            error: preview.diagnosticMessage || 'Situs target memblokir request otomatis.',
            blockedByRemote: true,
          });
          return;
        }
        meta = preview;
        chaptersToFetch = applyLimit(preview.detectedChapters);
      } else {
        chaptersToFetch = applyLimit(chaptersToFetch);
      }

      const safeConcurrency = Math.min(20, Math.max(1, Number(concurrency) || 10));
      let scrapedChapters: { number: number; title: string; paragraphs: string[]; sourceUrl: string }[] = [];
      let failedCount = 0;
      let blockedCount = 0;

      if (bundle && bundle.bundledChapters.length > 0) {
        scrapedChapters = applyLimit(bundle.bundledChapters);
      } else if (snapshotChapters.length > 0) {
        scrapedChapters = applyLimit(snapshotChapters);
      } else if (chaptersToFetch.length > 0) {
        const batchResult = await scrapeChaptersBatch(chaptersToFetch, safeConcurrency, fetchOptions);
        scrapedChapters = batchResult.scraped;
        failedCount = batchResult.failedCount;
        blockedCount = batchResult.blockedCount;
      }

      const totalDurationMs = Math.max(1, Date.now() - startTime);
      const chaptersPerSec = Number(
        ((scrapedChapters.length / totalDurationMs) * 1000).toFixed(1)
      );

      const resolvedStatus: NovelStatus = meta.status || 'Ongoing';
      // Completed novels are saved to DB only (not added to watchlist); Ongoing novels enter watchlist + DB
      const shouldWatch =
        resolvedStatus === 'Ongoing' && autoSync !== false;

      // Find or create author
      const targetAuthorName = meta.authorName?.trim() || 'Imported Author';
      let author = db.authors.find(
        (a) => a.name.toLowerCase() === targetAuthorName.toLowerCase()
      );
      if (!author) {
        author = {
          id: `author-${Date.now()}`,
          name: targetAuthorName,
          handle: `@${slugify(targetAuthorName).slice(0, 18)}`,
          avatarUrl: '',
          bio: `Imported creator profile synced from ${meta.siteName || 'external webnovel source'}.`,
          specialty: (meta.genres || ['Fantasy']).slice(0, 2).join(' · '),
          location: 'Remote Source',
          releaseSchedule: 'Auto-Synced via Scraper',
          joinedAt: new Date().toISOString(),
          followersCount: 120,
          isFollowed: false,
          socials: {},
          guestbookNotes: [],
        };
        db.authors.push(author);
      }

      const novelTitle = meta.title?.trim() || 'Scraped Webnovel';
      const baseSlug = slugify(novelTitle);
      let novel = db.novels.find(
        (n) => n.slug === baseSlug || (url && n.sourceUrl === url.trim())
      );

      const now = new Date().toISOString();
      if (!novel) {
        novel = {
          id: `novel-${Date.now()}`,
          slug: db.novels.some((n) => n.slug === baseSlug)
            ? `${baseSlug}-${Date.now().toString().slice(-4)}`
            : baseSlug,
          title: novelTitle,
          authorId: author.id,
          translatorName: author.name,
          coverUrl: sanitizeImageUrl(meta.coverUrl),
          coverAccent: '#1E3A8A',
          synopsis:
            meta.synopsis ||
            `Imported automatically from ${meta.siteName || 'source URL'}.`,
          genres:
            meta.genres && meta.genres.length > 0 ? meta.genres : ['Fantasy'],
          status: resolvedStatus,
          rating: 4.7,
          views: 1,
          followersCount: 1,
          isBookmarked: true,
          featured: false,
          sourceSite: meta.siteName || 'External Source',
          sourceUrl: url?.trim() || undefined,
          autoSync: shouldWatch,
          lastScrapedAt: now,
          dailyViews: { [getDayKey(0)]: 1 },
          createdAt: now,
          updatedAt: now,
        };
        db.novels.unshift(novel);
      } else {
        novel.status = resolvedStatus;
        novel.lastScrapedAt = now;
        novel.updatedAt = now;
        novel.autoSync = shouldWatch;
      }

      const importedList: Chapter[] = [];
      const shardEntries: { chapterId: string; content: string[] }[] = [];
      const existingNumsForNovel = new Set(
        db.chapters.filter((existing) => existing.novelId === novel.id).map((c) => c.number)
      );
      for (const ch of scrapedChapters) {
        if (existingNumsForNovel.has(ch.number)) continue;
        existingNumsForNovel.add(ch.number);
        const chId = `ch-${Date.now()}-${ch.number}-${Math.random().toString(36).slice(2, 5)}`;
        const newCh: Chapter = {
          id: chId,
          novelId: novel.id,
          number: ch.number,
          title: ch.title,
          slug: slugify(`chapter-${ch.number}-${ch.title}`),
          content: [],
          wordCount: ch.paragraphs.join(' ').split(/\s+/).filter(Boolean).length,
          status: 'published',
          publishedAt: now,
          views: 0,
          sourceUrl: ch.sourceUrl,
        };
        shardEntries.push({ chapterId: chId, content: ch.paragraphs });
        db.chapters.push(newCh);
        importedList.push(newCh);
      }
      saveNovelChaptersBatch(novel.id, shardEntries);

      if (importedList.length > 0) {
        const latest = importedList[importedList.length - 1];
        const notif = createReleaseNotification(
          novel,
          latest,
          author.name,
          'scraper_sync',
          `Auto-Scraper imported ${importedList.length} chapter${importedList.length > 1 ? 's' : ''} for ${novel.title} (${chaptersPerSec} ch/s).`
        );
        db.notifications.unshift(notif);
        db.notifications = db.notifications.slice(0, 100);
      }

      const job = {
        id: `job-${Date.now()}`,
        targetUrl: url?.trim() || 'HTML Snapshot Input',
        siteName: meta.siteName || 'Custom HTML',
        status:
          importedList.length > 0
            ? failedCount > 0
              ? ('partial' as const)
              : ('completed' as const)
            : ('failed' as const),
        novelTitle: novel.title,
        chaptersScraped: importedList.length,
        durationMs: totalDurationMs,
        chaptersPerSec,
        createdAt: now,
        notes:
          blockedCount > 0
            ? `${blockedCount} chapter URLs blocked by anti-bot protection (HTTP 403/429).`
            : failedCount > 0
            ? `${failedCount} chapter URLs skipped or unreachable.`
            : `${shouldWatch ? 'Watchlist + DB' : 'DB Only (Completed)'} · ${safeConcurrency}x concurrency.`,
      };
      db.scraperJobs.unshift(job);
      db.scraperJobs = db.scraperJobs.slice(0, 30);

      saveDb(db);
      res.json({
        novel,
        importedCount: importedList.length,
        failedCount,
        job,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Scraping failed.';
      res.status(400).json({ error: message });
    }
  });

  async function syncSingleWatchedNovelIncremental(
    novelId: string,
    fetchOptions?: ScrapeFetchOptions
  ): Promise<{
    importedCount: number;
    durationMs: number;
    upToDate: boolean;
    existingCount: number;
    message?: string;
  }> {
    const db = getDb();
    const novel = db.novels.find((n) => n.id === novelId);
    if (!novel || !novel.sourceUrl) {
      throw new Error('Novel does not have a source URL configured.');
    }

    const startedAt = Date.now();
    // 1. Check chapters already saved in DB FIRST
    const existingNums = new Set(
      db.chapters.filter((c) => c.novelId === novel.id).map((c) => c.number)
    );

    // 2. Check remote chapter list
    const preview = await previewTargetNovel(novel.sourceUrl, undefined, fetchOptions);
    if (preview.blockedByRemote) {
      throw new Error(preview.diagnosticMessage || 'Remote site blocked automated sync.');
    }

    if (preview.status) {
      novel.status = preview.status;
      if (preview.status === 'Completed') {
        novel.autoSync = false;
      }
    }

    // 3. Filter ONLY chapters newer/missing relative to DB
    const missing = preview.detectedChapters.filter((ch) => !existingNums.has(ch.number));

    if (missing.length === 0) {
      novel.lastScrapedAt = new Date().toISOString();
      saveDb(db);
      return {
        importedCount: 0,
        durationMs: Math.max(1, Date.now() - startedAt),
        upToDate: true,
        existingCount: existingNums.size,
        message: `Sudah terbaru (DB sudah memiliki ${existingNums.size} chapter).`,
      };
    }

    // 4. Fetch and append ONLY the new chapters
    const batch = await scrapeChaptersBatch(missing, 10, fetchOptions);
    const now = new Date().toISOString();
    const added: Chapter[] = [];
    const shardEntries: { chapterId: string; content: string[] }[] = [];
    for (const ch of batch.scraped) {
      if (existingNums.has(ch.number)) continue;
      existingNums.add(ch.number);
      const chId = `ch-${Date.now()}-${ch.number}-${Math.random().toString(36).slice(2, 5)}`;
      const newCh: Chapter = {
        id: chId,
        novelId: novel.id,
        number: ch.number,
        title: ch.title,
        slug: slugify(`chapter-${ch.number}-${ch.title}`),
        content: [],
        wordCount: ch.paragraphs.join(' ').split(/\s+/).filter(Boolean).length,
        status: 'published',
        publishedAt: now,
        views: 0,
        sourceUrl: ch.sourceUrl,
      };
      shardEntries.push({ chapterId: chId, content: ch.paragraphs });
      db.chapters.push(newCh);
      added.push(newCh);
    }
    saveNovelChaptersBatch(novel.id, shardEntries);

    novel.lastScrapedAt = now;
    if (added.length > 0) {
      novel.updatedAt = now;
      const author = db.authors.find((a) => a.id === novel.authorId) || db.authors[0];
      const latest = added.reduce((acc, cur) => (cur.number > acc.number ? cur : acc), added[0]);
      db.notifications.unshift(
        createReleaseNotification(
          novel,
          latest,
          author.name,
          'scraper_sync',
          `Chapter ${latest.number}: ${latest.title} (${added.length} chapter baru) tersedia untuk ${novel.title}.`
        )
      );
      db.notifications = db.notifications.slice(0, 100);
      invalidateServerCache(false);
    }

    const durationMs = Math.max(1, Date.now() - startedAt);
    db.scraperJobs.unshift({
      id: `job-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      targetUrl: novel.sourceUrl,
      siteName: novel.sourceSite || 'Auto-Sync',
      status: added.length > 0 ? 'completed' : 'partial',
      novelTitle: novel.title,
      chaptersScraped: added.length,
      durationMs,
      chaptersPerSec: Number(((added.length / durationMs) * 1000).toFixed(1)),
      createdAt: now,
      notes: `Incremental sync (+${added.length} ch baru dari ${missing.length} terdeteksi, ${existingNums.size - added.length} sudah ada di DB).`,
    });
    db.scraperJobs = db.scraperJobs.slice(0, 30);

    saveDb(db);
    return {
      importedCount: added.length,
      durationMs,
      upToDate: false,
      existingCount: existingNums.size,
    };
  }

  // Auto-sync an already scraped novel (Admin only)
  app.post('/api/scraper/sync/:novelId', requireAdmin, async (req, res) => {
    const db = getDb();
    const novel = db.novels.find((n) => n.id === req.params.novelId);
    if (!novel || !novel.sourceUrl) {
      res.status(404).json({ error: 'Novel does not have a source URL configured.' });
      return;
    }

    const { cookieHeader, userAgent } = (req.body || {}) as {
      cookieHeader?: string;
      userAgent?: string;
    };
    const fetchOptions: ScrapeFetchOptions | undefined =
      cookieHeader || userAgent
        ? {
            cookieHeader: typeof cookieHeader === 'string' ? cookieHeader : undefined,
            userAgent: typeof userAgent === 'string' ? userAgent : undefined,
          }
        : undefined;

    try {
      const result = await syncSingleWatchedNovelIncremental(novel.id, fetchOptions);
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Auto-sync failed.';
      const status = message.includes('blocked') ? 422 : 400;
      res.status(status).json({ error: message });
    }
  });

  // Full Web Scrape (Latest Release Novels page N -> page 1) with disk state persistence
  const CRAWL_STATE_PATH = path.resolve(process.cwd(), 'data', 'full-crawl-state.json');
  const DEFAULT_CRAWL_STATE: FullCrawlStatus = {
    state: 'idle',
    listingBaseUrl: 'https://readnovelfull.com/novel-list/latest-release-novel?page=125',
    startPage: 125,
    endPage: 1,
    currentPage: 125,
    pagesProcessed: 0,
    totalPages: 125,
    novelsFoundOnPage: 0,
    novelsProcessed: 0,
    novelsSkipped: 0,
    novelsFailed: 0,
    completedSavedCount: 0,
    ongoingWatchedCount: 0,
    chaptersImportedCount: 0,
    recentLogs: [],
  };

  function loadPersistedCrawlState(): FullCrawlStatus {
    try {
      if (fs.existsSync(CRAWL_STATE_PATH)) {
        const parsed = JSON.parse(fs.readFileSync(CRAWL_STATE_PATH, 'utf-8')) as FullCrawlStatus;
        if (parsed && typeof parsed === 'object') {
          if (parsed.state === 'running' || parsed.state === 'stopping') {
            parsed.state = 'stopped';
            parsed.lastError = `Server restart saat di page ${parsed.currentPage}. Klik Mulai Full Web Scrape dari page ${parsed.currentPage} untuk melanjutkan.`;
          }
          return { ...DEFAULT_CRAWL_STATE, ...parsed };
        }
      }
    } catch {
      // Ignore corrupt crawl state file
    }
    return { ...DEFAULT_CRAWL_STATE };
  }

  function persistCrawlState() {
    try {
      const dir = path.dirname(CRAWL_STATE_PATH);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(CRAWL_STATE_PATH, JSON.stringify(fullCrawlState), 'utf-8');
    } catch {
      // Ignore crawl state persistence error
    }
  }

  let fullCrawlStopRequested = false;
  let fullCrawlState: FullCrawlStatus = loadPersistedCrawlState();

  function pushCrawlLog(entry: FullCrawlLogItem) {
    fullCrawlState.recentLogs = [entry, ...fullCrawlState.recentLogs].slice(0, 40);
    fullCrawlState.updatedAt = new Date().toISOString();
  }

  async function executeFullWebCrawl(params: {
    listingBaseUrl: string;
    startPage: number;
    endPage: number;
    concurrency: number;
    skipExisting: boolean;
    fetchOptions?: ScrapeFetchOptions;
  }) {
    const { listingBaseUrl, startPage, endPage, concurrency, skipExisting, fetchOptions } = params;
    const step = startPage >= endPage ? -1 : 1;
    // Cap per-novel chapter concurrency cleanly during full crawl to avoid upstream 429/timeout bursts
    const safeChapterConcurrency = Math.min(6, Math.max(1, concurrency));

    try {
      for (
        let page = startPage;
        step < 0 ? page >= endPage : page <= endPage;
        page += step
      ) {
        if (fullCrawlStopRequested) break;

        fullCrawlState.currentPage = page;
        fullCrawlState.updatedAt = new Date().toISOString();
        persistCrawlState();
        const pageUrl = buildPaginatedListingUrl(listingBaseUrl, page);

        let listingNovels: { title: string; url: string; isCompletedHint: boolean }[] = [];
        try {
          let pageData = await scrapeLatestReleaseListingPage(pageUrl, fetchOptions);
          if (pageData.novels.length === 0) {
            await new Promise((r) => setTimeout(r, 1200));
            pageData = await scrapeLatestReleaseListingPage(pageUrl, fetchOptions);
          }
          listingNovels = pageData.novels;
          fullCrawlState.novelsFoundOnPage = listingNovels.length;
        } catch (err) {
          fullCrawlState.lastError =
            err instanceof Error ? err.message : `Gagal memindai page ${page}`;
          fullCrawlState.novelsFailed++;
          pushCrawlLog({
            time: new Date().toISOString(),
            page,
            title: `Listing Page ${page}`,
            url: pageUrl,
            status: 'Ongoing',
            watchlisted: false,
            chaptersImported: 0,
            action: 'failed',
            message: fullCrawlState.lastError,
          });
          fullCrawlState.pagesProcessed++;
          persistCrawlState();
          await new Promise((r) => setTimeout(r, 1500));
          continue;
        }

        for (const item of listingNovels) {
          if (fullCrawlStopRequested) break;

          const itemStartedAt = Date.now();
          fullCrawlState.currentNovelTitle = item.title;
          fullCrawlState.currentNovelUrl = item.url;
          fullCrawlState.currentNovelStatus = item.isCompletedHint ? 'Completed' : 'Ongoing';
          fullCrawlState.updatedAt = new Date().toISOString();

          const db = getDb();
          const itemSlug = slugify(item.title);
          const existingNovel = db.novels.find(
            (n) => n.sourceUrl === item.url || n.slug === itemSlug
          );

          if (skipExisting && existingNovel) {
            const existingChaptersCount = db.chapters.filter(
              (c) => c.novelId === existingNovel.id
            ).length;
            if (existingChaptersCount > 0) {
              // Ensure existing novel honors Completed vs Ongoing watchlist rule
              const shouldWatchExisting = existingNovel.status === 'Ongoing';
              if (existingNovel.autoSync !== shouldWatchExisting) {
                existingNovel.autoSync = shouldWatchExisting;
                saveDb(db);
              }
              fullCrawlState.novelsSkipped++;
              fullCrawlState.novelsProcessed++;
              pushCrawlLog({
                time: new Date().toISOString(),
                page,
                title: existingNovel.title,
                url: item.url,
                status: existingNovel.status,
                watchlisted: shouldWatchExisting,
                chaptersImported: 0,
                action: 'skipped',
                message: `Sudah ada di DB (${existingChaptersCount} ch.)`,
              });
              continue;
            }
          }

          try {
            const preview = await previewTargetNovel(item.url, undefined, fetchOptions);
            if (preview.blockedByRemote) {
              fullCrawlState.novelsFailed++;
              fullCrawlState.novelsProcessed++;
              pushCrawlLog({
                time: new Date().toISOString(),
                page,
                title: item.title,
                url: item.url,
                status: item.isCompletedHint ? 'Completed' : 'Ongoing',
                watchlisted: false,
                chaptersImported: 0,
                action: 'failed',
                message: 'Diblokir oleh situs target',
              });
              continue;
            }

            if (fullCrawlStopRequested) break;

            const resolvedStatus: NovelStatus = preview.status || 'Ongoing';
            // Core rule: Completed -> DB only (no watchlist); Ongoing -> Watchlist + DB
            const shouldWatch = resolvedStatus === 'Ongoing';
            fullCrawlState.currentNovelStatus = resolvedStatus;

            const freshDb = getDb();
            const targetAuthorName = preview.authorName?.trim() || 'Imported Author';
            let author = freshDb.authors.find(
              (a) => a.name.toLowerCase() === targetAuthorName.toLowerCase()
            );
            if (!author) {
              author = {
                id: `author-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                name: targetAuthorName,
                handle: `@${slugify(targetAuthorName).slice(0, 18)}`,
                avatarUrl: '',
                bio: `Imported creator profile synced from ${preview.siteName}.`,
                specialty: (preview.genres || ['Fantasy']).slice(0, 2).join(' · '),
                location: 'Remote Source',
                releaseSchedule: 'Auto-Synced via Scraper',
                joinedAt: new Date().toISOString(),
                followersCount: 120,
                isFollowed: false,
                socials: {},
                guestbookNotes: [],
              };
              freshDb.authors.push(author);
            }

            const novelTitle = preview.title?.trim() || item.title;
            const baseSlug = slugify(novelTitle);
            let novel = freshDb.novels.find(
              (n) => n.sourceUrl === item.url || n.slug === baseSlug
            );

            const existingNovelId = novel?.id;
            const existingChapterNums = new Set(
              existingNovelId
                ? freshDb.chapters.filter((c) => c.novelId === existingNovelId).map((c) => c.number)
                : []
            );
            const chaptersToFetch = preview.detectedChapters.filter(
              (ch) => !existingChapterNums.has(ch.number)
            );

            const batchResult =
              chaptersToFetch.length > 0
                ? await scrapeChaptersBatch(chaptersToFetch, safeChapterConcurrency, fetchOptions)
                : { scraped: [], failedCount: 0, blockedCount: 0, durationMs: 1 };

            const now = new Date().toISOString();
            if (!novel) {
              novel = {
                id: `novel-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                slug: freshDb.novels.some((n) => n.slug === baseSlug)
                  ? `${baseSlug}-${Date.now().toString().slice(-4)}`
                  : baseSlug,
                title: novelTitle,
                authorId: author.id,
                translatorName: author.name,
                coverUrl: sanitizeImageUrl(preview.coverUrl),
                coverAccent: '#1E3A8A',
                synopsis:
                  preview.synopsis ||
                  `Imported automatically from ${preview.siteName}.`,
                genres:
                  preview.genres && preview.genres.length > 0
                    ? preview.genres
                    : ['Fantasy'],
                status: resolvedStatus,
                rating: 4.7,
                views: 1,
                followersCount: 1,
                isBookmarked: false,
                featured: false,
                sourceSite: preview.siteName,
                sourceUrl: item.url,
                autoSync: shouldWatch,
                lastScrapedAt: now,
                dailyViews: { [getDayKey(0)]: 1 },
                createdAt: now,
                updatedAt: now,
              };
              freshDb.novels.unshift(novel);
            } else {
              novel.status = resolvedStatus;
              novel.autoSync = shouldWatch;
              novel.sourceSite = preview.siteName;
              novel.sourceUrl = item.url;
              novel.lastScrapedAt = now;
              novel.updatedAt = now;
              if (!novel.coverUrl && preview.coverUrl) {
                novel.coverUrl = sanitizeImageUrl(preview.coverUrl);
              }
            }

            let addedCount = 0;
            let latestChapter: Chapter | null = null;
            const crawlShardEntries: { chapterId: string; content: string[] }[] = [];
            for (const ch of batchResult.scraped) {
              if (existingChapterNums.has(ch.number)) continue;
              existingChapterNums.add(ch.number);
              const chId = `ch-${Date.now()}-${ch.number}-${Math.random().toString(36).slice(2, 5)}`;
              const newCh: Chapter = {
                id: chId,
                novelId: novel.id,
                number: ch.number,
                title: ch.title,
                slug: slugify(`chapter-${ch.number}-${ch.title}`),
                content: [],
                wordCount: ch.paragraphs.join(' ').split(/\s+/).filter(Boolean).length,
                status: 'published',
                publishedAt: now,
                views: 0,
                sourceUrl: ch.sourceUrl,
              };
              crawlShardEntries.push({ chapterId: chId, content: ch.paragraphs });
              freshDb.chapters.push(newCh);
              latestChapter = newCh;
              addedCount++;
            }
            saveNovelChaptersBatch(novel.id, crawlShardEntries);

            if (addedCount > 0 && latestChapter) {
              freshDb.notifications.unshift(
                createReleaseNotification(
                  novel,
                  latestChapter,
                  author.name,
                  'scraper_sync',
                  `Full Scrape imported ${addedCount} chapter${addedCount > 1 ? 's' : ''} for ${novel.title} (${resolvedStatus}).`
                )
              );
              freshDb.notifications = freshDb.notifications.slice(0, 100);
            }

            const totalDurationMs = Math.max(1, Date.now() - itemStartedAt);
            const chaptersPerSec = Number(
              ((addedCount / totalDurationMs) * 1000).toFixed(1)
            );
            freshDb.scraperJobs.unshift({
              id: `job-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              targetUrl: item.url,
              siteName: preview.siteName,
              status:
                addedCount > 0 || chaptersToFetch.length === 0
                  ? batchResult.failedCount > 0
                    ? 'partial'
                    : 'completed'
                  : 'failed',
              novelTitle: novel.title,
              chaptersScraped: addedCount,
              durationMs: totalDurationMs,
              chaptersPerSec,
              createdAt: now,
              notes: `Full Scrape p.${page} · ${shouldWatch ? 'Ongoing (Watchlist + DB)' : 'Completed (DB Only)'}`,
            });
            freshDb.scraperJobs = freshDb.scraperJobs.slice(0, 30);

            saveDb(freshDb);
            invalidateServerCache(false);

            fullCrawlState.novelsProcessed++;
            fullCrawlState.chaptersImportedCount += addedCount;
            if (resolvedStatus === 'Completed') {
              fullCrawlState.completedSavedCount++;
            } else {
              fullCrawlState.ongoingWatchedCount++;
            }

            pushCrawlLog({
              time: now,
              page,
              title: novel.title,
              url: item.url,
              status: resolvedStatus,
              watchlisted: shouldWatch,
              chaptersImported: addedCount,
              action: 'saved',
              message: shouldWatch ? 'Watchlist + DB' : 'DB Only (Completed)',
            });
            persistCrawlState();
          } catch (err) {
            fullCrawlState.novelsFailed++;
            fullCrawlState.novelsProcessed++;
            fullCrawlState.lastError =
              err instanceof Error ? err.message : `Gagal memproses ${item.title}`;
            pushCrawlLog({
              time: new Date().toISOString(),
              page,
              title: item.title,
              url: item.url,
              status: item.isCompletedHint ? 'Completed' : 'Ongoing',
              watchlisted: false,
              chaptersImported: 0,
              action: 'failed',
              message: fullCrawlState.lastError,
            });
            persistCrawlState();
            await new Promise((r) => setTimeout(r, 800));
          }

          await new Promise((r) => setTimeout(r, 250));
        }

        fullCrawlState.pagesProcessed++;
        fullCrawlState.updatedAt = new Date().toISOString();
        persistCrawlState();
      }

      fullCrawlState.state = fullCrawlStopRequested ? 'stopped' : 'completed';
      fullCrawlState.finishedAt = new Date().toISOString();
      fullCrawlState.updatedAt = fullCrawlState.finishedAt;
      fullCrawlState.currentNovelTitle = undefined;
      fullCrawlState.currentNovelUrl = undefined;
      fullCrawlState.currentNovelStatus = undefined;
      persistCrawlState();
    } catch (err) {
      fullCrawlState.state = 'failed';
      fullCrawlState.lastError =
        err instanceof Error ? err.message : 'Full web scrape terhenti karena error.';
      fullCrawlState.finishedAt = new Date().toISOString();
      fullCrawlState.updatedAt = fullCrawlState.finishedAt;
      persistCrawlState();
    } finally {
      fullCrawlStopRequested = false;
    }
  }

  app.get('/api/scraper/full-crawl/status', requireAdmin, (_req, res) => {
    res.json({ crawl: fullCrawlState });
  });

  app.post('/api/scraper/full-crawl/start', requireAdmin, async (req, res) => {
    if (fullCrawlState.state === 'running' || fullCrawlState.state === 'stopping') {
      res.status(409).json({
        error: 'Full Web Scrape sedang berjalan. Hentikan dulu sebelum memulai yang baru.',
        crawl: fullCrawlState,
      });
      return;
    }

    const {
      listingUrl = 'https://readnovelfull.com/novel-list/latest-release-novel?page=125',
      startPage = 125,
      endPage = 1,
      concurrency = 10,
      skipExisting = true,
      cookieHeader,
      userAgent,
    } = (req.body || {}) as {
      listingUrl?: string;
      startPage?: number;
      endPage?: number;
      concurrency?: number;
      skipExisting?: boolean;
      cookieHeader?: string;
      userAgent?: string;
    };

    try {
      const validated = await validateExternalUrl(listingUrl);
      const safeStart = Math.min(1000, Math.max(1, Math.floor(Number(startPage) || 125)));
      const safeEnd = Math.min(1000, Math.max(1, Math.floor(Number(endPage) || 1)));
      const safeConcurrency = Math.min(20, Math.max(1, Math.floor(Number(concurrency) || 10)));
      const totalPages = Math.abs(safeStart - safeEnd) + 1;

      const fetchOptions: ScrapeFetchOptions | undefined =
        cookieHeader || userAgent
          ? {
              cookieHeader: typeof cookieHeader === 'string' ? cookieHeader : undefined,
              userAgent: typeof userAgent === 'string' ? userAgent : undefined,
            }
          : undefined;

      fullCrawlStopRequested = false;
      const now = new Date().toISOString();
      fullCrawlState = {
        state: 'running',
        listingBaseUrl: validated.toString(),
        startPage: safeStart,
        endPage: safeEnd,
        currentPage: safeStart,
        pagesProcessed: 0,
        totalPages,
        novelsFoundOnPage: 0,
        novelsProcessed: 0,
        novelsSkipped: 0,
        novelsFailed: 0,
        completedSavedCount: 0,
        ongoingWatchedCount: 0,
        chaptersImportedCount: 0,
        startedAt: now,
        updatedAt: now,
        recentLogs: [],
      };

      void executeFullWebCrawl({
        listingBaseUrl: validated.toString(),
        startPage: safeStart,
        endPage: safeEnd,
        concurrency: safeConcurrency,
        skipExisting: Boolean(skipExisting),
        fetchOptions,
      });

      res.status(202).json({ crawl: fullCrawlState });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal memulai Full Web Scrape.',
      });
    }
  });

  app.post('/api/scraper/full-crawl/stop', requireAdmin, (_req, res) => {
    if (fullCrawlState.state === 'running') {
      fullCrawlStopRequested = true;
      fullCrawlState.state = 'stopping';
      fullCrawlState.updatedAt = new Date().toISOString();
    }
    res.json({ crawl: fullCrawlState });
  });

  // Watchlist 12-Hour Automatic Cron Scheduler
  const watchlistCronState: WatchlistCronStatus = {
    enabled: true,
    intervalHours: 12,
    isRunning: false,
    nextRunAt: new Date(Date.now() + WATCHLIST_CRON_INTERVAL_MS).toISOString(),
  };

  async function runWatchlistCronCycle(): Promise<WatchlistCronStatus> {
    if (watchlistCronState.isRunning) return watchlistCronState;
    watchlistCronState.isRunning = true;
    const startedAt = Date.now();

    let checkedNovels = 0;
    let updatedNovels = 0;
    let upToDateNovels = 0;
    let newChaptersAdded = 0;
    let failedNovels = 0;

    try {
      const db = getDb();
      const targets = db.novels.filter(
        (n) => Boolean(n.sourceUrl) && Boolean(n.autoSync) && n.status === 'Ongoing'
      );

      for (const target of targets) {
        checkedNovels++;
        try {
          const result = await syncSingleWatchedNovelIncremental(target.id);
          if (result.importedCount > 0) {
            updatedNovels++;
            newChaptersAdded += result.importedCount;
          } else {
            upToDateNovels++;
          }
        } catch {
          failedNovels++;
        }
        await new Promise((r) => setTimeout(r, 100));
      }
    } finally {
      const finishedAt = new Date();
      watchlistCronState.isRunning = false;
      watchlistCronState.lastRunAt = finishedAt.toISOString();
      watchlistCronState.nextRunAt = new Date(
        finishedAt.getTime() + WATCHLIST_CRON_INTERVAL_MS
      ).toISOString();
      watchlistCronState.lastDurationMs = Math.max(1, Date.now() - startedAt);
      watchlistCronState.lastSummary = {
        checkedNovels,
        updatedNovels,
        upToDateNovels,
        newChaptersAdded,
        failedNovels,
      };
    }
    return watchlistCronState;
  }

  app.get('/api/scraper/cron/status', requireAdmin, (_req, res) => {
    res.json({ cron: watchlistCronState });
  });

  app.post('/api/scraper/cron/run-now', requireAdmin, async (_req, res) => {
    const cron = await runWatchlistCronCycle();
    res.json({ cron });
  });

  app.patch('/api/scraper/cron/toggle', requireAdmin, (req, res) => {
    const { enabled } = (req.body || {}) as { enabled?: boolean };
    watchlistCronState.enabled =
      typeof enabled === 'boolean' ? enabled : !watchlistCronState.enabled;
    watchlistCronState.nextRunAt = watchlistCronState.enabled
      ? new Date(Date.now() + WATCHLIST_CRON_INTERVAL_MS).toISOString()
      : undefined;
    res.json({ cron: watchlistCronState });
  });

  // Admin Cache Inspection & Purge Endpoints (Dashboard is never cached)
  app.get('/api/admin/cache/status', requireAdmin, (_req, res) => {
    res.json({ cache: getServerCacheStatus() });
  });

  app.post('/api/admin/cache/purge', requireAdmin, (_req, res) => {
    const clearedEntries = invalidateServerCache(true);
    res.json({
      ok: true,
      clearedEntries,
      cache: getServerCacheStatus(),
    });
  });

  // TailAdmin Dashboard Stats (Admin only)
  app.get('/api/dashboard/stats', requireAdmin, (_req, res) => {
    const db = getDb();
    let publishedCount = 0;
    let draftCount = 0;
    const publishedByNovel = new Map<string, number>();
    for (const c of db.chapters) {
      if (c.status === 'published') {
        publishedCount += 1;
        publishedByNovel.set(c.novelId, (publishedByNovel.get(c.novelId) || 0) + 1);
      } else {
        draftCount += 1;
      }
    }
    const authorById = new Map(db.authors.map((a) => [a.id, a]));
    const totalViews = db.novels.reduce((sum, n) => sum + n.views, 0);
    const unreadNotifications = db.notifications.filter((n) => !n.isRead).length;

    const topNovels = [...db.novels]
      .sort((a, b) => b.views - a.views)
      .slice(0, 6)
      .map((n) => ({
        id: n.id,
        slug: n.slug,
        title: n.title,
        authorName: authorById.get(n.authorId)?.name || 'Author',
        chapters: publishedByNovel.get(n.id) || 0,
        views: n.views,
        status: n.status,
      }));

    // 7-day activity chart derived from real chapter counts + base editorial curve
    const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const baseReads = [18400, 21200, 19800, 24600, 27900, 31400, 29100];
    const dailyTraffic = labels.map((label, i) => ({
      label,
      reads: baseReads[i] + Math.round(totalViews * 0.002 * ((i % 3) + 1)),
      releases: publishedCount > 0 ? Math.max(1, (publishedCount + i) % 5) : 0,
    }));

    const stats: DashboardStats = {
      totalNovels: db.novels.length,
      publishedChapters: publishedCount,
      draftChapters: draftCount,
      totalViews,
      unreadNotifications,
      totalScraperJobs: db.scraperJobs.length,
      dailyTraffic,
      topNovels,
    };

    res.json({ stats });
  });

  // --- WordPress-style Site Settings ---
  app.get('/api/settings', (req, res) => {
    const db = getDb();
    if (isRequestFromPaidMember(req)) {
      res.json({ settings: { ...db.settings, footerCustomScript: '' } });
      return;
    }
    res.json({ settings: db.settings });
  });

  app.patch('/api/admin/settings', requireAdmin, (req, res) => {
    const db = getDb();
    const body = req.body as Partial<SiteSettings>;

    const nextLogo =
      typeof body.logoUrl === 'string'
        ? body.logoUrl.trim() === ''
          ? ''
          : sanitizeAssetOrImageUrl(body.logoUrl)
        : db.settings.logoUrl;

    if (typeof body.logoUrl === 'string' && body.logoUrl.trim() && !nextLogo) {
      res.status(400).json({ error: 'Invalid logo image asset.' });
      return;
    }

    const nextFavicon =
      typeof body.faviconUrl === 'string'
        ? body.faviconUrl.trim() === ''
          ? ''
          : sanitizeAssetOrImageUrl(body.faviconUrl)
        : db.settings.faviconUrl;

    if (typeof body.faviconUrl === 'string' && body.faviconUrl.trim() && !nextFavicon) {
      res.status(400).json({ error: 'Invalid favicon image asset.' });
      return;
    }

    const nextReleasesPerPage =
      typeof body.latestReleasesPerPage === 'number' && !Number.isNaN(body.latestReleasesPerPage)
        ? Math.min(50, Math.max(1, Math.round(body.latestReleasesPerPage)))
        : db.settings.latestReleasesPerPage;

    const nextSliderLimit =
      typeof body.sliderLimit === 'number' && !Number.isNaN(body.sliderLimit)
        ? Math.min(20, Math.max(1, Math.round(body.sliderLimit)))
        : db.settings.sliderLimit;

    const updated: SiteSettings = {
      siteTitle:
        typeof body.siteTitle === 'string' && body.siteTitle.trim()
          ? body.siteTitle.trim().slice(0, 80)
          : db.settings.siteTitle,
      tagline:
        typeof body.tagline === 'string'
          ? body.tagline.trim().slice(0, 140)
          : db.settings.tagline,
      logoUrl: nextLogo,
      faviconUrl: nextFavicon,
      metaDescription:
        typeof body.metaDescription === 'string'
          ? body.metaDescription.trim().slice(0, 300)
          : db.settings.metaDescription,
      defaultLanguage:
        body.defaultLanguage === 'id' || body.defaultLanguage === 'en'
          ? body.defaultLanguage
          : db.settings.defaultLanguage,
      latestReleasesPerPage: nextReleasesPerPage,
      sliderLimit: nextSliderLimit,
      allowRegistration:
        typeof body.allowRegistration === 'boolean'
          ? body.allowRegistration
          : db.settings.allowRegistration,
      requireAuthorApproval:
        typeof body.requireAuthorApproval === 'boolean'
          ? body.requireAuthorApproval
          : db.settings.requireAuthorApproval,
      googleVerification:
        typeof body.googleVerification === 'string'
          ? body.googleVerification.trim().slice(0, 128)
          : db.settings.googleVerification,
      bingVerification:
        typeof body.bingVerification === 'string'
          ? body.bingVerification.trim().slice(0, 128)
          : db.settings.bingVerification,
      yandexVerification:
        typeof body.yandexVerification === 'string'
          ? body.yandexVerification.trim().slice(0, 128)
          : db.settings.yandexVerification,
      adsEnabled:
        typeof body.adsEnabled === 'boolean' ? body.adsEnabled : db.settings.adsEnabled,
      vipMonthlyPrice:
        typeof body.vipMonthlyPrice === 'string' && body.vipMonthlyPrice.trim()
          ? body.vipMonthlyPrice.trim().slice(0, 40)
          : db.settings.vipMonthlyPrice,
      footerText:
        typeof body.footerText === 'string'
          ? body.footerText.trim().slice(0, 240)
          : db.settings.footerText,
      footerCustomScript:
        typeof body.footerCustomScript === 'string'
          ? body.footerCustomScript.trim().slice(0, 20000)
          : db.settings.footerCustomScript,
    };

    db.settings = updated;
    saveDb(db);
    res.json({ settings: updated });
  });

  // --- Ads Manager & Public Ad Slots ---
  const allowedSlots = new Set<AdSlotType>([
    'header_leaderboard',
    'home_section_top',
    'home_section_bottom',
    'sidebar_rectangle',
    'in_feed_native',
    'novel_info_top',
    'novel_info_bottom',
    'directory_below_filter',
    'directory_above_pagination',
    'chapter_top',
    'chapter_bottom',
  ]);

  app.get('/api/ads', (req, res) => {
    const db = getDb();
    if (isRequestFromPaidMember(req)) {
      res.json({ adsEnabled: false, ads: [], isAdFree: true });
      return;
    }
    res.json({
      adsEnabled: db.settings.adsEnabled,
      ads: db.settings.adsEnabled ? db.ads.filter((a) => a.active) : [],
    });
  });

  app.post('/api/ads/:id/track', (req, res) => {
    const db = getDb();
    const ad = db.ads.find((a) => a.id === req.params.id);
    if (!ad) {
      res.status(404).json({ error: 'Ad not found' });
      return;
    }
    const { type } = req.body as { type?: 'impression' | 'click' };
    if (type === 'click') {
      ad.clicks += 1;
    } else {
      ad.impressions += 1;
    }
    scheduleSaveDb(db);
    res.json({ ok: true, impressions: ad.impressions, clicks: ad.clicks });
  });

  app.get('/api/admin/ads', requireAdmin, (_req, res) => {
    const db = getDb();
    res.json({ ads: db.ads, adsEnabled: db.settings.adsEnabled });
  });

  app.post('/api/admin/ads', requireAdmin, (req, res) => {
    const db = getDb();
    const body = req.body as {
      name?: string;
      slot?: AdSlotType;
      adFormat?: AdFormat;
      title?: string;
      description?: string;
      ctaLabel?: string;
      targetUrl?: string;
      imageUrl?: string;
      scriptCode?: string;
      active?: boolean;
    };

    const name = String(body.name || '').trim();
    const adFormat: AdFormat = body.adFormat === 'script' ? 'script' : 'banner';
    const rawScript = String(body.scriptCode || '').trim().slice(0, 16000);
    const title = String(body.title || '').trim();
    const rawTarget = String(body.targetUrl || '').trim();
    const targetUrl = rawTarget ? sanitizeExternalHttpUrl(rawTarget) : '';

    if (!name) {
      res.status(400).json({ error: 'Ad campaign name is required.' });
      return;
    }

    if (adFormat === 'script') {
      if (!rawScript) {
        res.status(400).json({ error: 'Third-party ad script code is required.' });
        return;
      }
      if (rawTarget && !targetUrl) {
        res.status(400).json({ error: 'Optional target URL must be a valid http:// or https:// URL.' });
        return;
      }
    } else {
      if (!title) {
        res.status(400).json({ error: 'Ad headline title is required for banner ads.' });
        return;
      }
      if (!targetUrl) {
        res.status(400).json({ error: 'Target URL must be a valid http:// or https:// URL.' });
        return;
      }
    }

    const slot: AdSlotType =
      body.slot && allowedSlots.has(body.slot) ? body.slot : 'sidebar_rectangle';

    const cleanImage =
      typeof body.imageUrl === 'string' && body.imageUrl.trim()
        ? body.imageUrl.trim().startsWith('/src/')
          ? body.imageUrl.trim()
          : sanitizeImageUrl(body.imageUrl.trim())
        : '';

    const newAd: AdItem = {
      id: `ad-${Date.now()}`,
      name: name.slice(0, 80),
      slot,
      adFormat,
      title: (title || name).slice(0, 120),
      description: String(body.description || '').trim().slice(0, 220),
      ctaLabel: String(body.ctaLabel || '').trim().slice(0, 40) || 'Learn More',
      targetUrl,
      imageUrl: cleanImage,
      scriptCode: rawScript,
      active: typeof body.active === 'boolean' ? body.active : true,
      impressions: 0,
      clicks: 0,
      createdAt: new Date().toISOString(),
    };

    db.ads.unshift(newAd);
    saveDb(db);
    res.status(201).json({ ad: newAd });
  });

  app.patch('/api/admin/ads/:id', requireAdmin, (req, res) => {
    const db = getDb();
    const idx = db.ads.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Ad campaign not found' });
      return;
    }
    const existing = db.ads[idx];
    const body = req.body as Partial<AdItem>;

    const nextFormat: AdFormat =
      body.adFormat === 'script'
        ? 'script'
        : body.adFormat === 'banner'
        ? 'banner'
        : existing.adFormat || 'banner';

    const nextScriptCode =
      typeof body.scriptCode === 'string'
        ? body.scriptCode.trim().slice(0, 16000)
        : existing.scriptCode || '';

    if (nextFormat === 'script' && !nextScriptCode) {
      res.status(400).json({ error: 'Third-party ad script code is required for script campaigns.' });
      return;
    }

    let nextTargetUrl = existing.targetUrl || '';
    if (typeof body.targetUrl === 'string') {
      const trimmed = body.targetUrl.trim();
      if (!trimmed) {
        if (nextFormat === 'banner') {
          res.status(400).json({ error: 'Target URL must be a valid http:// or https:// URL.' });
          return;
        }
        nextTargetUrl = '';
      } else {
        const checked = sanitizeExternalHttpUrl(trimmed);
        if (!checked) {
          res.status(400).json({ error: 'Target URL must be a valid http:// or https:// URL.' });
          return;
        }
        nextTargetUrl = checked;
      }
    } else if (nextFormat === 'banner' && !nextTargetUrl) {
      res.status(400).json({ error: 'Target URL must be a valid http:// or https:// URL.' });
      return;
    }

    const nextImageUrl =
      typeof body.imageUrl === 'string'
        ? body.imageUrl.trim() === ''
          ? ''
          : body.imageUrl.trim().startsWith('/src/')
          ? body.imageUrl.trim()
          : sanitizeImageUrl(body.imageUrl.trim())
        : existing.imageUrl;

    const nextName =
      typeof body.name === 'string' && body.name.trim()
        ? body.name.trim().slice(0, 80)
        : existing.name;

    const updated: AdItem = {
      ...existing,
      name: nextName,
      slot: body.slot && allowedSlots.has(body.slot) ? body.slot : existing.slot,
      adFormat: nextFormat,
      title:
        typeof body.title === 'string' && body.title.trim()
          ? body.title.trim().slice(0, 120)
          : existing.title || nextName,
      description:
        typeof body.description === 'string'
          ? body.description.trim().slice(0, 220)
          : existing.description,
      ctaLabel:
        typeof body.ctaLabel === 'string' && body.ctaLabel.trim()
          ? body.ctaLabel.trim().slice(0, 40)
          : existing.ctaLabel,
      targetUrl: nextTargetUrl,
      imageUrl: nextImageUrl,
      scriptCode: nextScriptCode,
      active: typeof body.active === 'boolean' ? body.active : existing.active,
    };

    db.ads[idx] = updated;
    saveDb(db);
    res.json({ ad: updated });
  });

  app.delete('/api/admin/ads/:id', requireAdmin, (req, res) => {
    const db = getDb();
    const idx = db.ads.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Ad campaign not found' });
      return;
    }
    db.ads.splice(idx, 1);
    saveDb(db);
    res.json({ ok: true });
  });

  // --- SEO Endpoints: robots.txt & dynamic sitemap.xml ---
  app.get('/robots.txt', (req, res) => {
    const baseUrl = getBaseUrl(req);
    const body = [
      'User-agent: *',
      'Allow: /',
      'Disallow: /admin',
      'Disallow: /api/',
      '',
      `Sitemap: ${baseUrl}/sitemap.xml`,
    ].join('\n');
    res.type('text/plain').send(body);
  });

  app.get('/sitemap.xml', (req, res) => {
    const db = getDb();
    const baseUrl = getBaseUrl(req);
    const urls: { loc: string; lastmod?: string; changefreq: string; priority: string }[] = [
      { loc: `${baseUrl}/`, changefreq: 'hourly', priority: '1.0' },
      { loc: `${baseUrl}/directory`, changefreq: 'daily', priority: '0.9' },
      { loc: `${baseUrl}/authors`, changefreq: 'weekly', priority: '0.7' },
    ];

    for (const novel of db.novels) {
      urls.push({
        loc: `${baseUrl}/novel/${encodeURIComponent(novel.slug)}`,
        lastmod: novel.updatedAt.slice(0, 10),
        changefreq: 'daily',
        priority: '0.8',
      });

      const published = db.chapters
        .filter((c) => c.novelId === novel.id && c.status === 'published')
        .sort((a, b) => a.number - b.number);

      for (const ch of published) {
        urls.push({
          loc: `${baseUrl}/read/${encodeURIComponent(novel.slug)}/chapter-${ch.number}`,
          lastmod: ch.publishedAt.slice(0, 10),
          changefreq: 'weekly',
          priority: '0.6',
        });
      }
    }

    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...urls.map((u) =>
        [
          '  <url>',
          `    <loc>${escapeXml(u.loc)}</loc>`,
          u.lastmod ? `    <lastmod>${escapeXml(u.lastmod)}</lastmod>` : '',
          `    <changefreq>${u.changefreq}</changefreq>`,
          `    <priority>${u.priority}</priority>`,
          '  </url>',
        ]
          .filter(Boolean)
          .join('\n')
      ),
      '</urlset>',
    ].join('\n');

    res.type('application/xml').send(xml);
  });

  // Vite dev middleware or static dist serving with dynamic SEO meta injection
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'custom',
    });
    app.use(vite.middlewares);

    app.get('*', async (req, res, next) => {
      if (req.originalUrl.startsWith('/api/')) {
        next();
        return;
      }
      try {
        const db = getDb();
        const templatePath = path.resolve(process.cwd(), 'index.html');
        const rawTemplate = fs.readFileSync(templatePath, 'utf-8');
        const withSeo = injectSeoIntoHtml(rawTemplate, db.settings);
        const transformed = await vite.transformIndexHtml(req.originalUrl, withSeo);
        if (req.path === '/admin' || req.path.startsWith('/admin/')) {
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
          res.setHeader('Pragma', 'no-cache');
        }
        res.status(200).set({ 'Content-Type': 'text/html' }).end(transformed);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      express.static(distDir, {
        index: false,
        maxAge: '1h',
        setHeaders: (res, filePath) => {
          if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.get('*', (req, res) => {
      if (req.path === '/admin' || req.path.startsWith('/admin/')) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.setHeader('Pragma', 'no-cache');
      } else {
        res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
      }
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        const db = getDb();
        const rawHtml = fs.readFileSync(indexFile, 'utf-8');
        res.status(200).set({ 'Content-Type': 'text/html' }).end(injectSeoIntoHtml(rawHtml, db.settings));
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  // Schedule automatic 12-hour incremental Watchlist check
  setInterval(() => {
    if (watchlistCronState.enabled && !watchlistCronState.isRunning) {
      void runWatchlistCronCycle();
    }
  }, WATCHLIST_CRON_INTERVAL_MS);

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KathaRealm server running on http://0.0.0.0:${PORT}`);
  });
}

process.on('SIGINT', () => {
  flushPendingDbSave();
  process.exit(0);
});
process.on('SIGTERM', () => {
  flushPendingDbSave();
  process.exit(0);
});

startServer();
