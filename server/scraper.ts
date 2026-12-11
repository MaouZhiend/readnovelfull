import * as cheerio from 'cheerio';
import { execFile } from 'child_process';
import dns from 'dns/promises';
import net from 'net';
import { promisify } from 'util';
import type { NovelStatus, ScrapePreviewResult } from '../src/types.ts';

const execFileAsync = promisify(execFile);
const FETCH_TIMEOUT_MS = 9500;
const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export interface ScrapeFetchOptions {
  cookieHeader?: string;
  userAgent?: string;
}

const SUPPORTED_HOSTS = [
  'readnovelfull.com',
  'novelping.com',
  'novelroll.com',
  'novelfull.com',
] as const;
type SupportedSite = (typeof SUPPORTED_HOSTS)[number];

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (
      lower === '::1' ||
      lower === '::' ||
      lower.startsWith('fe80:') ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('::ffff:127.') ||
      lower.startsWith('::ffff:10.') ||
      lower.startsWith('::ffff:192.168.') ||
      lower.startsWith('::ffff:169.254.')
    ) {
      return true;
    }
    return false;
  }
  return true;
}

export function detectSupportedSite(hostname: string): SupportedSite | null {
  const clean = hostname.toLowerCase().replace(/^www\./, '');
  if (clean === 'readnovelfull.com') return 'readnovelfull.com';
  if (clean === 'novelping.com') return 'novelping.com';
  if (clean === 'novelroll.com') return 'novelroll.com';
  if (clean === 'novelfull.com') return 'novelfull.com';
  return null;
}

const DNS_CACHE_TTL_MS = 5 * 60 * 1000;
const validatedHostCache = new Map<string, number>();

export async function validateExternalUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Format URL tidak valid. Sertakan https:// atau http://.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Hanya URL http:// dan https:// yang diizinkan.');
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new Error('Hostname lokal atau internal tidak dapat di-scrape.');
  }

  const supported = detectSupportedSite(hostname);
  if (!supported) {
    throw new Error(
      'Adapter hanya mendukung ReadNovelFull (readnovelfull.com), NovelPing (novelping.com), NovelRoll (novelroll.com), dan NovelFull (novelfull.com).'
    );
  }

  if (net.isIP(hostname) && isPrivateIp(hostname)) {
    throw new Error('Alamat IP private atau loopback diblokir.');
  }

  const cachedUntil = validatedHostCache.get(hostname);
  if (cachedUntil && cachedUntil > Date.now()) {
    return parsed;
  }

  try {
    const records = await dns.lookup(hostname, { all: true });
    if (!records.length) {
      throw new Error('Gagal melakukan resolusi DNS pada hostname target.');
    }
    for (const record of records) {
      if (isPrivateIp(record.address)) {
        throw new Error('Hostname target mengarah ke alamat jaringan terbatas.');
      }
    }
    validatedHostCache.set(hostname, Date.now() + DNS_CACHE_TTL_MS);
  } catch (err) {
    if (err instanceof Error && err.message.includes('terbatas')) {
      throw err;
    }
    throw new Error(`Tidak dapat menjangkau host "${hostname}". Periksa nama domain dan coba lagi.`);
  }

  return parsed;
}

export function sanitizeImageUrl(url: string | undefined): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

function buildRequestHeaders(
  options?: ScrapeFetchOptions,
  extraHeaders?: Record<string, string>
): Record<string, string> {
  const safeUa = (options?.userAgent || DEFAULT_USER_AGENT).replace(/[\r\n]/g, '').trim();
  const safeCookie = (options?.cookieHeader || '').replace(/[\r\n]/g, '').trim();

  const headers: Record<string, string> = {
    'User-Agent': safeUa || DEFAULT_USER_AGENT,
    Accept:
      'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9,id;q=0.8',
    'Sec-Fetch-Dest': 'document',
    'Sec-Fetch-Mode': 'navigate',
    'Sec-Fetch-Site': 'none',
    'Sec-Fetch-User': '?1',
    'Upgrade-Insecure-Requests': '1',
    'Cache-Control': 'no-cache',
    ...(extraHeaders || {}),
  };

  if (safeCookie) {
    headers.Cookie = safeCookie;
  }

  return headers;
}

