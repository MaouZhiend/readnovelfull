export type NovelStatus = 'Ongoing' | 'Completed' | 'Hiatus';
export type ChapterStatus = 'published' | 'draft';
export type ReaderTheme = 'light' | 'sepia' | 'dark';
export type UserRole = 'reader' | 'author' | 'admin';
export type AccountStatus = 'active' | 'pending' | 'rejected';
export type SiteLanguage = 'en' | 'id';
export type AdSlotType =
  | 'header_leaderboard'
  | 'home_section_top'
  | 'home_section_bottom'
  | 'sidebar_rectangle'
  | 'in_feed_native'
  | 'novel_info_top'
  | 'novel_info_bottom'
  | 'directory_below_filter'
  | 'directory_above_pagination'
  | 'chapter_top'
  | 'chapter_bottom';

export type AdFormat = 'banner' | 'script';
export type PopularTimeframe = 'today' | 'week' | 'month' | 'all';
export type DiceBearStyleId =
  | 'adventurer'
  | 'avataaars'
  | 'bottts-neutral'
  | 'fun-emoji'
  | 'lorelei'
  | 'micah'
  | 'notionists'
  | 'open-peeps'
  | 'pixel-art'
  | 'thumbs';

export interface SiteSettings {
  siteTitle: string;
  tagline: string;
  logoUrl: string;
  faviconUrl: string;
  metaDescription: string;
  defaultLanguage: SiteLanguage;
  latestReleasesPerPage: number;
  sliderLimit: number;
  allowRegistration: boolean;
  requireAuthorApproval: boolean;
  googleVerification: string;
  bingVerification: string;
  yandexVerification: string;
  adsEnabled: boolean;
  vipMonthlyPrice: string;
  footerText: string;
  footerCustomScript: string;
}

export interface AdItem {
  id: string;
  name: string;
  slot: AdSlotType;
  adFormat: AdFormat;
  title: string;
  description: string;
  ctaLabel: string;
  targetUrl: string;
  imageUrl?: string;
  scriptCode?: string;
  active: boolean;
  impressions: number;
  clicks: number;
  createdAt: string;
}

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  status: AccountStatus;
  authorId?: string;
  avatarStyle?: DiceBearStyleId;
  avatarSeed?: string;
  specialty?: string;
  bio?: string;
  isPaidMember?: boolean;
  membershipTier?: 'free' | 'vip';
  paidSince?: string;
  vipExpiresAt?: string;
  vipPlan?: 'monthly' | 'annual' | 'custom' | 'lifetime';
  vipExpired?: boolean;
  preferredTranslateLanguage?: string;
  followedNovelIds?: string[];
  createdAt: string;
  reviewedAt?: string;
}

export interface CommentItem {
  id: string;
  targetType: 'novel' | 'chapter';
  novelId: string;
  chapterId?: string;
  chapterNumber?: number;
  userId: string;
  userName: string;
  userRole: UserRole;
  avatarStyle?: DiceBearStyleId;
  avatarSeed?: string;
  isPaidMember?: boolean;
  body: string;
  createdAt: string;
}

export interface Author {
  id: string;
  name: string;
  handle: string;
  avatarUrl: string;
  avatarStyle?: DiceBearStyleId;
  avatarSeed?: string;
  bio: string;
  specialty: string;
  location: string;
  releaseSchedule: string;
  joinedAt: string;
  followersCount: number;
  isFollowed: boolean;
  socials: {
    website?: string;
    twitter?: string;
    kofi?: string;
  };
  guestbookNotes?: {
    id: string;
    readerName: string;
    message: string;
    createdAt: string;
  }[];
}

export interface ChapterSummary {
  id: string;
  novelId: string;
  number: number;
  title: string;
  slug: string;
  wordCount: number;
  status: ChapterStatus;
  publishedAt: string;
  views: number;
  sourceUrl?: string;
}

export interface Chapter extends ChapterSummary {
  content: string[];
}

