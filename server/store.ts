import fs from 'fs';
import path from 'path';
import type {
  AccountStatus,
  AdItem,
  AdSlotType,
  Author,
  Chapter,
  CommentItem,
  DiceBearStyleId,
  Novel,
  ReaderNotification,
  ReadingHistoryItem,
  ScraperJob,
  SiteSettings,
  UserAccount,
  UserRole,
} from '../src/types.ts';

export interface StoredUser {
  id: string;
  name: string;
  email: string;
  passwordHash: string | null;
  role: UserRole;
  status: AccountStatus;
  authorId?: string;
  avatarStyle?: DiceBearStyleId;
  avatarSeed?: string;
  specialty?: string;
  bio?: string;
  isPaidMember?: boolean;
  paidSince?: string;
  vipExpiresAt?: string;
  vipPlan?: 'monthly' | 'annual' | 'custom' | 'lifetime';
  preferredTranslateLanguage?: string;
  followedNovelIds?: string[];
  createdAt: string;
  reviewedAt?: string;
}

export function isVipActive(
  user?: { isPaidMember?: boolean; vipExpiresAt?: string } | null
): boolean {
  if (!user?.isPaidMember) return false;
  if (!user.vipExpiresAt) return true;
  const exp = new Date(user.vipExpiresAt).getTime();
  return !Number.isNaN(exp) && exp > Date.now();
}

export function toPublicUser(user: StoredUser): UserAccount {
  const activeVip = isVipActive(user);
  const expMs = user.vipExpiresAt ? new Date(user.vipExpiresAt).getTime() : NaN;
  const vipExpired = Boolean(user.isPaidMember && user.vipExpiresAt && !Number.isNaN(expMs) && expMs <= Date.now());
  const defaultAvatarStyle: DiceBearStyleId =
    user.role === 'admin'
      ? 'bottts-neutral'
      : user.role === 'author'
      ? 'lorelei'
      : 'adventurer';
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status,
    authorId: user.authorId,
    avatarStyle: user.avatarStyle || defaultAvatarStyle,
    avatarSeed: user.avatarSeed || user.id || user.email || user.name,
    specialty: user.specialty,
    bio: user.bio,
    isPaidMember: activeVip,
    membershipTier: activeVip ? 'vip' : 'free',
    paidSince: user.paidSince,
    vipExpiresAt: user.vipExpiresAt,
    vipPlan: user.vipPlan,
    vipExpired,
    preferredTranslateLanguage: user.preferredTranslateLanguage || 'site',
    followedNovelIds: Array.isArray(user.followedNovelIds) ? user.followedNovelIds : [],
    createdAt: user.createdAt,
    reviewedAt: user.reviewedAt,
  };
}

export interface DatabaseSchema {
  adminCredentialHash?: string;
  adminFollowedNovelIds?: string[];
  adminTranslateLanguage?: string;
  adminAvatarStyle?: DiceBearStyleId;
  adminAvatarSeed?: string;
  migratedAdSlotsV2?: boolean;
  migratedAdSlotsV3?: boolean;
  settings: SiteSettings;
  ads: AdItem[];
  users: StoredUser[];
  authors: Author[];
  novels: Novel[];
  chapters: Chapter[];
  comments: CommentItem[];
  notifications: ReaderNotification[];
  readingHistory: ReadingHistoryItem[];
  scraperJobs: ScraperJob[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const CHAPTERS_DIR = path.join(DATA_DIR, 'chapters');
const TRANSLATIONS_DIR = path.join(DATA_DIR, 'translations');
const DB_PATH = path.join(DATA_DIR, 'db.json');

const MAX_SHARD_CACHE = 48;
const chapterShardCache = new Map<string, Record<string, string[]>>();

export interface StoredChapterTranslation {
  translatedTitle: string;
  content: string[];
  targetLanguage: string;
  contentHash: string;
  updatedAt: string;
}

const MAX_TRANSLATION_SHARD_CACHE = 48;
const translationShardCache = new Map<string, Record<string, StoredChapterTranslation>>();

function getChapterShardPath(novelId: string): string {
  const safeId = novelId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return path.join(CHAPTERS_DIR, `${safeId}.json`);
}

function getTranslationShardPath(novelId: string): string {
  const safeId = novelId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return path.join(TRANSLATIONS_DIR, `${safeId}.json`);
}

function readNovelTranslationShard(novelId: string): Record<string, StoredChapterTranslation> {
  const cached = translationShardCache.get(novelId);
  if (cached) {
    translationShardCache.delete(novelId);
    translationShardCache.set(novelId, cached);
    return cached;
  }

  let data: Record<string, StoredChapterTranslation> = {};
  const shardPath = getTranslationShardPath(novelId);
  if (fs.existsSync(shardPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(shardPath, 'utf-8'));
      if (parsed && typeof parsed === 'object') {
        data = parsed as Record<string, StoredChapterTranslation>;
      }
    } catch {
      data = {};
    }
  }

  if (translationShardCache.size >= MAX_TRANSLATION_SHARD_CACHE) {
    const oldest = translationShardCache.keys().next().value;
    if (oldest) translationShardCache.delete(oldest);
  }
  translationShardCache.set(novelId, data);
  return data;
}

function writeNovelTranslationShard(
  novelId: string,
  data: Record<string, StoredChapterTranslation>
): void {
  if (!fs.existsSync(TRANSLATIONS_DIR)) {
    fs.mkdirSync(TRANSLATIONS_DIR, { recursive: true });
  }
  if (translationShardCache.size >= MAX_TRANSLATION_SHARD_CACHE && !translationShardCache.has(novelId)) {
    const oldest = translationShardCache.keys().next().value;
    if (oldest) translationShardCache.delete(oldest);
  }
  translationShardCache.set(novelId, data);

  const shardPath = getTranslationShardPath(novelId);
  const tmpPath = `${shardPath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data), 'utf-8');
  fs.renameSync(tmpPath, shardPath);
}

export function getCachedChapterTranslation(
  novelId: string,
  chapterId: string,
  targetLanguage: string,
  contentHash: string
): StoredChapterTranslation | null {
  const shard = readNovelTranslationShard(novelId);
  const entry = shard[`${chapterId}:${targetLanguage}`];
  if (
    entry &&
    entry.contentHash === contentHash &&
    Array.isArray(entry.content) &&
    entry.content.length > 0
  ) {
    return entry;
  }
  return null;
}

export function saveChapterTranslation(
  novelId: string,
  chapterId: string,
  targetLanguage: string,
  contentHash: string,
  translatedTitle: string,
  content: string[]
): void {
  const shard = readNovelTranslationShard(novelId);
  shard[`${chapterId}:${targetLanguage}`] = {
    translatedTitle,
    content,
    targetLanguage,
    contentHash,
    updatedAt: new Date().toISOString(),
  };
  writeNovelTranslationShard(novelId, shard);
}

export function deleteChapterTranslations(novelId: string, chapterId: string): void {
  const shard = readNovelTranslationShard(novelId);
  const prefix = `${chapterId}:`;
  let changed = false;
  for (const key of Object.keys(shard)) {
    if (key.startsWith(prefix)) {
      delete shard[key];
      changed = true;
    }
  }
  if (changed) {
    writeNovelTranslationShard(novelId, shard);
  }
}

export function deleteAllNovelTranslations(novelId: string): void {
  translationShardCache.delete(novelId);
  const shardPath = getTranslationShardPath(novelId);
  if (fs.existsSync(shardPath)) {
    try {
      fs.unlinkSync(shardPath);
    } catch {
      // Ignore unlink failure
    }
  }
}

function readNovelChapterShard(novelId: string): Record<string, string[]> {
  const cached = chapterShardCache.get(novelId);
  if (cached) {
    // Refresh LRU order
    chapterShardCache.delete(novelId);
    chapterShardCache.set(novelId, cached);
    return cached;
  }

  let data: Record<string, string[]> = {};
  const shardPath = getChapterShardPath(novelId);
  if (fs.existsSync(shardPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(shardPath, 'utf-8'));
      if (parsed && typeof parsed === 'object') {
        data = parsed as Record<string, string[]>;
      }
    } catch {
      data = {};
    }
  }

  if (chapterShardCache.size >= MAX_SHARD_CACHE) {
    const oldest = chapterShardCache.keys().next().value;
    if (oldest) chapterShardCache.delete(oldest);
  }
  chapterShardCache.set(novelId, data);
  return data;
}

function writeNovelChapterShard(novelId: string, data: Record<string, string[]>): void {
  if (!fs.existsSync(CHAPTERS_DIR)) {
    fs.mkdirSync(CHAPTERS_DIR, { recursive: true });
  }
  if (chapterShardCache.size >= MAX_SHARD_CACHE && !chapterShardCache.has(novelId)) {
    const oldest = chapterShardCache.keys().next().value;
    if (oldest) chapterShardCache.delete(oldest);
  }
  chapterShardCache.set(novelId, data);

  const shardPath = getChapterShardPath(novelId);
  const tmpPath = `${shardPath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data), 'utf-8');
  fs.renameSync(tmpPath, shardPath);
}