async function fetchHtmlWithCurl(
  url: string,
  headers: Record<string, string>
): Promise<{ html: string; status: number } | null> {
  try {
    const args = [
      '--http2',
      '-sS',
      '-L',
      '--proto',
      '=http,https',
      '--max-time',
      '10',
      '-w',
      '\n__CURL_STATUS__:%{http_code}',
    ];
    for (const [k, v] of Object.entries(headers)) {
      const cleanK = k.replace(/[\r\n:]/g, '');
      const cleanV = v.replace(/[\r\n]/g, '');
      if (cleanK && cleanV) {
        args.push('-H', `${cleanK}: ${cleanV}`);
      }
    }
    args.push(url);

    const { stdout } = await execFileAsync('curl', args, {
      maxBuffer: 8 * 1024 * 1024,
      timeout: 11000,
    });
    const markerIdx = stdout.lastIndexOf('\n__CURL_STATUS__:');
    if (markerIdx === -1) return null;
    const html = stdout.slice(0, markerIdx);
    const status = Number.parseInt(stdout.slice(markerIdx + '\n__CURL_STATUS__:'.length).trim(), 10);
    return { html, status: Number.isNaN(status) ? 500 : status };
  } catch {
    return null;
  }
}

async function fetchHtml(
  url: string,
  options?: ScrapeFetchOptions,
  extraHeaders?: Record<string, string>,
  retries = 2
): Promise<{ html: string; status: number }> {
  const headers = buildRequestHeaders(options, extraHeaders);
  let lastError: unknown = null;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        method: 'GET',
        headers,
        redirect: 'follow',
        signal: controller.signal,
      });
      const html = await res.text();
      if (!isBotBlocked(res.status, html)) {
        return { html, status: res.status };
      }
      // On upstream throttling (429/503), back off and retry instead of spawning curl storms
      if ((res.status === 429 || res.status === 503) && attempt < retries) {
        await new Promise((r) => setTimeout(r, 900 * (attempt + 1)));
        continue;
      }
      // Fallback to curl HTTP/2 TLS stack only for 403/CF challenge
      if (res.status === 403 || html.includes('cf-browser-verification')) {
        const curlRes = await fetchHtmlWithCurl(url, headers);
        if (curlRes && !isBotBlocked(curlRes.status, curlRes.html)) {
          return curlRes;
        }
      }
      return { html, status: res.status };
    } catch (err) {
      lastError = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
        continue;
      }
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Gagal mengambil halaman target.');
}

function isBotBlocked(status: number, html: string): boolean {
  if (status === 403 || status === 429 || status === 503) return true;
  if (
    html.includes('cf-browser-verification') ||
    html.includes('challenges.cloudflare.com') ||
    /<title>\s*Just a moment\.\.\.\s*<\/title>/i.test(html)
  ) {
    return true;
  }
  return false;
}

function resolveUrl(baseUrl: string, href: string | undefined): string {
  if (!href) return '';
  const trimmed = href.trim();
  if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('javascript:')) return '';
  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
      return resolved.toString();
    }
    return '';
  } catch {
    return '';
  }
}

function extractChapterNumber(text: string, fallbackIndex: number): number {
  const match = text.match(/(?:chapter|ch\.?|bab|ep\.?)\s*(\d+(?:\.\d+)?)/i);
  if (match && match[1]) {
    const parsed = Number.parseFloat(match[1]);
    if (!Number.isNaN(parsed) && parsed > 0) return parsed;
  }
  const numOnly = text.match(/\b(\d+)\b/);
  if (numOnly && numOnly[1]) {
    const parsed = Number.parseInt(numOnly[1], 10);
    if (!Number.isNaN(parsed) && parsed > 0 && parsed < 50000) return parsed;
  }
  return fallbackIndex;
}

function inferSiteFromRawHtml(html: string, rawUrl: string): SupportedSite | string {
  if (rawUrl.trim()) {
    try {
      const parsed = new URL(rawUrl.trim());
      const matched = detectSupportedSite(parsed.hostname);
      if (matched) return matched;
    } catch {
      // fall through
    }
  }
  const lower = html.toLowerCase();
  if (lower.includes('readnovelfull.com') || lower.includes('readnovelfull')) return 'readnovelfull.com';
  if (lower.includes('novelfull.com') || lower.includes('novelfull')) return 'novelfull.com';
  if (lower.includes('novelroll.com') || lower.includes('novelroll')) return 'novelroll.com';
  if (lower.includes('novelping.com') || lower.includes('novelping')) return 'novelping.com';
  return 'readnovelfull.com';
}