export interface Novel {
  id: string;
  slug: string;
  title: string;
  altTitle?: string;
  authorId: string;
  translatorName?: string;
  coverUrl: string;
  bigCoverUrl?: string;
  coverAccent: string;
  synopsis: string;
  genres: string[];
  status: NovelStatus;
  rating: number;
  views: number;
  followersCount: number;
  isBookmarked: boolean;
  featured?: boolean;
  sourceSite?: string;
  sourceUrl?: string;
  autoSync?: boolean;
  lastScrapedAt?: string;
  dailyViews?: Record<string, number>;
  createdAt: string;
  updatedAt: string;
}

export interface NovelWithMeta extends Novel {
  author: Author;
  chapterCount: number;
  latestChapters: ChapterSummary[];
  popularStats: {
    today: number;
    week: number;
    month: number;
    all: number;
  };
}

export interface NovelDetailResponse {
  novel: Novel;
  author: Author;
  chapters: ChapterSummary[];
}

export interface ReadingHistoryItem {
  novelId: string;
  novelSlug: string;
  novelTitle: string;
  coverUrl: string;
  coverAccent: string;
  chapterNumber: number;
  chapterTitle: string;
  scrollPercentage: number;
  scrollY: number;
  lastParagraphIndex: number;
  updatedAt: string;
}

export interface ReaderNotification {
  id: string;
  type: 'new_chapter' | 'scraper_sync' | 'author_update';
  novelId: string;
  novelSlug: string;
  novelTitle: string;
  coverUrl: string;
  chapterNumber: number;
  chapterTitle: string;
  authorName: string;
  message: string;
  createdAt: string;
  isRead: boolean;
  readByUserIds?: string[];
}

export interface CacheStatus {
  cacheVersion: number;
  entriesCount: number;
  hits: number;
  misses: number;
  ttlSeconds: number;
  lastPurgedAt: string;
}

export interface WatchlistCronStatus {
  enabled: boolean;
  intervalHours: number;
  isRunning: boolean;
  lastRunAt?: string;
  nextRunAt?: string;
  lastDurationMs?: number;
  lastSummary?: {
    checkedNovels: number;
    updatedNovels: number;
    upToDateNovels: number;
    newChaptersAdded: number;
    failedNovels: number;
  };
}

export interface ScraperJob {
  id: string;
  targetUrl: string;
  siteName: string;
  status: 'completed' | 'partial' | 'failed';
  novelTitle: string;
  chaptersScraped: number;
  durationMs: number;
  chaptersPerSec: number;
  createdAt: string;
  notes?: string;
}

export interface ScrapePreviewResult {
  siteName: string;
  targetUrl: string;
  title: string;
  authorName: string;
  coverUrl: string;
  synopsis: string;
  genres: string[];
  status: NovelStatus;
  detectedChapters: {
    number: number;
    title: string;
    url: string;
  }[];
  durationMs: number;
  blockedByRemote?: boolean;
  diagnosticMessage?: string;
}

export interface FullCrawlLogItem {
  time: string;
  page: number;
  title: string;
  url: string;
  status: NovelStatus;
  watchlisted: boolean;
  chaptersImported: number;
  action: 'saved' | 'skipped' | 'failed';
  message?: string;
}

export interface FullCrawlStatus {
  state: 'idle' | 'running' | 'stopping' | 'completed' | 'stopped' | 'failed';
  listingBaseUrl: string;
  startPage: number;
  endPage: number;
  currentPage: number;
  pagesProcessed: number;
  totalPages: number;
  novelsFoundOnPage: number;
  novelsProcessed: number;
  novelsSkipped: number;
  novelsFailed: number;
  completedSavedCount: number;
  ongoingWatchedCount: number;
  chaptersImportedCount: number;
  currentNovelTitle?: string;
  currentNovelStatus?: NovelStatus;
  currentNovelUrl?: string;
  startedAt?: string;
  updatedAt?: string;
  finishedAt?: string;
  lastError?: string;
  recentLogs: FullCrawlLogItem[];
}

export interface DashboardStats {
  totalNovels: number;
  publishedChapters: number;
  draftChapters: number;
  totalViews: number;
  unreadNotifications: number;
  totalScraperJobs: number;
  dailyTraffic: {
    label: string;
    reads: number;
    releases: number;
  }[];
  topNovels: {
    id: string;
    slug: string;
    title: string;
    authorName: string;
    chapters: number;
    views: number;
    status: NovelStatus;
  }[];
}