export function getChapterContent(
  novelId: string,
  chapterId: string,
  inlineFallback?: string[]
): string[] {
  const shard = readNovelChapterShard(novelId);
  const stored = shard[chapterId];
  if (Array.isArray(stored) && stored.length > 0) {
    return stored;
  }
  return Array.isArray(inlineFallback) ? inlineFallback : [];
}

export function saveChapterContent(
  novelId: string,
  chapterId: string,
  content: string[]
): void {
  const shard = readNovelChapterShard(novelId);
  shard[chapterId] = content;
  writeNovelChapterShard(novelId, shard);
}

export function saveNovelChaptersBatch(
  novelId: string,
  entries: { chapterId: string; content: string[] }[]
): void {
  if (entries.length === 0) return;
  const shard = readNovelChapterShard(novelId);
  for (const item of entries) {
    shard[item.chapterId] = item.content;
  }
  writeNovelChapterShard(novelId, shard);
}

export function deleteChapterContent(novelId: string, chapterId: string): void {
  const shard = readNovelChapterShard(novelId);
  if (chapterId in shard) {
    delete shard[chapterId];
    writeNovelChapterShard(novelId, shard);
  }
}

export function deleteAllNovelChapterContents(novelId: string): void {
  chapterShardCache.delete(novelId);
  const shardPath = getChapterShardPath(novelId);
  if (fs.existsSync(shardPath)) {
    try {
      fs.unlinkSync(shardPath);
    } catch {
      // Ignore unlink failure
    }
  }
}

function minutesAgo(mins: number): string {
  return new Date(Date.now() - mins * 60 * 1000).toISOString();
}

function hoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 3600 * 1000).toISOString();
}

function daysAgo(days: number): string {
  return new Date(Date.now() - days * 86400 * 1000).toISOString();
}

export function getDayKey(daysBack = 0): string {
  const d = new Date(Date.now() - daysBack * 86400 * 1000);
  return d.toISOString().slice(0, 10);
}

function buildSeededDailyViews(
  todayBase: number,
  weekDailyBase: number,
  monthDailyBase: number
): Record<string, number> {
  const map: Record<string, number> = {};
  for (let i = 0; i < 30; i++) {
    const key = getDayKey(i);
    if (i === 0) {
      map[key] = todayBase;
    } else if (i < 7) {
      map[key] = Math.max(10, Math.round(weekDailyBase * (0.85 + ((i * 7) % 5) * 0.08)));
    } else {
      map[key] = Math.max(10, Math.round(monthDailyBase * (0.8 + ((i * 3) % 6) * 0.08)));
    }
  }
  return map;
}