export function parseNovelIndexHtml(
  html: string,
  baseUrl: string,
  siteName: string,
  durationMs: number
): ScrapePreviewResult {
  const $ = cheerio.load(html);

  const ogTitle = $('meta[property="og:title"]').attr('content')?.trim();
  const hTitle =
    $('.books .desc h3.title, .col-info-desc h3.title, h3.title, .book-info h1, h1')
      .first()
      .text()
      .replace(/\s+/g, ' ')
      .trim() || $('title').text().trim();

  const rawTitle = (hTitle || ogTitle || 'Imported Novel')
    .replace(/\s*[-|–—]\s*(ReadNovelFull|NovelPing|NovelRoll|NovelFull|Read Novel.*).*$/i, '')
    .trim();

  // Extract Author, Genres, Status from ReadNovelFull / NovelPing / NovelRoll .info rows
  let authorName = '';
  const genresSet = new Set<string>();
  let statusText = '';

  $('.info li, .info > div, .info-meta li').each((_, row) => {
    const headingText = $(row).find('h3, strong, span.title, b').first().text().trim().toLowerCase();
    const rowText = $(row).text().replace(/\s+/g, ' ').trim();

    if (headingText.includes('author') || /^author\s*:/i.test(rowText)) {
      const linkText = $(row).find('a').first().text().replace(/\s+/g, ' ').trim();
      const plainText = rowText.replace(/^author\s*:?\s*/i, '').trim();
      if (!authorName && (linkText || plainText)) {
        authorName = linkText || plainText;
      }
    } else if (headingText.includes('genre') || /^genres?\s*:/i.test(rowText)) {
      $(row)
        .find('a')
        .each((__, aEl) => {
          const g = $(aEl).text().replace(/\s+/g, ' ').trim();
          if (g && g.length <= 28) genresSet.add(g);
        });
      if (genresSet.size === 0) {
        rowText
          .replace(/^genres?\s*:?\s*/i, '')
          .split(',')
          .map((g) => g.trim())
          .filter((g) => g && g.length <= 28)
          .forEach((g) => genresSet.add(g));
      }
    } else if (headingText.includes('status') || /^status\s*:/i.test(rowText)) {
      statusText += ` ${rowText.toLowerCase()}`;
    }
  });

  if (!authorName) {
    authorName =
      $('.info a[href*="/author/"], .info a[href*="author="], [itemprop="author"]')
        .first()
        .text()
        .replace(/\s+/g, ' ')
        .trim() ||
      $('meta[name="author"]').attr('content')?.trim() ||
      'Unknown Author';
  }

  if (genresSet.size === 0) {
    $('.info a[href*="/genre/"], .info a[href*="genres/"], a[href*="/genre/"], a[href*="/genres/"], .genres a').each((_, el) => {
      const g = $(el).text().replace(/\s+/g, ' ').trim();
      if (g && g.length <= 28) genresSet.add(g);
    });
  }
  const genres = genresSet.size > 0 ? Array.from(genresSet).slice(0, 6) : ['Fantasy'];

  if (!statusText) {
    statusText = $('.info a.text-primary, .novel-status, .status').text().toLowerCase();
  }
  let status: NovelStatus = 'Ongoing';
  if (statusText.includes('complete') || statusText.includes('finished')) {
    status = 'Completed';
  } else if (statusText.includes('hiatus')) {
    status = 'Hiatus';
  }

  const coverEl = $(
    '.books .book img, .info-holder .book img, .book img, .novel-cover img, aside img, main img[alt]:not([alt=""])'
  ).first();
  const rawCover =
    coverEl.attr('data-src') ||
    coverEl.attr('data-lazy-src') ||
    coverEl.attr('src') ||
    $('meta[property="og:image"]').attr('content');
  const coverUrl = sanitizeImageUrl(resolveUrl(baseUrl, rawCover));

  const synopsisParts: string[] = [];
  const descContainer = $(
    '.desc-text, #tab-description .desc-text, #description, [data-tab="description"], div[itemprop="description"]'
  ).first();
  if (descContainer.length) {
    descContainer.find('p').each((_, pEl) => {
      const txt = $(pEl).text().replace(/\s+/g, ' ').trim();
      if (txt.length > 15) synopsisParts.push(txt);
    });
    if (synopsisParts.length === 0) {
      const htmlWithBreaks = (descContainer.html() || '').replace(/<br\s*\/?>/gi, '\n');
      const $tmp = cheerio.load(`<div>${htmlWithBreaks}</div>`);
      $tmp('div')
        .text()
        .split(/\n+/)
        .map((s) => s.replace(/\s+/g, ' ').trim())
        .filter((s) => s.length > 15)
        .slice(0, 5)
        .forEach((s) => synopsisParts.push(s));
    }
  }
  const ogDesc =
    $('meta[property="og:description"]').attr('content')?.trim() ||
    $('meta[name="description"]').attr('content')?.trim() ||
    '';
  const synopsis =
    synopsisParts.join('\n\n') ||
    ogDesc ||
    `Diimpor otomatis dari ${siteName}.`;

  // Extract TOC chapter links (supports both classic ReadNovelFull and modern NovelRoll/NovelPing layouts)
  const seenUrls = new Set<string>();
  const rawChapters: { number: number; title: string; url: string }[] = [];

  const chapterSelectors = [
    '#list-chapter ul.list-chapter li a',
    'ul.list-chapter li a',
    '#tab-chapters a[href*="/book/"]',
    '#tab-chapters a[href*="chapter"]',
    'select.chapter_jump option',
    'a[href*="/chapter-"]',
    'a[href*="/chapter/"]',
    'a[href*="chapter"]',
  ];

  const isCtaOrForecastLink = (txt: string): boolean => {
    const clean = txt.trim().toLowerCase();
    return (
      !clean ||
      clean.length < 2 ||
      /^(continue|read\s*(last|first)\s*chapter|bookmark|show\s*all\s*chapters|when\s*will\s*chapter|forecast)\b/.test(
        clean
      )
    );
  };

  for (const selector of chapterSelectors) {
    const elements = $(selector);
    if (elements.length === 0) continue;

    elements.each((_, el) => {
      const href = selector.includes('option') ? $(el).attr('value') : $(el).attr('href');
      const resolved = resolveUrl(baseUrl, href);
      if (!resolved || seenUrls.has(resolved)) return;
      if (resolved === baseUrl.split('#')[0]) return;

      const text = $(el).text().replace(/\s+/g, ' ').trim();
      if (isCtaOrForecastLink(text)) return;

      seenUrls.add(resolved);
      rawChapters.push({
        number: extractChapterNumber(text, rawChapters.length + 1),
        title: text,
        url: resolved,
      });
    });

    if (rawChapters.length > 0) break;
  }

  // Sort ascending (NovelRoll displays newest chapter first, Chapter 1 at bottom) & deduplicate by chapter number
  rawChapters.sort((a, b) => a.number - b.number);
  const byNumber = new Map<number, { number: number; title: string; url: string }>();
  for (let i = 0; i < rawChapters.length; i++) {
    const ch = rawChapters[i];
    const num = ch.number > 0 ? ch.number : i + 1;
    if (!byNumber.has(num)) {
      byNumber.set(num, {
        number: num,
        title: ch.title.slice(0, 140),
        url: ch.url,
      });
    }
  }
  const normalizedChapters = Array.from(byNumber.values());

  return {
    siteName,
    targetUrl: baseUrl,
    title: rawTitle,
    authorName,
    coverUrl,
    synopsis,
    genres,
    status,
    detectedChapters: normalizedChapters,
    durationMs,
  };
}

function extractNovelIdFromHtml(html: string): string {
  const $ = cheerio.load(html);
  const dataId =
    $('#rating').attr('data-novel-id') ||
    $('[data-novel-id]').first().attr('data-novel-id') ||
    $('[data-book-id]').first().attr('data-book-id') ||
    $('#novel-id').attr('value') ||
    $('input[name="novelId"]').attr('value');
  if (dataId && /^\d+$/.test(dataId.trim())) {
    return dataId.trim();
  }
  const scriptMatch = html.match(/(?:novelId|bookId|data-novel-id|data-book-id)\s*[:=]\s*['"]?(\d+)['"]?/i);
  return scriptMatch?.[1] || '';
}

async function fetchFullChapterArchive(
  seriesUrl: string,
  seriesHtml: string,
  options?: ScrapeFetchOptions
): Promise<{ number: number; title: string; url: string }[]> {
  const $ = cheerio.load(seriesHtml);
  const parsedBase = new URL(seriesUrl);
  const endpoints: string[] = [];

  // Check explicit "Show all chapters" button attributes (hx-get / data-url / data-href)
  $('button, a').each((_, el) => {
    const txt = $(el).text().trim().toLowerCase();
    if (txt.includes('show all chapters') || txt.includes('all chapters')) {
      const candidate =
        $(el).attr('hx-get') || $(el).attr('data-url') || $(el).attr('data-href') || $(el).attr('href');
      const resolved = resolveUrl(seriesUrl, candidate);
      if (resolved && resolved !== seriesUrl.split('#')[0]) {
        endpoints.push(resolved);
      }
    }
  });

  const novelId = extractNovelIdFromHtml(seriesHtml);
  if (novelId) {
    endpoints.push(
      `${parsedBase.origin}/ajax/chapter-archive?novelId=${encodeURIComponent(novelId)}`,
      `${parsedBase.origin}/ajax/chapter-option?novelId=${encodeURIComponent(novelId)}`,
      `${parsedBase.origin}/ajax-chapter-option?novelId=${encodeURIComponent(novelId)}`
    );
  }
  if (endpoints.length === 0) return [];

  for (const endpoint of endpoints) {
    try {
      const { html, status } = await fetchHtml(endpoint, options, {
        'X-Requested-With': 'XMLHttpRequest',
        Referer: seriesUrl,
      });
      if (status >= 400 || isBotBlocked(status, html)) continue;

      const $toc = cheerio.load(html);
      const seen = new Set<string>();
      const list: { number: number; title: string; url: string }[] = [];

      $toc('ul.list-chapter li a, li a, option').each((_, el) => {
        const tag = el.tagName?.toLowerCase();
        const href = tag === 'option' ? $toc(el).attr('value') : $toc(el).attr('href');
        const resolved = resolveUrl(seriesUrl, href);
        if (!resolved || seen.has(resolved)) return;
        const text = $toc(el).text().replace(/\s+/g, ' ').trim();
        if (!text || text.length < 2) return;
        seen.add(resolved);
        list.push({
          number: extractChapterNumber(text, list.length + 1),
          title: text.slice(0, 140),
          url: resolved,
        });
      });

      if (list.length > 0) {
        list.sort((a, b) => a.number - b.number);
        return list;
      }
    } catch {
      // Try next AJAX endpoint
    }
  }

  return [];
}

function isWatermarkParagraph(text: string): boolean {
  const lower = text.toLowerCase();
  return (
    lower.includes('read latest chapters at novelping') ||
    lower.includes('read latest chapters at novelroll') ||
    lower.includes('read latest chapters at novelfull') ||
    lower.includes('read latest chapters at readnovelfull') ||
    lower.includes('visit novelping.com') ||
    lower.includes('visit novelroll.com') ||
    lower.includes('visit novelfull.com') ||
    lower.includes('visit readnovelfull.com') ||
    lower.includes('if you find any errors') ||
    lower.includes('please let us know so we can fix it') ||
    lower.includes('sponsored ad')
  );
}

export function extractChapterContentFromHtml(
  html: string,
  fallbackTitle: string
): { title: string; paragraphs: string[]; detectedNumber?: number } {
  const $ = cheerio.load(html);

  // Strip noisy/unsafe tags
  $(
    'script, style, noscript, iframe, svg, form, ins, .ads, .advertisement, .ad-container, .unlock-buttons, .chr-nav, #chr-nav-top, #chr-nav-bottom, .chapter-nav, .google-auto-placed, div[id^="pf-"]'
  ).remove();

  const titleSelectors = [
    '.chr-title .chr-text',
    'a.chr-title',
    'h2 .chr-text',
    '.chapter-title',
    'h2 .chapter-text',
    '.chapter-text',
    'h1.entry-title',
    'h2',
    'h1',
  ];
  let title = '';
  for (const sel of titleSelectors) {
    const candidate = $(sel).first().text().replace(/\s+/g, ' ').trim();
    if (candidate) {
      title = candidate;
      break;
    }
  }
  if (!title) title = fallbackTitle;

  const detectedNumber = extractChapterNumber(title, 0) || undefined;

  const contentContainers = [
    '#chr-content',
    '.chr-c',
    '#chapter-content',
    '.chapter-c',
    '.chapter-content',
    'article',
    'main',
    'body',
  ];

  const isDuplicateLeadingHeading = (text: string): boolean => {
    if (!detectedNumber) return false;
    const cleaned = text.replace(/\s+/g, ' ').trim();
    if (cleaned.length > 140) return false;
    return (
      new RegExp(`^(?:chapter|ch\\.?|bab)\\s*${detectedNumber}\\b`, 'i').test(cleaned) &&
      (cleaned.toLowerCase().includes(title.toLowerCase()) ||
        /(?:chapter|ch\.?)\s*\d+\s*[:\-–]/i.test(cleaned))
    );
  };

  let paragraphs: string[] = [];

  for (const selector of contentContainers) {
    const container = $(selector).first();
    if (!container.length) continue;

    const pList: string[] = [];
    container.find('p').each((_, pEl) => {
      const text = $(pEl).text().replace(/\s+/g, ' ').trim();
      if (pList.length === 0 && isDuplicateLeadingHeading(text)) {
        return;
      }
      if (text.length > 8 && !isWatermarkParagraph(text)) {
        pList.push(text);
      }
    });

    if (pList.length >= 2) {
      paragraphs = pList;
      break;
    }

    const withLineBreaks = (container.html() || '').replace(/<br\s*\/?>/gi, '\n');
    const $plain = cheerio.load(`<div>${withLineBreaks}</div>`);
    const splitLines = $plain('div')
      .text()
      .split(/\n+/)
      .map((line) => line.replace(/\s+/g, ' ').trim())
      .filter((line) => line.length > 15 && !isWatermarkParagraph(line));
    if (splitLines.length >= 2) {
      paragraphs = splitLines;
      break;
    }
  }

  return { title, paragraphs, detectedNumber };
}

export function parseRawChapterSnapshots(
  rawChapterHtml: string,
  fallbackStartNumber = 1
): { number: number; title: string; paragraphs: string[]; sourceUrl: string }[] {
  const trimmed = rawChapterHtml.trim();
  if (!trimmed) return [];

  // Allow pasting either 1 full chapter HTML page or multiple concatenated HTML documents
  const chunks = trimmed
    .split(/(?=<!DOCTYPE\s+html|<html[\s>])/i)
    .map((chunk) => chunk.trim())
    .filter((chunk) => chunk.length > 40);

  const docs = chunks.length > 0 ? chunks : [trimmed];
  const results: { number: number; title: string; paragraphs: string[]; sourceUrl: string }[] = [];

  docs.forEach((doc, idx) => {
    const fallbackNum = fallbackStartNumber + idx;
    const extracted = extractChapterContentFromHtml(doc, `Chapter ${fallbackNum}`);
    if (extracted.paragraphs.length > 0) {
      const chapterNum =
        extracted.detectedNumber && extracted.detectedNumber > 0
          ? extracted.detectedNumber
          : fallbackNum;
      results.push({
        number: chapterNum,
        title: extracted.title,
        paragraphs: extracted.paragraphs,
        sourceUrl: 'html-snapshot',
      });
    }
  });

  return results;
}

export function parseScraperBundleInput(
  rawInput: string,
  rawUrl: string
): {
  preview: ScrapePreviewResult;
  bundledChapters: { number: number; title: string; paragraphs: string[]; sourceUrl: string }[];
} | null {
  const trimmed = rawInput.trim();
  if (!trimmed.startsWith('{')) return null;

  try {
    const parsed = JSON.parse(trimmed) as {
      url?: string;
      indexHtml?: string;
      chapters?: {
        number?: number;
        title?: string;
        url?: string;
        html?: string;
        paragraphs?: string[];
      }[];
    };
    if (!parsed || typeof parsed !== 'object' || typeof parsed.indexHtml !== 'string') {
      return null;
    }

    const baseUrl =
      typeof parsed.url === 'string' && parsed.url.trim()
        ? parsed.url.trim()
        : rawUrl.trim() || 'https://novelroll.com/book/imported-novel';
    const siteName = inferSiteFromRawHtml(parsed.indexHtml, baseUrl);
    const preview = parseNovelIndexHtml(parsed.indexHtml, baseUrl, siteName, 1);

    const bundledChapters: {
      number: number;
      title: string;
      paragraphs: string[];
      sourceUrl: string;
    }[] = [];

    if (Array.isArray(parsed.chapters)) {
      parsed.chapters.forEach((ch, idx) => {
        const chNum =
          typeof ch.number === 'number' && ch.number > 0 ? ch.number : idx + 1;
        const chTitle =
          typeof ch.title === 'string' && ch.title.trim()
            ? ch.title.trim()
            : `Chapter ${chNum}`;
        const chUrl =
          typeof ch.url === 'string' && ch.url.trim() ? ch.url.trim() : baseUrl;

        let paragraphs: string[] = [];
        let resolvedTitle = chTitle;

        if (Array.isArray(ch.paragraphs) && ch.paragraphs.length > 0) {
          paragraphs = ch.paragraphs
            .map((p) => String(p || '').replace(/\s+/g, ' ').trim())
            .filter((p) => p.length > 8 && !isWatermarkParagraph(p));
        } else if (typeof ch.html === 'string' && ch.html.trim().length > 20) {
          const extracted = extractChapterContentFromHtml(ch.html, chTitle);
          paragraphs = extracted.paragraphs;
          if (extracted.title) resolvedTitle = extracted.title;
        }

        if (paragraphs.length > 0) {
          bundledChapters.push({
            number: chNum,
            title: resolvedTitle.slice(0, 140),
            paragraphs,
            sourceUrl: chUrl,
          });
        }
      });
    }

    if (bundledChapters.length > 0 && preview.detectedChapters.length < bundledChapters.length) {
      preview.detectedChapters = bundledChapters.map((c) => ({
        number: c.number,
        title: c.title,
        url: c.sourceUrl,
      }));
    }

    return { preview, bundledChapters };
  } catch {
    return null;
  }
}

export async function previewTargetNovel(
  rawUrl: string,
  rawHtmlOverride?: string,
  fetchOptions?: ScrapeFetchOptions
): Promise<ScrapePreviewResult> {
  const startedAt = Date.now();

  if (rawHtmlOverride && rawHtmlOverride.trim().length > 40) {
    const bundle = parseScraperBundleInput(rawHtmlOverride, rawUrl);
    if (bundle) {
      bundle.preview.durationMs = Math.max(1, Date.now() - startedAt);
      return bundle.preview;
    }

    let baseUrl = 'https://novelping.com/book/imported-novel';
    const siteName = inferSiteFromRawHtml(rawHtmlOverride, rawUrl);
    if (rawUrl.trim()) {
      try {
        const parsed = new URL(rawUrl.trim());
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          baseUrl = parsed.toString();
        }
      } catch {
        // Keep default baseUrl
      }
    }
    return parseNovelIndexHtml(rawHtmlOverride, baseUrl, siteName, Date.now() - startedAt);
  }

  const parsedUrl = await validateExternalUrl(rawUrl);
  const siteName = detectSupportedSite(parsedUrl.hostname) || 'novelping.com';

  const { html, status } = await fetchHtml(parsedUrl.toString(), fetchOptions);
  const durationMs = Date.now() - startedAt;

  if (isBotBlocked(status, html)) {
    return {
      siteName,
      targetUrl: parsedUrl.toString(),
      title: `Protected Target (${siteName})`,
      authorName: 'Unknown',
      coverUrl: '',
      synopsis: '',
      genres: ['Fantasy'],
      status: 'Ongoing',
      detectedChapters: [],
      durationMs,
      blockedByRemote: true,
      diagnosticMessage: `${siteName} memblokir IP server cloud dengan Cloudflare (HTTP ${status}), meskipun di browser laptop Anda situs ini terbuka normal tanpa captcha. Solusi: gunakan tombol "Mode Manual / Bypass Cloudflare" di bawah untuk mengimpor file .json hasil Script Browser Laptop (paling cepat untuk banyak chapter) atau paste View Page Source HTML.`,
    };
  }

  if (status >= 400) {
    throw new Error(`${siteName} merespons dengan HTTP ${status}.`);
  }

  const parsed = parseNovelIndexHtml(html, parsedUrl.toString(), siteName, durationMs);
  const fullToc = await fetchFullChapterArchive(parsedUrl.toString(), html, fetchOptions);
  if (fullToc.length > parsed.detectedChapters.length) {
    parsed.detectedChapters = fullToc;
  }
  parsed.durationMs = Date.now() - startedAt;
  return parsed;
}

async function runConcurrent<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;

  async function next(): Promise<void> {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx], idx);
    }
  }

  const poolSize = Math.min(Math.max(1, concurrency), items.length || 1);
  await Promise.all(Array.from({ length: poolSize }, () => next()));
  return results;
}