function createInitialData(): DatabaseSchema {
  const authors: Author[] = [
    {
      id: 'author-elena',
      name: 'Elena Vance',
      handle: '@elenavance',
      avatarUrl: '/src/assets/images/avatar_author_elena_1796328873696.jpg',
      bio: 'Translator and serial novelist specializing in atmospheric court intrigue, clockwork fantasy, and slow-burn character studies. Translating Asian webnovels since 2021 with careful cultural footnotes.',
      specialty: 'Romantic Fantasy · Historical Translation',
      location: 'Melbourne, Australia',
      releaseSchedule: 'Mon, Wed, Fri at 18:00 UTC',
      joinedAt: '2023-04-12T00:00:00.000Z',
      followersCount: 14820,
      isFollowed: true,
      socials: {
        website: 'https://katharealm.example/elena',
        twitter: '@elenavance_tl',
        kofi: 'ko-fi.com/elenavance',
      },
      guestbookNotes: [
        {
          id: 'note-1',
          readerName: 'Mikael R.',
          message: 'Your translation footnotes in Chapter 3 of Clockwork Duchess made the banquet politics so vivid!',
          createdAt: hoursAgo(6),
        },
        {
          id: 'note-2',
          readerName: 'SoraLin',
          message: 'Thank you for keeping the Bamboo Courtyard chapters so consistent every week.',
          createdAt: daysAgo(2),
        },
      ],
    },
    {
      id: 'author-kenji',
      name: 'Kenji Takahashi',
      handle: '@kenjitakahashi',
      avatarUrl: '/src/assets/images/avatar_author_kenji_1796328873603.jpg',
      bio: 'Architect by day, cultivation and hard-magic systems author by night. Focused on tight worldbuilding, earned power progression, and tactical duels where wits matter more than brute force.',
      specialty: 'Xianxia · Hard Progression Fantasy',
      location: 'Kyoto, Japan',
      releaseSchedule: 'Daily chapters at 12:00 UTC',
      joinedAt: '2022-11-08T00:00:00.000Z',
      followersCount: 28410,
      isFollowed: true,
      socials: {
        website: 'https://katharealm.example/kenji',
        twitter: '@kenji_novels',
      },
      guestbookNotes: [
        {
          id: 'note-3',
          readerName: 'ArjunV',
          message: 'The sword intent mechanics in Twin Moons are the cleanest magic system I have read all year.',
          createdAt: hoursAgo(14),
        },
      ],
    },
    {
      id: 'author-linmei',
      name: 'Lin Mei',
      handle: '@linmei_ink',
      avatarUrl: '',
      bio: 'Independent webnovel author crafting cosmic tower mysteries and quiet slice-of-life chronicles. Lover of crisp prose, botanical lore, and labyrinthine architecture.',
      specialty: 'Mystery · Sci-Fi Tower · Slice of Life',
      location: 'Taipei, Taiwan',
      releaseSchedule: 'Tue, Thu, Sat at 15:00 UTC',
      joinedAt: '2024-01-19T00:00:00.000Z',
      followersCount: 9640,
      isFollowed: false,
      socials: {
        website: 'https://katharealm.example/linmei',
      },
      guestbookNotes: [],
    },
  ];

  const novels: Novel[] = [
    {
      id: 'novel-1',
      slug: 'chronicles-of-the-twin-moon-blade',
      title: 'Chronicles of the Twin Moon Blade',
      altTitle: 'Shuangyue Jianji',
      authorId: 'author-kenji',
      translatorName: 'Kenji Takahashi',
      coverUrl: '/src/assets/images/cover_celestial_sword_1796328872014.jpg',
      coverAccent: '#1E3A5F',
      synopsis:
        'Exiled from the Jade Meridian Sect with a fractured dantian and a dull iron scabbard, Shen Yue ascends the misty ridges of Mount Cang under the rare alignment of twin silver moons. What begins as a desperate hunt for spirit herbs unravels an ancient covenant etched into the clouds—where every sword form carries the memory of a fallen sovereign.',
      genres: ['Xianxia', 'Action', 'Martial Arts', 'Adventure'],
      status: 'Ongoing',
      rating: 4.9,
      views: 412850,
      followersCount: 18420,
      isBookmarked: true,
      featured: true,
      sourceSite: 'Original Series',
      autoSync: false,
      dailyViews: buildSeededDailyViews(4280, 4950, 4100),
      createdAt: daysAgo(120),
      updatedAt: minutesAgo(18),
    },
    {
      id: 'novel-2',
      slug: 'the-clockwork-duchess-observatory',
      title: "The Clockwork Duchess's Observatory",
      altTitle: 'Lady of Brass and White Roses',
      authorId: 'author-elena',
      translatorName: 'Elena Vance',
      coverUrl: '/src/assets/images/cover_clockwork_duchess_1796328872769.jpg',
      coverAccent: '#2D3A6E',
      synopsis:
        'When Lady Vivienne inherits an abandoned glass conservatory at the edge of the High Crown estate, she discovers a celestial astrolabe that rewrites thirty minutes of past time each midnight. Armed with ledger books, brass gears, and quiet resolve, she must untangle a succession conspiracy before winter solstice.',
      genres: ['Romance', 'Fantasy', 'Mystery', 'Historical'],
      status: 'Ongoing',
      rating: 4.8,
      views: 289400,
      followersCount: 13950,
      isBookmarked: true,
      featured: false,
      sourceSite: 'LazyGirl Edition',
      autoSync: false,
      dailyViews: buildSeededDailyViews(6840, 4320, 3400),
      createdAt: daysAgo(90),
      updatedAt: hoursAgo(2),
    },
    {
      id: 'novel-3',
      slug: 'architect-of-the-obsidian-sea',
      title: 'Architect of the Obsidian Sea',
      altTitle: 'Floor Zero Protocols',
      authorId: 'author-linmei',
      translatorName: 'Lin Mei',
      coverUrl: '/src/assets/images/cover_abyssal_architect_1796328872103.jpg',
      coverAccent: '#0F172A',
      synopsis:
        'Above a mirror-still silver ocean rises a needle of black stone whose interior disobeys Euclidean geometry. Drafted as a structural surveyor for the Seventh Expedition, Rowan discovers that the tower is not a ruin—it is an unfinished machine waiting for a blueprint only the dead remember.',
      genres: ['Sci-Fi', 'Mystery', 'Psychological', 'Tower'],
      status: 'Ongoing',
      rating: 4.9,
      views: 198320,
      followersCount: 9120,
      isBookmarked: false,
      featured: false,
      sourceSite: 'Original Series',
      autoSync: false,
      dailyViews: buildSeededDailyViews(5190, 6120, 2900),
      createdAt: daysAgo(65),
      updatedAt: hoursAgo(5),
    },
    {
      id: 'novel-4',
      slug: 'morning-tea-at-bamboo-apothecary',
      title: 'Morning Tea at Bamboo Apothecary',
      altTitle: 'Qingzhu Yaopu',
      authorId: 'author-elena',
      translatorName: 'Elena Vance',
      coverUrl: '/src/assets/images/cover_bamboo_apothecary_1796328872421.jpg',
      coverAccent: '#3F6212',
      synopsis:
        'Leaving behind the clamorous imperial capital, former court physician Su Wan opens a modest timber apothecary flanked by wild bamboo. Between drying chrysanthemum blossoms, brewing roasted oolong, and tending weary travelers, quiet secrets of the valley slowly come knocking at her courtyard gate.',
      genres: ['Slice of Life', 'Historical', 'Mystery', 'Cozy'],
      status: 'Completed',
      rating: 4.7,
      views: 342190,
      followersCount: 16210,
      isBookmarked: false,
      featured: false,
      sourceSite: 'LazyGirl Edition',
      autoSync: false,
      dailyViews: buildSeededDailyViews(3150, 3890, 5850),
      createdAt: daysAgo(210),
      updatedAt: hoursAgo(11),
    },
    {
      id: 'novel-5',
      slug: 'ashen-ledger-of-the-ninth-guild',
      title: 'Ashen Ledger of the Ninth Guild',
      altTitle: 'Chronicle of Iron Scales',
      authorId: 'author-kenji',
      translatorName: 'Kenji Takahashi',
      coverUrl: '',
      coverAccent: '#7C2D12',
      synopsis:
        'In a port city governed by debt-magic and maritime contracts, an apprentice auditor inherits a blackened ledger whose ink burns whenever someone tells a lie under oath. To save his district from foreclosure by the High Fleet, he must audit the gods of commerce themselves.',
      genres: ['Fantasy', 'System', 'Drama', 'Political'],
      status: 'Ongoing',
      rating: 4.6,
      views: 154600,
      followersCount: 7430,
      isBookmarked: false,
      featured: false,
      sourceSite: 'Original Series',
      autoSync: false,
      dailyViews: buildSeededDailyViews(2490, 2750, 2100),
      createdAt: daysAgo(45),
      updatedAt: daysAgo(1),
    },
  ];

  const chapters: Chapter[] = [
    // Novel 1 chapters
    {
      id: 'ch-1-1',
      novelId: 'novel-1',
      number: 1,
      title: 'Mist Over the Broken Ridge',
      slug: 'chapter-1-mist-over-the-broken-ridge',
      wordCount: 860,
      status: 'published',
      publishedAt: daysAgo(14),
      views: 68400,
      content: [
        'At the third watch of the night, the mist rising from the Cang Gorge smelled faintly of wet iron and crushed pine needles. Shen Yue adjusted the hemp strap over his shoulder and paused beside a cracked boundary stone whose carved characters had been worn smooth by three centuries of winter rain.',
        'Below him, the lower courtyard of the Jade Meridian Sect flickered like a cluster of amber embers caught in deep water. Nobody there would notice that one outer disciple had slipped past the bronze bell gate before dawn—not when the elders were preparing for the Grand Assembly at sunrise.',
        'His left hand rested on the plain ashwood hilt at his waist. To anyone else, the blade inside was unremarkable, a practice sword forged from third-grade river iron with a nick near the guard. Yet whenever the twin moons cleared the eastern ridge, a faint thread of cold silver pulsed inside the fuller like breathing frost.',
        '"Three hundred steps to the Cloud Bridge," Shen Yue murmured to himself, checking the small ceramic vial tucked inside his sleeve. His dantian still ached whenever he drew more than two breaths of ambient qi, a souvenir from the trial arena six months ago. Most elders had written him off as a cripple whose meridian channels would never mend.',
        'They had not read the marginalia left behind in the ruined scripture hall—nor had they seen what slept beneath the frozen waterfall on the northern face of the peak.',
        'A gust of wind parted the cloud bank. High above the jagged spires, the greater moon and its pale twin aligned over the summit cliff, bathing the wet granite in calm, liquid silver. Shen Yue stepped onto the narrow stone path and began to climb, each footfall measured, silent, and unhurried.',
        'By the time the first temple bell tolled down in the valley, he was already standing above the cloud line, looking down at an ocean of white vapor illuminated by two cold suns of night.',
      ],
    },
    {
      id: 'ch-1-2',
      novelId: 'novel-1',
      number: 2,
      title: 'The Script Carved Beneath Frost',
      slug: 'chapter-2-the-script-carved-beneath-frost',
      wordCount: 920,
      status: 'published',
      publishedAt: daysAgo(9),
      views: 61200,
      content: [
        'The northern waterfall did not roar; it whispered against curtains of translucent ice that hung like organ pipes across the cavern mouth. Shen Yue lit a resin tallow stick, shielding the tiny orange flame with his palm until the chill air settled.',
        'Inside the grotto, the stone floor was surprisingly dry. Someone had swept away the fallen shale years—perhaps decades—ago. In the center stood a low meditation plinth of black basalt, and behind it, etched directly into the living mountain wall, were nine sword diagrams.',
        'He brought the tallow stick closer. Unlike the ornate, flowing calligraphy taught in the Jade Meridian manuals, these strokes were severe and economical—every curve cut as if by a single downward flick of a wrist.',
        'As his eyes traced the first posture—Mountain Returning to Mist—the river-iron blade at his hip hummed softly against its wooden sheath. A ripple of cool clarity traveled up his forearm, bypassing his damaged lower meridian entirely and settling behind his collarbone.',
        'Shen Yue froze. His breath steamed in the quiet cave. He drew the iron sword half an inch from its scabbard. Along the dark metal, hairline silver veins had awakened, reflecting the single flame like frost spreading across glass.',
        '"So the ninth sovereign did not vanish," he whispered. "He simply climbed higher than the sect records cared to look."',
        'He set the tallow stick into a crack in the basalt plinth, rolled back his wide sleeves, and raised the dull iron blade into the opening stance of the first diagram. Outside, the twin moons tilted westward, and the mist began to swirl in rhythm with his breathing.',
      ],
    },
    {
      id: 'ch-1-3',
      novelId: 'novel-1',
      number: 3,
      title: 'When River Iron Hears the Wind',
      slug: 'chapter-3-when-river-iron-hears-the-wind',
      wordCount: 980,
      status: 'published',
      publishedAt: minutesAgo(18),
      views: 49800,
      content: [
        'Three days later, when Elder Gu sent two inner-court trackers up the eastern switchback, they expected to find a shivering runaway huddled beside a cold fire. Instead, they found the Cloud Bridge swept clean of snow and a line of three cleanly split pine trunks standing upright on their stumps.',
        'Senior Tracker Lin crouched beside the nearest cut and ran two fingers along the grain. The wood was still damp with sap, and the surface was as smooth as planed lacquer—no splintering, no scorch marks from talisman fire.',
        '"This wasn’t cleaved with Qi Refinement force," Lin said slowly, glancing up toward the mist-wrapped ledge. "Look at the angle. Whoever swung this moved the blade once, and the wood didn’t realize it had parted until the wind pushed it."',
        'Fifty paces higher, hidden behind a screen of cedar boughs, Shen Yue lowered his scabbard and exhaled a long thread of white mist. His lower dantian remained quiet, yet his upper spirit sea felt clear as a mountain spring.',
        'He had mastered only the first two breaths of the Twin Moon Scripture, and already the river iron felt lighter than a bamboo reed in his grip. More importantly, he understood why the elders feared the northern cliff: the scripture did not ask a cultivator to hoard heaven’s qi like a miser.',
        'It taught the sword to borrow the weight of falling water and turning seasons.',
        'Shen Yue turned his back on the trackers below and stepped deeper into the ridge. Ahead lay the Red Lantern Pass—and the first merchant caravan bound for the Western Prefectures.',
      ],
    },
    // Novel 2 chapters
    {
      id: 'ch-2-1',
      novelId: 'novel-2',
      number: 1,
      title: 'The Glasshouse at Midnight',
      slug: 'chapter-1-the-glasshouse-at-midnight',
      wordCount: 840,
      status: 'published',
      publishedAt: daysAgo(10),
      views: 54200,
      content: [
        'Every lantern in the High Crown manor was extinguished at eleven sharp, save for the single tallow candle swaying behind the frosted panes of the east conservatory. Vivienne stood on the damp flagstones with the iron key still cold against her palm.',
        'Her uncle’s solicitor had called the building a liability—twenty panes of curved Venetian glass overgrown with white briar roses and no recorded income on the estate ledger for forty years. Yet when the brass lock clicked open, the air inside was neither stagnant nor damp.',
        'It smelled of beeswax, warm olive oil, and freshly milled brass.',
        'Rows of white roses climbed the wrought-iron ribs toward a domed skylight where a sliver of crescent moon hung like an ivory sickle. And at the exact center of the tiled floor stood a ring-mounted astrolabe nearly as tall as a carriage wheel, rotating silently without counterweight or visible clockspring.',
        'Vivienne set her lantern on the marble plinth. Engraved around the outermost bronze meridian were dates—not astronomical coordinates, she realized with a sudden tightening in her throat, but calendar days in the royal court.',
        'Three minutes before midnight, the inner gimbal shivered, emitted a soft chime like a crystal goblet, and paused directly over tonight’s date.',
        'A folded parchment slipped from the central spindle onto the stone step. Written in her late father’s neat, slanted clerk-hand were seven words: "Do not sign the harbor charter tomorrow."',
      ],
    },
    {
      id: 'ch-2-2',
      novelId: 'novel-2',
      number: 2,
      title: 'Thirty Minutes Before Dawn',
      slug: 'chapter-2-thirty-minutes-before-dawn',
      wordCount: 890,
      status: 'published',
      publishedAt: hoursAgo(2),
      views: 42100,
      content: [
        'At nine the next morning, Lord Chancellor Mercer arrived at the manor salon twenty minutes early, carrying a calfskin portfolio sealed with crimson wax. His smile was practiced and entirely devoid of warmth.',
        '"A tragic business, Lady Vivienne," Mercer began as the tea tray was laid between them. "Your father’s shipping debts are quite extensive, but the Ministry of Ports is prepared to absorb the balance—provided you transfer the southern wharf deeds before noon."',
        'Vivienne poured Earl Grey without spilling a drop. Last night, after the astrolabe had turned back thirty minutes when she touched its brass index pin, she had spent four hours comparing the estate’s duplicate tax receipts in the library vault.',
        '"Curious," she said mildly, resting her porcelain saucer on the oak table. "According to the Port Collector’s stamp on Ledger Four, the southern wharf paid off its crown mortgage two autumns ago. In fact, it appears the Ministry owes the Vance estate fourteen thousand sovereigns in unpaid anchorage tariffs."',
        'Mercer’s spoon froze a hair’s breadth above his cup. For a fleeting second, the mask of avuncular concern cracked, revealing sharp, calculating eyes.',
        '"You have been reading old drafts, my dear," he said quietly.',
        '"Not old drafts, Lord Chancellor," Vivienne replied, sliding a freshly notarized copy across the tablecloth. "Certified duplicates. And I took the liberty of sending a second set to the Royal Auditor’s clerk at eight o’clock."',
      ],
    },
    // Novel 3 chapters
    {
      id: 'ch-3-1',
      novelId: 'novel-3',
      number: 1,
      title: 'Survey of the Mirror Shore',
      slug: 'chapter-1-survey-of-the-mirror-shore',
      wordCount: 810,
      status: 'published',
      publishedAt: daysAgo(6),
      views: 39400,
      content: [
        'The Silver Sea did not produce waves. Even when the survey skiff cut across its surface at twelve knots, the water parted in flat, metallic sheets that closed behind the rudder without a whisper of foam.',
        'Rowan adjusted the vernier scale on his brass theodolite, squinting against the cold starlight reflecting off the water. Directly ahead, the Obsidian Spire pierced the horizon—three kilometers tall by triangulation, yet casting no shadow across the silver tide.',
        '"Count the buttresses again," said Chief Archivist Mora from the bow, not looking up from her slate. "The Fifth Expedition logged twelve ribs around the base."',
        'Rowan rotated the sighting barrel slowly from east to west. His pencil stopped above the margin of his field notebook. "There are thirteen," he said. "And the spacing between the seventh and eighth doesn’t match the radius of the plinth."',
        'Mora finally looked up, her expression unreadable beneath the hood of her oilskin coat. "Welcome to Floor Zero, surveyor. Remember our first rule: never trust a measurement you took yesterday."',
      ],
    },
    {
      id: 'ch-3-2',
      novelId: 'novel-3',
      number: 2,
      title: 'Corridor That Counts Backwards',
      slug: 'chapter-2-corridor-that-counts-backwards',
      wordCount: 790,
      status: 'published',
      publishedAt: hoursAgo(5),
      views: 31800,
      content: [
        'Inside the threshold arch, the air tasted faintly of ozone and dry slate. Rowan’s lantern beam revealed walls of matte black stone fitted without mortar—joints so fine that not even the edge of a steel feeler gauge could slip between blocks.',
        'At every tenth pace, a recessed niche held a narrow strip of pale luminescent glass. Someone had scratched tally marks beneath the third light: crisp, hurried strokes counting down from forty.',
        '"Hold your chalk line to the left wall," Mora instructed, anchoring an iron piton into a floor seam. "If the corridor curves more than six degrees while remaining visually straight, we stop and re-zero the compass."',
        'Rowan checked his pocket inclinometer. Zero degrees. Yet when he glanced back toward the entrance arch sixty meters behind them, the silver light of the sea was no longer visible—only a clean, unbroken wall of black basalt.',
      ],
    },
    // Novel 4 chapters
    {
      id: 'ch-4-1',
      novelId: 'novel-4',
      number: 1,
      title: 'Dried Chrysanthemum and Morning Rain',
      slug: 'chapter-1-dried-chrysanthemum-and-morning-rain',
      wordCount: 760,
      status: 'published',
      publishedAt: daysAgo(20),
      views: 72100,
      content: [
        'Rain had been tapping gently on the cedar shingles since cockcrow, turning the red bricks of the courtyard a deep, glossy russet. Su Wan unlatched the wooden shutters, letting the cool fragrance of wet bamboo drift across her herb sorting table.',
        'Hanging from the eaves, bundles of lavender, wild chamomile, and dried orange peel swayed slightly in the morning draft. Yesterday’s batch of roasted oolong was already sealed in glazed stoneware jars along the back shelf.',
        'A light knock sounded at the half-open lattice gate. Standing beneath an oiled-paper umbrella was the village carpenter, clutching his left wrist wrapped in a stained linen rag.',
        '"Morning, Doctor Su," he said sheepishly. "Chisel slipped before breakfast. Didn’t want to bother you so early."',
        '"Never a bother," Su Wan smiled, gesturing toward the wooden bench beside the tea kettle. "Sit down. Let’s rinse that clean first, and then you’ll have a cup of ginger-licorice broth while the poultice sets."',
      ],
    },
    {
      id: 'ch-4-2',
      novelId: 'novel-4',
      number: 2,
      title: 'A Parcel from the Old Capital',
      slug: 'chapter-2-a-parcel-from-the-old-capital',
      wordCount: 810,
      status: 'published',
      publishedAt: hoursAgo(11),
      views: 58900,
      content: [
        'By noon, the rain thinned to a pearly mist that clung to the bamboo tops beyond the stone wall. A courier in a drenched straw cloak stopped at the gate just as Su Wan finished labeling three jars of honeysuckle salve.',
        'The parcel he handed over was wrapped in coarse hemp cloth and bound with blue silk twine—the unmistakable knot used by the Imperial Medical Bureau’s winter archive.',
        'Inside lay no decree, only a small lacquer box containing three rare white ginseng roots and a brief unsigned note: "The palace well tastes bitter this spring. Stay in the valley until the plum blossoms fall twice."',
        'Su Wan poured two cups of warm tea, set one aside for the courier to drink before his ride back down the hill, and quietly locked the lacquer box inside the bottom cedar drawer.',
      ],
    },
    // Novel 5 chapters
    {
      id: 'ch-5-1',
      novelId: 'novel-5',
      number: 1,
      title: 'The Blackened Ledger',
      slug: 'chapter-1-the-blackened-ledger',
      wordCount: 750,
      status: 'published',
      publishedAt: daysAgo(1),
      views: 28400,
      content: [
        'Every merchant in Port Caldris knew that silver weighed lighter under salt fog, yet none dared question the Ninth Guild’s brass balances. Cassian sat at the cramped mahogany desk in the cellar office, trimming his quill by the light of a single oil lamp.',
        'When the guildmaster’s sealed trunk was carried up from the flooded vault, everyone expected gold promissory notes. Inside was only an iron-bound ledger whose pages smelled faintly of charcoal and clove.',
        'As Cassian dipped his nib and copied the harbor tax totals from the morning manifest, the margin beside line fourteen hissed softly—and the ink turned glowing ember-orange.',
        '"Discrepancy detected," a calm voice echoed inside his skull, crisp as coins dropping onto slate. "Reported cargo: 400 crates of salt wool. Actual weight on Pier Nine: 400 crates of forged muskets."',
      ],
    },
  ];

  const notifications: ReaderNotification[] = [
    {
      id: 'notif-1',
      type: 'new_chapter',
      novelId: 'novel-1',
      novelSlug: 'chronicles-of-the-twin-moon-blade',
      novelTitle: 'Chronicles of the Twin Moon Blade',
      coverUrl: '/src/assets/images/cover_celestial_sword_1796328872014.jpg',
      chapterNumber: 3,
      chapterTitle: 'When River Iron Hears the Wind',
      authorName: 'Kenji Takahashi',
      message: 'Kenji Takahashi released Chapter 3 of Chronicles of the Twin Moon Blade.',
      createdAt: minutesAgo(18),
      isRead: false,
    },
    {
      id: 'notif-2',
      type: 'new_chapter',
      novelId: 'novel-2',
      novelSlug: 'the-clockwork-duchess-observatory',
      novelTitle: "The Clockwork Duchess's Observatory",
      coverUrl: '/src/assets/images/cover_clockwork_duchess_1796328872769.jpg',
      chapterNumber: 2,
      chapterTitle: 'Thirty Minutes Before Dawn',
      authorName: 'Elena Vance',
      message: "Elena Vance published Chapter 2 of The Clockwork Duchess's Observatory.",
      createdAt: hoursAgo(2),
      isRead: false,
    },
    {
      id: 'notif-3',
      type: 'new_chapter',
      novelId: 'novel-3',
      novelSlug: 'architect-of-the-obsidian-sea',
      novelTitle: 'Architect of the Obsidian Sea',
      coverUrl: '/src/assets/images/cover_abyssal_architect_1796328872103.jpg',
      chapterNumber: 2,
      chapterTitle: 'Corridor That Counts Backwards',
      authorName: 'Lin Mei',
      message: 'New chapter available: Chapter 2 — Corridor That Counts Backwards.',
      createdAt: hoursAgo(5),
      isRead: true,
    },
  ];

  const readingHistory: ReadingHistoryItem[] = [
    {
      novelId: 'novel-1',
      novelSlug: 'chronicles-of-the-twin-moon-blade',
      novelTitle: 'Chronicles of the Twin Moon Blade',
      coverUrl: '/src/assets/images/cover_celestial_sword_1796328872014.jpg',
      coverAccent: '#1E3A5F',
      chapterNumber: 2,
      chapterTitle: 'The Script Carved Beneath Frost',
      scrollPercentage: 64,
      scrollY: 420,
      lastParagraphIndex: 4,
      updatedAt: hoursAgo(1),
    },
    {
      novelId: 'novel-2',
      novelSlug: 'the-clockwork-duchess-observatory',
      novelTitle: "The Clockwork Duchess's Observatory",
      coverUrl: '/src/assets/images/cover_clockwork_duchess_1796328872769.jpg',
      coverAccent: '#2D3A6E',
      chapterNumber: 1,
      chapterTitle: 'The Glasshouse at Midnight',
      scrollPercentage: 42,
      scrollY: 280,
      lastParagraphIndex: 2,
      updatedAt: hoursAgo(7),
    },
  ];

  const scraperJobs: ScraperJob[] = [
    {
      id: 'job-seed-1',
      targetUrl: 'https://readnovelfull.com/lewd-system-every-scream-and-moan-is-exp.html',
      siteName: 'readnovelfull.com',
      status: 'completed',
      novelTitle: 'Adapter Siap — ReadNovelFull, NovelPing, NovelRoll & NovelFull',
      chaptersScraped: 12,
      durationMs: 1180,
      chaptersPerSec: 10.2,
      createdAt: hoursAgo(18),
      notes: 'Adapter aktif tanpa batas batch chapter dengan dukungan AJAX Full TOC.',
    },
  ];

  const users: StoredUser[] = [
    {
      id: 'user-elena',
      name: 'Elena Vance',
      email: 'elena@katharealm.example',
      passwordHash: null,
      role: 'author',
      status: 'active',
      authorId: 'author-elena',
      specialty: 'Romantic Fantasy · Historical Translation',
      bio: 'Translator and serial novelist specializing in atmospheric court intrigue.',
      followedNovelIds: ['novel-1', 'novel-2'],
      createdAt: daysAgo(120),
      reviewedAt: daysAgo(120),
    },
    {
      id: 'user-kenji',
      name: 'Kenji Takahashi',
      email: 'kenji@katharealm.example',
      passwordHash: null,
      role: 'author',
      status: 'active',
      authorId: 'author-kenji',
      specialty: 'Xianxia · Hard Progression Fantasy',
      bio: 'Cultivation and hard-magic systems author.',
      followedNovelIds: ['novel-1', 'novel-3'],
      createdAt: daysAgo(140),
      reviewedAt: daysAgo(140),
    },
    {
      id: 'user-pending-raka',
      name: 'Raka Pratama',
      email: 'raka.writer@example.com',
      passwordHash: null,
      role: 'author',
      status: 'pending',
      specialty: 'Urban Fantasy · Mystery',
      bio: 'Applying to publish an original 30-chapter urban fantasy serial set in Nusantara.',
      followedNovelIds: [],
      createdAt: hoursAgo(3),
    },
    {
      id: 'user-reader-vip',
      name: 'Siti Rahma',
      email: 'siti.vip@example.com',
      passwordHash: null,
      role: 'reader',
      status: 'active',
      bio: 'Pembaca setia genre fantasi dan xianxia.',
      isPaidMember: true,
      paidSince: daysAgo(5),
      vipPlan: 'monthly',
      vipExpiresAt: new Date(Date.now() + 25 * 24 * 60 * 60 * 1000).toISOString(),
      followedNovelIds: ['novel-1'],
      createdAt: daysAgo(35),
      reviewedAt: daysAgo(35),
    },
  ];

  const settings: SiteSettings = {
    siteTitle: 'KathaRealm',
    tagline: 'Curated Webnovels & Serialized Translations',
    logoUrl: '',
    faviconUrl: '',
    metaDescription:
      'Read curated fantasy, xianxia, and romance webnovels with fast chapter releases, night reading mode, and automatic scrolling history.',
    defaultLanguage: 'en',
    latestReleasesPerPage: 4,
    sliderLimit: 5,
    allowRegistration: true,
    requireAuthorApproval: true,
    googleVerification: '',
    bingVerification: '',
    yandexVerification: '',
    adsEnabled: true,
    vipMonthlyPrice: 'Rp 29.000',
    footerText: 'All stories belong to their respective authors and translators.',
    footerCustomScript: '',
  };

  const ads: AdItem[] = [
    {
      id: 'ad-header-1',
      name: 'Editorial Audio Drama Banner',
      slot: 'header_leaderboard',
      adFormat: 'banner',
      title: 'Listen to Full-Cast Fantasy Audiobooks on KathaAudio',
      description:
        'Stream narrated chapters of Chronicles of the Twin Moon Blade while commuting or resting.',
      ctaLabel: 'Explore Audio',
      targetUrl: 'https://example.com/audiobooks',
      imageUrl: '',
      scriptCode: '',
      active: true,
      impressions: 1240,
      clicks: 48,
      createdAt: daysAgo(5),
    },
    {
      id: 'ad-sidebar-1',
      name: 'Writer Contest Sidebar',
      slot: 'sidebar_rectangle',
      adFormat: 'banner',
      title: '2026 Winter Webnovel Writing Grant',
      description:
        'Submit your original fantasy or mystery serial for editorial mentorship and featured placement.',
      ctaLabel: 'View Guidelines',
      targetUrl: 'https://example.com/writing-grant',
      imageUrl: '',
      scriptCode: '',
      active: true,
      impressions: 980,
      clicks: 36,
      createdAt: daysAgo(3),
    },
    {
      id: 'ad-infeed-1',
      name: 'Translator Patrons Native Slot',
      slot: 'in_feed_native',
      adFormat: 'banner',
      title: 'Support Independent Translators & Ad-Free Early Access',
      description:
        'Unlock advance chapters and help translators keep daily release schedules consistent.',
      ctaLabel: 'Learn More',
      targetUrl: 'https://example.com/support-translators',
      imageUrl: '',
      scriptCode: '',
      active: true,
      impressions: 740,
      clicks: 29,
      createdAt: daysAgo(2),
    },
    {
      id: 'ad-chapter-1',
      name: 'Chapter Bottom Reading Light',
      slot: 'chapter_bottom',
      adFormat: 'banner',
      title: 'E-Ink Reading Tablets Built for Late-Night Marathon Sessions',
      description:
        'Zero-glare warm frontlight with weeks of battery life for long webnovel arcs.',
      ctaLabel: 'Shop E-Readers',
      targetUrl: 'https://example.com/e-readers',
      imageUrl: '',
      scriptCode: '',
      active: true,
      impressions: 615,
      clicks: 21,
      createdAt: daysAgo(1),
    },
    {
      id: 'ad-section-bottom-1',
      name: 'Below Filter Toolbar Promo',
      slot: 'home_section_bottom',
      adFormat: 'banner',
      title: 'Unlock VIP Ad-Free Reading & Priority Release Alerts',
      description:
        'Enjoy uninterrupted chapter binges without banner slots or footer scripts.',
      ctaLabel: 'Explore VIP',
      targetUrl: 'https://example.com/vip-membership',
      imageUrl: '',
      scriptCode: '',
      active: true,
      impressions: 420,
      clicks: 17,
      createdAt: hoursAgo(12),
    },
    {
      id: 'ad-chapter-top-1',
      name: 'Top of Chapter Sponsor',
      slot: 'chapter_top',
      adFormat: 'banner',
      title: 'Weekly Editorial Picks: Best Translated Fantasy Novels of 2026',
      description:
        'Discover top-rated serialized stories handpicked by our translation editors.',
      ctaLabel: 'Browse Picks',
      targetUrl: 'https://example.com/editorial-picks',
      imageUrl: '',
      scriptCode: '',
      active: true,
      impressions: 510,
      clicks: 19,
      createdAt: hoursAgo(8),
    },
    {
      id: 'ad-novel-info-top-1',
      name: 'Novel Page Top Banner',
      slot: 'novel_info_top',
      adFormat: 'banner',
      title: 'Read Offline Anywhere with Our Companion Reader Guide',
      description:
        'Sync bookmarks, chapter progress, and instant release notifications across your devices.',
      ctaLabel: 'Learn More',
      targetUrl: 'https://example.com/reader-guide',
      imageUrl: '',
      scriptCode: '',
      active: true,
      impressions: 0,
      clicks: 0,
      createdAt: hoursAgo(4),
    },
    {
      id: 'ad-novel-info-bottom-1',
      name: 'Novel Page Below Info Banner',
      slot: 'novel_info_bottom',
      adFormat: 'banner',
      title: 'Go VIP for Ad-Free Reading Across Every Series',
      description:
        'Support independent authors and enjoy distraction-free binge sessions on all chapters.',
      ctaLabel: 'Upgrade VIP',
      targetUrl: 'https://example.com/vip-membership',
      imageUrl: '',
      scriptCode: '',
      active: true,
      impressions: 0,
      clicks: 0,
      createdAt: hoursAgo(3),
    },
    {
      id: 'ad-directory-filter-1',
      name: 'Directory Below Filter Banner',
      slot: 'directory_below_filter',
      adFormat: 'banner',
      title: 'Discover Trending Fantasy, Xianxia & Sci-Fi Releases',
      description:
        'Hand-curated webnovel picks updated every week for marathon readers.',
      ctaLabel: 'Explore Picks',
      targetUrl: 'https://example.com/trending-picks',
      imageUrl: '',
      scriptCode: '',
      active: true,
      impressions: 0,
      clicks: 0,
      createdAt: hoursAgo(2),
    },
    {
      id: 'ad-directory-pagination-1',
      name: 'Directory Above Pagination Banner',
      slot: 'directory_above_pagination',
      adFormat: 'banner',
      title: 'Publish Your Original Webnovel & Reach Daily Readers',
      description:
        'Register an author account to upload chapters, build followers, and track series views.',
      ctaLabel: 'Start Writing',
      targetUrl: 'https://example.com/authors',
      imageUrl: '',
      scriptCode: '',
      active: true,
      impressions: 0,
      clicks: 0,
      createdAt: hoursAgo(1),
    },
  ];

  const comments: CommentItem[] = [
    {
      id: 'comment-1',
      targetType: 'novel',
      novelId: 'novel-1',
      userId: 'user-elena',
      userName: 'Elena Vance',
      userRole: 'author',
      body: 'Pacing dan deskripsi jurus pedangnya rapi sekali. Favoritku saat Shen Yue mulai menapaki Mount Cang!',
      createdAt: hoursAgo(4),
    },
    {
      id: 'comment-2',
      targetType: 'chapter',
      novelId: 'novel-1',
      chapterId: 'ch-1-3',
      chapterNumber: 3,
      userId: 'user-kenji',
      userName: 'Kenji Takahashi',
      userRole: 'author',
      body: 'Terima kasih sudah membaca sampai Chapter 3! Bab berikutnya akan membahas perjalanan ke Red Lantern Pass.',
      createdAt: minutesAgo(12),
    },
  ];

  return {
    adminFollowedNovelIds: [],
    migratedAdSlotsV2: true,
    migratedAdSlotsV3: true,
    settings,
    ads,
    users,
    authors,
    novels,
    chapters,
    comments,
    notifications,
    readingHistory,
    scraperJobs,
  };
}