export async function scrapeChaptersBatch(
  chapters: { number: number; title: string; url: string }[],
  concurrency = 6,
  fetchOptions?: ScrapeFetchOptions
): Promise<{
  scraped: { number: number; title: string; paragraphs: string[]; sourceUrl: string }[];
  failedCount: number;
  blockedCount: number;
  durationMs: number;
}> {
  const startedAt = Date.now();
  let failedCount = 0;
  let blockedCount = 0;

  const outcomes = await runConcurrent(chapters, concurrency, async (ch) => {
    try {
      const validUrl = await validateExternalUrl(ch.url);
      const { html, status } = await fetchHtml(validUrl.toString(), fetchOptions);
      if (isBotBlocked(status, html)) {
        failedCount++;
        blockedCount++;
        return null;
      }
      if (status >= 400) {
        failedCount++;
        return null;
      }
      const extracted = extractChapterContentFromHtml(html, ch.title);
      if (extracted.paragraphs.length === 0) {
        failedCount++;
        return null;
      }
      return {
        number: ch.number,
        title: extracted.title,
        paragraphs: extracted.paragraphs,
        sourceUrl: validUrl.toString(),
      };
    } catch {
      failedCount++;
      return null;
    }
  });

  const scraped = outcomes.filter((item): item is NonNullable<typeof item> => item !== null);
  return {
    scraped,
    failedCount,
    blockedCount,
    durationMs: Date.now() - startedAt,
  };
}

export function buildPaginatedListingUrl(baseListingUrl: string, pageNumber: number): string {
  const parsed = new URL(baseListingUrl.trim());
  parsed.searchParams.set('page', String(Math.max(1, Math.floor(pageNumber))));
  return parsed.toString();
}

export async function scrapeLatestReleaseListingPage(
  listingUrl: string,
  fetchOptions?: ScrapeFetchOptions
): Promise<{
  pageUrl: string;
  novels: { title: string; url: string; isCompletedHint: boolean }[];
}> {
  const validUrl = await validateExternalUrl(listingUrl);
  const { html, status } = await fetchHtml(validUrl.toString(), fetchOptions);

  if (isBotBlocked(status, html)) {
    throw new Error(`Situs listing memblokir akses server (HTTP ${status}).`);
  }
  if (status >= 400) {
    throw new Error(`Halaman listing merespons dengan HTTP ${status}.`);
  }

  const $ = cheerio.load(html);
  const seenUrls = new Set<string>();
  const novels: { title: string; url: string; isCompletedHint: boolean }[] = [];

  // Target strictly the main "Latest Release Novels" list container, excluding sidebar widgets
  let rows = $('.col-novel-main.archive .list-novel .row');
  if (rows.length === 0) {
    rows = $('.col-novel-main .list-novel:not(.list-side) .row');
  }
  if (rows.length === 0) {
    rows = $('.list-novel:not(.list-side) .row');
  }

  rows.each((_, row) => {
    const linkEl = $(row).find('h3.novel-title a, h3 a').first();
    const href = linkEl.attr('href');
    const resolved = resolveUrl(validUrl.toString(), href);
    if (!resolved || seenUrls.has(resolved)) return;

    const title = (linkEl.attr('title') || linkEl.text()).replace(/\s+/g, ' ').trim();
    if (!title) return;

    seenUrls.add(resolved);
    const isCompletedHint = $(row).find('.label-full, .full-label').length > 0;
    novels.push({
      title,
      url: resolved,
      isCompletedHint,
    });
  });

  return {
    pageUrl: validUrl.toString(),
    novels,
  };
}