let cachedDb: DatabaseSchema | null = null;

export function getDb(): DatabaseSchema {
  if (cachedDb) return cachedDb;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (fs.existsSync(DB_PATH)) {
    try {
      const raw = fs.readFileSync(DB_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as DatabaseSchema;
      const defaults = createInitialData();
      if (!Array.isArray(parsed.users)) {
        parsed.users = defaults.users;
      }
      if (!parsed.settings) {
        parsed.settings = defaults.settings;
      } else {
        if (typeof parsed.settings.footerCustomScript !== 'string') {
          parsed.settings.footerCustomScript = '';
        }
        if (typeof parsed.settings.faviconUrl !== 'string') {
          parsed.settings.faviconUrl = '';
        }
        if (
          typeof parsed.settings.latestReleasesPerPage !== 'number' ||
          parsed.settings.latestReleasesPerPage < 1
        ) {
          parsed.settings.latestReleasesPerPage = 4;
        }
        if (
          typeof parsed.settings.sliderLimit !== 'number' ||
          parsed.settings.sliderLimit < 1
        ) {
          parsed.settings.sliderLimit = 5;
        }
        if (typeof parsed.settings.vipMonthlyPrice !== 'string') {
          parsed.settings.vipMonthlyPrice = 'Rp 29.000';
        }
      }
      if (!Array.isArray(parsed.comments)) {
        parsed.comments = defaults.comments;
      }
      if (!Array.isArray(parsed.adminFollowedNovelIds)) {
        parsed.adminFollowedNovelIds = [];
      }
      parsed.users = parsed.users.map((u) => ({
        ...u,
        followedNovelIds: Array.isArray(u.followedNovelIds) ? u.followedNovelIds : [],
      }));
      if (!Array.isArray(parsed.ads)) {
        parsed.ads = defaults.ads;
      } else {
        parsed.ads = parsed.ads.map((ad) => ({
          ...ad,
          adFormat: ad.adFormat === 'script' ? 'script' : 'banner',
          scriptCode: ad.scriptCode || '',
        }));
      }
      let needsSave = false;
      if (!parsed.migratedAdSlotsV2) {
        const existingSlots = new Set(parsed.ads.map((a) => a.slot));
        for (const seedAd of defaults.ads) {
          if (
            (seedAd.slot === 'home_section_bottom' || seedAd.slot === 'chapter_top') &&
            !existingSlots.has(seedAd.slot)
          ) {
            parsed.ads.push(seedAd);
          }
        }
        parsed.migratedAdSlotsV2 = true;
        needsSave = true;
      }
      if (!parsed.migratedAdSlotsV3) {
        const existingSlots = new Set(parsed.ads.map((a) => a.slot));
        const v3Slots = new Set<AdSlotType>([
          'novel_info_top',
          'novel_info_bottom',
          'directory_below_filter',
          'directory_above_pagination',
        ]);
        for (const seedAd of defaults.ads) {
          if (v3Slots.has(seedAd.slot) && !existingSlots.has(seedAd.slot)) {
            parsed.ads.push(seedAd);
          }
        }
        parsed.migratedAdSlotsV3 = true;
        needsSave = true;
      }
      const seededDailyById = new Map(defaults.novels.map((n) => [n.id, n.dailyViews]));
      parsed.novels = (parsed.novels || []).map((novel, idx) => {
        if (novel.dailyViews && Object.keys(novel.dailyViews).length > 0) {
          return novel;
        }
        const seeded = seededDailyById.get(novel.id);
        if (seeded) {
          return { ...novel, dailyViews: seeded };
        }
        const approxDaily = Math.max(25, Math.round((novel.views || 100) * 0.015));
        return {
          ...novel,
          dailyViews: buildSeededDailyViews(
            approxDaily + idx * 12,
            approxDaily,
            Math.max(15, Math.round(approxDaily * 0.8))
          ),
        };
      });
      // Offload any inline chapter prose into per-novel shard files so db.json stays compact & fast
      const chaptersByNovelToMigrate = new Map<string, { chapterId: string; content: string[] }[]>();
      if (Array.isArray(parsed.chapters)) {
        for (const ch of parsed.chapters) {
          if (Array.isArray(ch.content) && ch.content.length > 0) {
            const list = chaptersByNovelToMigrate.get(ch.novelId) || [];
            list.push({ chapterId: ch.id, content: ch.content });
            chaptersByNovelToMigrate.set(ch.novelId, list);
            ch.content = [];
            needsSave = true;
          }
        }
      }
      if (chaptersByNovelToMigrate.size > 0) {
        for (const [novelId, entries] of chaptersByNovelToMigrate.entries()) {
          saveNovelChaptersBatch(novelId, entries);
        }
      }

      if (needsSave) {
        saveDb(parsed);
      }
      cachedDb = parsed;
      return cachedDb;
    } catch {
      cachedDb = createInitialData();
      saveDb(cachedDb);
      return cachedDb;
    }
  }
  cachedDb = createInitialData();
  const initialMigrate = new Map<string, { chapterId: string; content: string[] }[]>();
  for (const ch of cachedDb.chapters) {
    if (Array.isArray(ch.content) && ch.content.length > 0) {
      const list = initialMigrate.get(ch.novelId) || [];
      list.push({ chapterId: ch.id, content: ch.content });
      initialMigrate.set(ch.novelId, list);
      ch.content = [];
    }
  }
  for (const [novelId, entries] of initialMigrate.entries()) {
    saveNovelChaptersBatch(novelId, entries);
  }
  saveDb(cachedDb);
  return cachedDb;
}

let pendingSaveTimer: ReturnType<typeof setTimeout> | null = null;
let pendingSaveDb: DatabaseSchema | null = null;

export function saveDb(db: DatabaseSchema): void {
  cachedDb = db;
  if (pendingSaveTimer) {
    clearTimeout(pendingSaveTimer);
    pendingSaveTimer = null;
    pendingSaveDb = null;
  }
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db), 'utf-8');
  fs.renameSync(tmpPath, DB_PATH);
}

export function scheduleSaveDb(db: DatabaseSchema, delayMs = 2500): void {
  cachedDb = db;
  pendingSaveDb = db;
  if (pendingSaveTimer) return;
  pendingSaveTimer = setTimeout(() => {
    pendingSaveTimer = null;
    const toWrite = pendingSaveDb;
    pendingSaveDb = null;
    if (!toWrite) return;
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const tmpPath = `${DB_PATH}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(toWrite), 'utf-8');
      fs.renameSync(tmpPath, DB_PATH);
    } catch {
      // Ignore transient flush failure
    }
  }, delayMs);
}

export function flushPendingDbSave(): void {
  if (pendingSaveTimer && pendingSaveDb) {
    saveDb(pendingSaveDb);
  }
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || `item-${Date.now()}`;
}
