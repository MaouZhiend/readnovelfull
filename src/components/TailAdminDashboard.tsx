import {
  Activity,
  ArrowLeft,
  Bell,
  BookMarked,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Crown,
  Database,
  DownloadCloud,
  Edit3,
  Eye,
  FileText,
  Globe,
  Image,
  Languages,
  Layers,
  LayoutDashboard,
  Lock,
  LogOut,
  Megaphone,
  Menu,
  Moon,
  Play,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings,
  ShieldCheck,
  Square,
  Sun,
  Trash2,
  Upload,
  UserCheck,
  UserCog,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  AdFormat,
  AdItem,
  AdSlotType,
  Author,
  CacheStatus,
  ChapterSummary,
  DashboardStats,
  FullCrawlStatus,
  NovelStatus,
  NovelWithMeta,
  ReaderNotification,
  ScrapePreviewResult,
  ScraperJob,
  SiteLanguage,
  SiteSettings,
  UserAccount,
  WatchlistCronStatus,
} from '../types';
import {
  api,
  formatNumber,
  formatRelativeTime,
  getAdminToken,
  setAdminToken,
  setSessionCacheScope,
} from '../utils/api';
import { TRANSLATE_LANGUAGES } from '../utils/translateLanguages';
import { AccountAvatar } from './AccountAvatar';
import { CoverArt } from './CoverArt';
import type { AppRoute } from './Navbar';
import { RecaptchaWidget, type RecaptchaWidgetHandle } from './RecaptchaWidget';

type DashboardTab =
  | 'overview'
  | 'approvals'
  | 'users'
  | 'vip'
  | 'novels'
  | 'chapters'
  | 'scraper'
  | 'profile'
  | 'settings'
  | 'ads';

const NOVEL_MANAGER_PER_PAGE = 20;

function buildDashboardCompactPages(
  current: number,
  total: number
): (number | 'ellipsis')[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, idx) => idx + 1);
  }
  const pages: (number | 'ellipsis')[] = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  if (start > 2) pages.push('ellipsis');
  for (let p = start; p <= end; p++) pages.push(p);
  if (end < total - 1) pages.push('ellipsis');
  pages.push(total);
  return pages;
}

interface TailAdminDashboardProps {
  initialTab?: DashboardTab;
  novels: NovelWithMeta[];
  authors: Author[];
  notifications: ReaderNotification[];
  settings: SiteSettings;
  onSettingsUpdated: (settings: SiteSettings) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onOpenNotifications: () => void;
  onRefreshAll: () => Promise<void>;
  onNavigate: (route: AppRoute) => void;
  onAdminAuthChange?: (adminUser: UserAccount | null) => void;
}

const SAMPLE_NOVELPING_HTML = `<!DOCTYPE html>
<html>
<head>
  <meta property="og:title" content="The Omniscient - NovelPing" />
  <meta property="og:description" content="Awakening with eyes that perceive every hidden flaw in fate and martial arts, he steps into a realm ruled by ancient sects and forgotten gods." />
</head>
<body>
  <div id="rating" data-novel-id="94102"></div>
  <div class="books">
    <div class="book"><img src="https://novelping.com/media/the-omniscient.jpg" alt="The Omniscient" /></div>
    <div class="desc">
      <h3 class="title">The Omniscient</h3>
      <ul class="info info-meta">
        <li><h3>Author:</h3><a href="/author/celestial-ink">Celestial Ink</a></li>
        <li><h3>Genre:</h3><a href="/genre/fantasy">Fantasy</a>, <a href="/genre/action">Action</a>, <a href="/genre/xianxia">Xianxia</a></li>
        <li><h3>Status:</h3><a href="/status/ongoing" class="text-primary">Ongoing</a></li>
      </ul>
    </div>
  </div>
  <div id="tab-description">
    <div class="desc-text"><p>Awakening with eyes that perceive every hidden flaw in fate and martial arts, he steps into a realm ruled by ancient sects and forgotten gods.</p></div>
  </div>
  <div id="list-chapter">
    <ul class="list-chapter">
      <li><a href="https://novelping.com/book/the-omniscient/chapter-1">Chapter 1: Eyes Beyond the Veil</a></li>
      <li><a href="https://novelping.com/book/the-omniscient/chapter-2">Chapter 2: The Fractured Meridian</a></li>
    </ul>
  </div>
</body>
</html>`;

const SAMPLE_NOVELROLL_HTML = `<!DOCTYPE html>
<html>
<head>
  <meta property="og:title" content="Lust System: Harem of Beautiful Women - NovelRoll" />
</head>
<body>
  <div id="rating" data-novel-id="88412"></div>
  <div class="books">
    <div class="book"><img src="https://novelroll.com/media/lust-system.jpg" alt="Cover" /></div>
    <div class="desc">
      <h3 class="title">Lust System: Harem of Beautiful Women</h3>
      <ul class="info info-meta">
        <li><h3>Author:</h3><a href="/author/crimson-quill">Crimson Quill</a></li>
        <li><h3>Genre:</h3><a href="/genre/fantasy">Fantasy</a>, <a href="/genre/romance">Romance</a>, <a href="/genre/system">System</a></li>
        <li><h3>Status:</h3><a href="/status/ongoing" class="text-primary">Ongoing</a></li>
      </ul>
    </div>
  </div>
  <div class="desc-text"><p>Transported into a cultivation continent with an enigmatic system interface, he must forge alliances across rival noble houses and hidden sanctuaries.</p></div>
  <div id="list-chapter">
    <ul class="list-chapter">
      <li><a href="https://novelroll.com/book/lust-system-harem-of-beautiful-women/chapter-1">Chapter 1: Awakening the Interface</a></li>
      <li><a href="https://novelroll.com/book/lust-system-harem-of-beautiful-women/chapter-2">Chapter 2: Silver Moon Pavilion</a></li>
    </ul>
  </div>
</body>
</html>`;

const SAMPLE_NOVELFULL_HTML = `<!DOCTYPE html>
<html>
<head>
  <meta property="og:title" content="Who Says I'm Not a Proper Adventurer? - NovelFull" />
</head>
<body>
  <div id="rating" data-novel-id="71209"></div>
  <div class="books">
    <div class="book"><img src="https://novelfull.com/uploads/thumbs/proper-adventurer.jpg" alt="Cover" /></div>
    <div class="desc">
      <h3 class="title">Who Says I'm Not a Proper Adventurer?</h3>
      <ul class="info info-meta">
        <li><h3>Author:</h3><a href="/author/guild-chronicler">Guild Chronicler</a></li>
        <li><h3>Genre:</h3><a href="/genre/adventure">Adventure</a>, <a href="/genre/fantasy">Fantasy</a>, <a href="/genre/comedy">Comedy</a></li>
        <li><h3>Status:</h3><a href="/status/ongoing" class="text-primary">Ongoing</a></li>
      </ul>
    </div>
  </div>
  <div class="desc-text"><p>Armed with unconventional survival tactics and a stubborn sense of humor, a low-rank adventurer turns disaster-tier guild quests into legendary tales.</p></div>
  <div id="list-chapter">
    <ul class="list-chapter">
      <li><a href="https://novelfull.com/who-says-i-m-not-a-proper-adventurer/chapter-1.html">Chapter 1: Copper-Rank Trouble</a></li>
      <li><a href="https://novelfull.com/who-says-i-m-not-a-proper-adventurer/chapter-2.html">Chapter 2: Never Trust a Talking Mimic</a></li>
    </ul>
  </div>
</body>
</html>`;

const SAMPLE_CHAPTER_HTML = `<!DOCTYPE html>
<html>
<body>
  <h2><a class="chr-title"><span class="chr-text">Chapter 1: Awakening Beyond the Horizon</span></a></h2>
  <div id="chr-content" class="chr-c">
    <p>Lantern light flickered along the stone archway as the night wind carried the faint chime of bronze bells across the inner courtyard.</p>
    <p>Studying the translucent glyphs hovering in midair, he exhaled slowly and traced the first meridian seal without hesitation.</p>
    <p>Within seconds, the stagnant air condensed into a steady current of azure mist, marking the true beginning of his ascent.</p>
  </div>
</body>
</html>`;

const LAPTOP_BROWSER_SNIPPET = `(async()=>{const sleep=ms=>new Promise(r=>setTimeout(r,ms));const rangeStr=(prompt("Rentang chapter atau ketik 'all' untuk semua (contoh: all, 1-100, atau 50)","all")||"all").trim();const o=location.origin;const tabBtn=[...document.querySelectorAll("button,a")].find(el=>/chapters?\\s*\\(\\d+\\)/i.test(el.textContent||""));if(tabBtn)tabBtn.click();await sleep(300);const showAllBtn=[...document.querySelectorAll("button,a")].find(el=>/show\\s*all\\s*chapters|view\\s*all\\s*chapters|load\\s*all/i.test(el.textContent||""))||[...document.querySelectorAll("[role='button'],span,div")].find(el=>el.children.length<=2&&/show\\s*all\\s*chapters/i.test(el.textContent||""));if(showAllBtn){const prevCount=document.querySelectorAll('a[href*="/chapter"]').length;showAllBtn.click();let stable=0,last=prevCount;for(let t=0;t<25;t++){await sleep(350);const cur=document.querySelectorAll('a[href*="/chapter"]').length;if(cur>prevCount&&cur===last){stable++;if(stable>=2)break;}else{stable=0;}last=cur;}}const indexHtml=document.documentElement.outerHTML;const rawLinks=[...document.querySelectorAll('#list-chapter ul.list-chapter li a,ul.list-chapter li a,a[href*="/chapter-"],a[href*="/chapter/"],a[href*="chapter"]')];const map=new Map();for(const a of rawLinks){const url=a.href;const title=(a.textContent||"").replace(/\\s+/g," ").trim();if(!url||!title||/^(continue|read\\s*(last|first)\\s*chapter|bookmark|show\\s*all|forecast)/i.test(title))continue;const m=title.match(/(?:chapter|ch\\.?|bab)\\s*(\\d+(?:\\.\\d+)?)/i)||url.match(/chapter[-/](\\d+(?:\\.\\d+)?)/i);const num=m?parseFloat(m[1]):map.size+1;if(!map.has(num))map.set(num,{number:num,title,url});}if(map.size<5){const id=document.querySelector("[data-novel-id],[data-book-id]")?.getAttribute("data-novel-id")||document.querySelector("[data-book-id]")?.getAttribute("data-book-id")||"";if(id){for(const ep of [o+"/ajax/chapter-archive?novelId="+id,o+"/ajax/chapter-option?novelId="+id]){try{const r=await fetch(ep,{headers:{"X-Requested-With":"XMLHttpRequest"}});if(!r.ok)continue;const doc=new DOMParser().parseFromString(await r.text(),"text/html");for(const el of doc.querySelectorAll("a,option")){const title=(el.textContent||"").replace(/\\s+/g," ").trim();const href=el.getAttribute(el.tagName==="OPTION"?"value":"href")||"";if(!title||!href)continue;const url=new URL(href,o).href;const m=title.match(/(?:chapter|ch\\.?|bab)\\s*(\\d+(?:\\.\\d+)?)/i);const num=m?parseFloat(m[1]):map.size+1;if(!map.has(num))map.set(num,{number:num,title,url});}if(map.size>0)break;}catch{}}}}const sorted=[...map.values()].sort((a,b)=>a.number-b.number);let picked=sorted;const rm=rangeStr.match(/^(\\d+)\\s*-\\s*(\\d+)$/);if(rm){const s=Number(rm[1]),e=Number(rm[2]);picked=sorted.filter(c=>c.number>=s&&c.number<=e);}else if(/^\\d+$/.test(rangeStr)){picked=sorted.slice(0,Math.max(1,Number(rangeStr)));}const chapters=[];for(let i=0;i<picked.length;i++){try{const html=await(await fetch(picked[i].url)).text();const doc=new DOMParser().parseFromString(html,"text/html");const title=doc.querySelector(".chr-title .chr-text,a.chr-title,.chapter-title,.chapter-text,h1")?.textContent.trim()||picked[i].title;const body=doc.querySelector("#chr-content,.chr-c,#chapter-content,.chapter-c,article,main");chapters.push({number:picked[i].number,title,url:picked[i].url,html:body?'<div id="chr-content">'+body.innerHTML+"</div>":html});}catch{}}const blob=new Blob([JSON.stringify({url:location.href,indexHtml,chapters})],{type:"application/json"});const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=(document.querySelector("h3.title,h1")?.textContent.trim()||"novel").toLowerCase().replace(/[^a-z0-9]+/g,"-")+".json";a.click();console.log("Selesai! Diambil:",chapters.length,"chapter dari total",sorted.length,"chapter.");})();`;

export function TailAdminDashboard({
  initialTab = 'overview',
  novels,
  authors,
  notifications,
  settings,
  onSettingsUpdated,
  theme,
  onToggleTheme,
  onOpenNotifications,
  onRefreshAll,
  onNavigate,
  onAdminAuthChange,
}: TailAdminDashboardProps) {
  const [tab, setTab] = useState<DashboardTab>(initialTab);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Admin Auth Gate State
  const [adminAuthed, setAdminAuthed] = useState<boolean>(() => Boolean(getAdminToken()));
  const [adminStatusLoading, setAdminStatusLoading] = useState<boolean>(!getAdminToken());
  const [adminConfigured, setAdminConfigured] = useState<boolean>(true);
  const [adminPassword, setAdminPassword] = useState('');
  const [adminPasswordConfirm, setAdminPasswordConfirm] = useState('');
  const [adminAuthError, setAdminAuthError] = useState('');
  const [adminSubmitting, setAdminSubmitting] = useState(false);
  const [adminRecaptchaToken, setAdminRecaptchaToken] = useState('');
  const [adminRecaptchaEnabled, setAdminRecaptchaEnabled] = useState(false);
  const [adminRecaptchaMisconfigured, setAdminRecaptchaMisconfigured] = useState(false);
  const adminRecaptchaRef = useRef<RecaptchaWidgetHandle | null>(null);

  // Admin Data
  const [adminMe, setAdminMe] = useState<UserAccount | null>(null);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [jobs, setJobs] = useState<ScraperJob[]>([]);
  const [adminUsers, setAdminUsers] = useState<UserAccount[]>([]);
  const [approvalFilter, setApprovalFilter] = useState<'all' | 'pending' | 'active' | 'rejected'>('all');

  // User Manager State
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<'all' | 'reader' | 'author'>('all');
  const [userStatusFilter, setUserStatusFilter] = useState<'all' | 'active' | 'pending' | 'rejected'>('all');
  const [showUserForm, setShowUserForm] = useState(false);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [formUserName, setFormUserName] = useState('');
  const [formUserEmail, setFormUserEmail] = useState('');
  const [formUserPassword, setFormUserPassword] = useState('');
  const [formUserRole, setFormUserRole] = useState<'reader' | 'author'>('reader');
  const [formUserStatus, setFormUserStatus] = useState<'active' | 'pending' | 'rejected'>('active');
  const [formUserSpecialty, setFormUserSpecialty] = useState('');
  const [formUserBio, setFormUserBio] = useState('');
  const [savingUser, setSavingUser] = useState(false);

  // VIP Manager State
  const [vipFilter, setVipFilter] = useState<'all' | 'active' | 'expired'>('all');
  const [vipSearch, setVipSearch] = useState('');
  const [vipAssignUserId, setVipAssignUserId] = useState('');
  const [vipAssignMode, setVipAssignMode] = useState<'7' | '30' | '90' | '365' | 'custom' | 'lifetime'>('30');
  const [vipAssignCustomDays, setVipAssignCustomDays] = useState(14);
  const [savingVip, setSavingVip] = useState(false);
  const [editingVipUserId, setEditingVipUserId] = useState<string | null>(null);
  const [editVipDays, setEditVipDays] = useState(30);
  const [editVipLifetime, setEditVipLifetime] = useState(false);

  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Novel Manager State
  const novelFormRef = useRef<HTMLFormElement | null>(null);
  const novelManagerTopRef = useRef<HTMLDivElement | null>(null);
  const [novelManagerPage, setNovelManagerPage] = useState(1);
  const [novelManagerSearch, setNovelManagerSearch] = useState('');
  const [novelManagerStatus, setNovelManagerStatus] = useState<'All' | NovelStatus>('All');
  const [showNewNovelForm, setShowNewNovelForm] = useState(false);
  const [editingNovelId, setEditingNovelId] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [newAltTitle, setNewAltTitle] = useState('');
  const [newAuthorId, setNewAuthorId] = useState(authors[0]?.id || '');
  const [newGenres, setNewGenres] = useState('Fantasy, Adventure');
  const [newStatus, setNewStatus] = useState<NovelStatus>('Ongoing');
  const [newSynopsis, setNewSynopsis] = useState('');
  const [newCoverUrl, setNewCoverUrl] = useState('');
  const [newBigCoverUrl, setNewBigCoverUrl] = useState('');
  const [newSlider, setNewSlider] = useState<boolean>(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [uploadingBigCover, setUploadingBigCover] = useState(false);
  const [creatingNovel, setCreatingNovel] = useState(false);

  // Chapter Studio State
  const [selectedNovelId, setSelectedNovelId] = useState(novels[0]?.id || '');
  const [novelChapters, setNovelChapters] = useState<ChapterSummary[]>([]);
  const [editingChapterId, setEditingChapterId] = useState<string | null>(null);
  const [chNumber, setChNumber] = useState<number>(1);
  const [chTitle, setChTitle] = useState('');
  const [chContent, setChContent] = useState('');
  const [chStatus, setChStatus] = useState<'published' | 'draft'>('published');
  const [savingChapter, setSavingChapter] = useState(false);

  // Auto Scraper State
  const [scrapeUrl, setScrapeUrl] = useState(
    'https://readnovelfull.com/lewd-system-every-scream-and-moan-is-exp.html'
  );
  const [rawHtmlInput, setRawHtmlInput] = useState('');
  const [rawChapterHtmlInput, setRawChapterHtmlInput] = useState('');
  const [scrapeCookieHeader, setScrapeCookieHeader] = useState('');
  const [scrapeUserAgent, setScrapeUserAgent] = useState('');
  const [useHtmlFallback, setUseHtmlFallback] = useState(false);
  const [concurrency, setConcurrency] = useState(10);
  const [previewing, setPreviewing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [previewResult, setPreviewResult] = useState<ScrapePreviewResult | null>(null);
  const [syncingNovelId, setSyncingNovelId] = useState<string | null>(null);

  // Full Web Scrape State
  const [crawlListingUrl, setCrawlListingUrl] = useState(
    'https://readnovelfull.com/novel-list/latest-release-novel?page=125'
  );
  const [crawlStartPage, setCrawlStartPage] = useState(125);
  const [crawlEndPage, setCrawlEndPage] = useState(1);
  const [crawlConcurrency, setCrawlConcurrency] = useState(10);
  const [crawlSkipExisting, setCrawlSkipExisting] = useState(true);
  const [fullCrawlStatus, setFullCrawlStatus] = useState<FullCrawlStatus | null>(null);
  const [startingFullCrawl, setStartingFullCrawl] = useState(false);
  const [stoppingFullCrawl, setStoppingFullCrawl] = useState(false);
  const lastCrawlProcessedRef = useRef(0);

  // Cache & Watchlist 12h Cron State (Dashboard stays uncached)
  const [cacheStatus, setCacheStatus] = useState<CacheStatus | null>(null);
  const [purgingCache, setPurgingCache] = useState(false);
  const [cronStatus, setCronStatus] = useState<WatchlistCronStatus | null>(null);
  const [runningCron, setRunningCron] = useState(false);
  const [togglingCron, setTogglingCron] = useState(false);

  // Author Profile Studio State
  const [editAuthorId, setEditAuthorId] = useState(authors[0]?.id || '');
  const [authorName, setAuthorName] = useState('');
  const [authorBio, setAuthorBio] = useState('');
  const [authorSpecialty, setAuthorSpecialty] = useState('');
  const [authorLocation, setAuthorLocation] = useState('');
  const [authorSchedule, setAuthorSchedule] = useState('');
  const [savingAuthor, setSavingAuthor] = useState(false);

  // WordPress-style Site Settings State
  const [wpSiteTitle, setWpSiteTitle] = useState(settings.siteTitle);
  const [wpTagline, setWpTagline] = useState(settings.tagline);
  const [wpLogoUrl, setWpLogoUrl] = useState(settings.logoUrl);
  const [wpFaviconUrl, setWpFaviconUrl] = useState(settings.faviconUrl || '');
  const [wpMetaDescription, setWpMetaDescription] = useState(settings.metaDescription);
  const [wpDefaultLanguage, setWpDefaultLanguage] = useState<SiteLanguage>(settings.defaultLanguage);
  const [wpLatestReleasesPerPage, setWpLatestReleasesPerPage] = useState<number>(
    settings.latestReleasesPerPage || 4
  );
  const [wpSliderLimit, setWpSliderLimit] = useState<number>(
    settings.sliderLimit || 5
  );
  const [wpAllowRegistration, setWpAllowRegistration] = useState(settings.allowRegistration);
  const [wpRequireAuthorApproval, setWpRequireAuthorApproval] = useState(settings.requireAuthorApproval);
  const [wpGoogleVerification, setWpGoogleVerification] = useState(settings.googleVerification);
  const [wpBingVerification, setWpBingVerification] = useState(settings.bingVerification);
  const [wpYandexVerification, setWpYandexVerification] = useState(settings.yandexVerification);
  const [wpAdsEnabled, setWpAdsEnabled] = useState(settings.adsEnabled);
  const [wpVipMonthlyPrice, setWpVipMonthlyPrice] = useState(
    settings.vipMonthlyPrice || 'Rp 29.000'
  );
  const [wpFooterText, setWpFooterText] = useState(settings.footerText);
  const [wpFooterCustomScript, setWpFooterCustomScript] = useState(
    settings.footerCustomScript || ''
  );
  const [adminTranslateLang, setAdminTranslateLang] = useState('site');
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingFavicon, setUploadingFavicon] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);

  // Ads Manager State
  const [adminAds, setAdminAds] = useState<AdItem[]>([]);
  const [editingAdId, setEditingAdId] = useState<string | null>(null);
  const [adName, setAdName] = useState('');
  const [adSlot, setAdSlot] = useState<AdSlotType>('header_leaderboard');
  const [adFormat, setAdFormat] = useState<AdFormat>('banner');
  const [adTitle, setAdTitle] = useState('');
  const [adDescription, setAdDescription] = useState('');
  const [adCtaLabel, setAdCtaLabel] = useState('Learn More');
  const [adTargetUrl, setAdTargetUrl] = useState('https://example.com');
  const [adImageUrl, setAdImageUrl] = useState('');
  const [adScriptCode, setAdScriptCode] = useState('');
  const [adActive, setAdActive] = useState(true);
  const [savingAd, setSavingAd] = useState(false);

  useEffect(() => {
    setWpSiteTitle(settings.siteTitle);
    setWpTagline(settings.tagline);
    setWpLogoUrl(settings.logoUrl);
    setWpFaviconUrl(settings.faviconUrl || '');
    setWpMetaDescription(settings.metaDescription);
    setWpDefaultLanguage(settings.defaultLanguage);
    setWpLatestReleasesPerPage(settings.latestReleasesPerPage || 4);
    setWpSliderLimit(settings.sliderLimit || 5);
    setWpAllowRegistration(settings.allowRegistration);
    setWpRequireAuthorApproval(settings.requireAuthorApproval);
    setWpGoogleVerification(settings.googleVerification);
    setWpBingVerification(settings.bingVerification);
    setWpYandexVerification(settings.yandexVerification);
    setWpAdsEnabled(settings.adsEnabled);
    setWpVipMonthlyPrice(settings.vipMonthlyPrice || 'Rp 29.000');
    setWpFooterText(settings.footerText);
    setWpFooterCustomScript(settings.footerCustomScript || '');
  }, [settings]);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (!selectedNovelId && novels.length > 0) {
      setSelectedNovelId(novels[0].id);
    }
  }, [novels, selectedNovelId]);

  useEffect(() => {
    if (!editAuthorId && authors.length > 0) {
      setEditAuthorId(authors[0].id);
    }
  }, [authors, editAuthorId]);

  useEffect(() => {
    const found = authors.find((a) => a.id === editAuthorId);
    if (found) {
      setAuthorName(found.name);
      setAuthorBio(found.bio);
      setAuthorSpecialty(found.specialty);
      setAuthorLocation(found.location);
      setAuthorSchedule(found.releaseSchedule);
    }
  }, [editAuthorId, authors]);

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => setToast(null), 4500);
  };

  const loadDashboardData = async () => {
    if (!adminAuthed && !getAdminToken()) return;
    try {
      const [statsRes, jobsRes, usersRes, adsRes, meRes, crawlRes, cronRes, cacheRes] =
        await Promise.all([
          api.getDashboardStats(),
          api.getScraperJobs(),
          api.getAdminUsers(),
          api.getAdminAds(),
          api.getMe(true),
          api.getFullCrawlStatus(),
          api.getCronStatus(),
          api.getCacheStatus(),
        ]);
      setStats(statsRes.stats);
      setJobs(jobsRes.jobs);
      setAdminUsers(usersRes.users);
      setAdminAds(adsRes.ads);
      setFullCrawlStatus(crawlRes.crawl);
      setCronStatus(cronRes.cron);
      setCacheStatus(cacheRes.cache);
      if (meRes.user) {
        setAdminMe(meRes.user);
        if (meRes.user.preferredTranslateLanguage) {
          setAdminTranslateLang(meRes.user.preferredTranslateLanguage);
        }
      }
    } catch (err) {
      if (err instanceof Error && err.message.toLowerCase().includes('administrator')) {
        setAdminToken(null);
        setSessionCacheScope('admin', null);
        setAdminAuthed(false);
        onAdminAuthChange?.(null);
      }
    }
  };

  useEffect(() => {
    if (
      !adminAuthed ||
      !fullCrawlStatus ||
      (fullCrawlStatus.state !== 'running' && fullCrawlStatus.state !== 'stopping')
    ) {
      return;
    }

    const timer = window.setInterval(async () => {
      try {
        const res = await api.getFullCrawlStatus();
        setFullCrawlStatus(res.crawl);
        const processedDelta = res.crawl.novelsProcessed - lastCrawlProcessedRef.current;
        if (
          processedDelta >= 15 ||
          (res.crawl.state !== 'running' && res.crawl.state !== 'stopping')
        ) {
          lastCrawlProcessedRef.current = res.crawl.novelsProcessed;
          await onRefreshAll();
          await loadDashboardData();
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 2500);

    return () => window.clearInterval(timer);
  }, [adminAuthed, fullCrawlStatus?.state]);

  useEffect(() => {
    if (adminAuthed) {
      setAdminStatusLoading(false);
      void loadDashboardData();
      return;
    }
    let mounted = true;
    setAdminStatusLoading(true);
    api
      .getAdminAuthStatus()
      .then((res) => {
        if (!mounted) return;
        setAdminConfigured(res.configured);
        if (res.authenticated && res.user) {
          setSessionCacheScope('admin', res.user.id);
          setAdminAuthed(true);
          onAdminAuthChange?.(res.user);
        }
      })
      .finally(() => {
        if (mounted) setAdminStatusLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [adminAuthed]);

  useEffect(() => {
    if (adminAuthed) {
      void loadDashboardData();
    }
  }, [novels.length, notifications.length, adminAuthed]);

  const loadChaptersForNovel = async (novelId: string) => {
    const novel = novels.find((n) => n.id === novelId);
    if (!novel) {
      setNovelChapters([]);
      return;
    }
    try {
      const res = await api.getNovelDetail(novel.slug, true);
      setNovelChapters(res.chapters);
      if (!editingChapterId) {
        const nextNum =
          res.chapters.length > 0
            ? Math.max(...res.chapters.map((c) => c.number)) + 1
            : 1;
        setChNumber(nextNum);
      }
    } catch {
      setNovelChapters([]);
    }
  };

  useEffect(() => {
    if (selectedNovelId) {
      void loadChaptersForNovel(selectedNovelId);
    }
  }, [selectedNovelId, novels]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications]
  );

  // Admin Auth Handlers
  async function handleAdminAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAdminAuthError('');
    if (!adminConfigured && adminPassword !== adminPasswordConfirm) {
      setAdminAuthError('Konfirmasi password tidak cocok.');
      return;
    }
    if (adminRecaptchaMisconfigured) {
      setAdminAuthError(
        'Konfigurasi Google reCAPTCHA di server belum lengkap. Pastikan RECAPTCHA_SITE_KEY dan RECAPTCHA_SECRET_KEY sudah diatur.'
      );
      return;
    }
    if (adminRecaptchaEnabled && !adminRecaptchaToken) {
      setAdminAuthError('Silakan centang verifikasi Google reCAPTCHA terlebih dahulu.');
      return;
    }
    setAdminSubmitting(true);
    try {
      const tokenArg = adminRecaptchaToken || undefined;
      const res = adminConfigured
        ? await api.loginAdmin(adminPassword, tokenArg)
        : await api.claimAdmin(adminPassword, tokenArg);
      adminRecaptchaRef.current?.reset();
      setAdminToken(res.token);
      setSessionCacheScope('admin', res.user.id);
      setAdminPassword('');
      setAdminPasswordConfirm('');
      setAdminAuthed(true);
      onAdminAuthChange?.(res.user);
    } catch (err) {
      adminRecaptchaRef.current?.reset();
      setAdminAuthError(err instanceof Error ? err.message : 'Admin authentication failed.');
    } finally {
      setAdminSubmitting(false);
    }
  }

  function handleAdminLogout() {
    void api.logoutAdmin().catch(() => {
      // ignore network error during logout cleanup
    });
    setAdminToken(null);
    setSessionCacheScope('admin', null);
    setAdminAuthed(false);
    setStats(null);
    setAdminUsers([]);
    onAdminAuthChange?.(null);
  }

  async function handleApprovalAction(userId: string, nextStatus: 'active' | 'rejected') {
    try {
      const res = await api.approveAdminUser(userId, nextStatus);
      setAdminUsers((prev) =>
        prev.map((u) => (u.id === userId ? res.user : u))
      );
      await onRefreshAll();
      showToast(
        'success',
        nextStatus === 'active'
          ? `Penulis "${res.user.name}" disetujui dan langsung aktif.`
          : `Pengajuan penulis "${res.user.name}" ditolak.`
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal memproses persetujuan.');
    }
  }

  async function handleToggleUserMembership(
    userId: string,
    nextPaid: boolean,
    options?: {
      durationDays?: number | null;
      vipExpiresAt?: string | null;
      vipPlan?: 'monthly' | 'annual' | 'custom' | 'lifetime';
      extend?: boolean;
    }
  ) {
    try {
      const res = await api.toggleAdminUserMembership(userId, nextPaid, options);
      setAdminUsers((prev) => prev.map((u) => (u.id === userId ? res.user : u)));
      showToast(
        'success',
        nextPaid
          ? options?.extend
            ? `Durasi VIP untuk "${res.user.name}" berhasil diperpanjang.`
            : `Membership VIP Bebas Iklan aktif untuk "${res.user.name}".`
          : `Status VIP untuk "${res.user.name}" dinonaktifkan.`
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal memperbarui status VIP.');
    }
  }

  function openCreateUserForm() {
    setEditingUserId(null);
    setFormUserName('');
    setFormUserEmail('');
    setFormUserPassword('');
    setFormUserRole('reader');
    setFormUserStatus('active');
    setFormUserSpecialty('');
    setFormUserBio('');
    setShowUserForm(true);
  }

  function openEditUserForm(u: UserAccount) {
    setEditingUserId(u.id);
    setFormUserName(u.name);
    setFormUserEmail(u.email);
    setFormUserPassword('');
    setFormUserRole(u.role === 'author' ? 'author' : 'reader');
    setFormUserStatus(u.status);
    setFormUserSpecialty(u.specialty || '');
    setFormUserBio(u.bio || '');
    setShowUserForm(true);
  }

  async function handleSaveUserForm(e: React.FormEvent) {
    e.preventDefault();
    setSavingUser(true);
    try {
      if (editingUserId) {
        const res = await api.updateAdminUser(editingUserId, {
          name: formUserName.trim(),
          role: formUserRole,
          status: formUserStatus,
          specialty: formUserSpecialty.trim(),
          bio: formUserBio.trim(),
          newPassword: formUserPassword.trim() || undefined,
        });
        setAdminUsers((prev) => prev.map((u) => (u.id === editingUserId ? res.user : u)));
        showToast('success', `Akun "${res.user.name}" berhasil diperbarui.`);
      } else {
        const res = await api.createAdminUser({
          name: formUserName.trim(),
          email: formUserEmail.trim(),
          password: formUserPassword,
          role: formUserRole,
          status: formUserStatus,
          specialty: formUserSpecialty.trim() || undefined,
          bio: formUserBio.trim() || undefined,
        });
        setAdminUsers((prev) => [res.user, ...prev]);
        showToast('success', `Akun "${res.user.name}" berhasil ditambahkan.`);
      }
      setShowUserForm(false);
      setEditingUserId(null);
      await onRefreshAll();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal menyimpan akun user.');
    } finally {
      setSavingUser(false);
    }
  }

  async function handleDeleteUser(u: UserAccount) {
    try {
      await api.deleteAdminUser(u.id);
      setAdminUsers((prev) => prev.filter((item) => item.id !== u.id));
      await onRefreshAll();
      showToast('success', `Akun "${u.name}" telah dihapus.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal menghapus akun user.');
    }
  }

  async function handleAssignVipFromForm(e: React.FormEvent) {
    e.preventDefault();
    if (!vipAssignUserId) {
      showToast('error', 'Pilih akun user terlebih dahulu.');
      return;
    }
    setSavingVip(true);
    try {
      const options =
        vipAssignMode === 'lifetime'
          ? { vipPlan: 'lifetime' as const, durationDays: 0 }
          : {
              durationDays:
                vipAssignMode === 'custom'
                  ? Math.max(1, Math.min(3650, Math.round(Number(vipAssignCustomDays) || 1)))
                  : Number(vipAssignMode),
            };
      await handleToggleUserMembership(vipAssignUserId, true, options);
    } finally {
      setSavingVip(false);
    }
  }

  async function handleSaveInlineVipDuration(userId: string) {
    setSavingVip(true);
    try {
      const options = editVipLifetime
        ? { vipPlan: 'lifetime' as const, durationDays: 0 }
        : { durationDays: Math.max(1, Math.min(3650, Math.round(Number(editVipDays) || 1))) };
      await handleToggleUserMembership(userId, true, options);
      setEditingVipUserId(null);
    } finally {
      setSavingVip(false);
    }
  }

  // Novel Catalog Manager Handlers
  function resetNovelForm() {
    setEditingNovelId(null);
    setNewTitle('');
    setNewAltTitle('');
    setNewAuthorId(authors[0]?.id || '');
    setNewGenres('Fantasy, Adventure');
    setNewStatus('Ongoing');
    setNewSynopsis('');
    setNewCoverUrl('');
    setNewBigCoverUrl('');
    setNewSlider(false);
  }

  function handleOpenNewNovelForm() {
    if (showNewNovelForm && !editingNovelId) {
      setShowNewNovelForm(false);
      return;
    }
    resetNovelForm();
    setShowNewNovelForm(true);
  }

  function handleStartEditNovel(novel: NovelWithMeta) {
    setEditingNovelId(novel.id);
    setNewTitle(novel.title);
    setNewAltTitle(novel.altTitle || '');
    setNewAuthorId(novel.authorId || authors[0]?.id || '');
    setNewGenres(novel.genres.join(', '));
    setNewStatus(novel.status);
    setNewSynopsis(novel.synopsis);
    setNewCoverUrl(novel.coverUrl || '');
    setNewBigCoverUrl(novel.bigCoverUrl || '');
    setNewSlider(Boolean(novel.featured));
    setShowNewNovelForm(true);
    window.setTimeout(() => {
      novelFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  }

  async function handleNovelImageUpload(kind: 'cover' | 'bigCover', file?: File | null) {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('error', 'Format file harus berupa gambar (PNG, JPG, WEBP, GIF).');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      showToast('error', 'Ukuran gambar maksimal 4 MB.');
      return;
    }
    const setBusy = kind === 'cover' ? setUploadingCover : setUploadingBigCover;
    setBusy(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
        reader.readAsDataURL(file);
      });
      const res = await api.uploadNovelCover(kind, dataUrl, true);
      if (kind === 'cover') {
        setNewCoverUrl(res.url);
        showToast('success', 'Cover image berhasil diunggah.');
      } else {
        setNewBigCoverUrl(res.url);
        showToast('success', 'Big cover berhasil diunggah.');
      }
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal mengunggah gambar.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveNovel(e: React.FormEvent) {
    e.preventDefault();
    if (!newTitle.trim()) return;

    if (!editingNovelId && !newCoverUrl.trim()) {
      showToast('error', 'Cover image wajib diunggah saat menambahkan novel baru.');
      return;
    }

    setCreatingNovel(true);
    try {
      const parsedGenres = newGenres
        .split(',')
        .map((g) => g.trim())
        .filter(Boolean);

      if (editingNovelId) {
        const res = await api.updateNovel(
          editingNovelId,
          {
            title: newTitle.trim(),
            altTitle: newAltTitle.trim(),
            authorId: newAuthorId || authors[0]?.id,
            genres: parsedGenres.length > 0 ? parsedGenres : ['Fantasy'],
            status: newStatus,
            synopsis: newSynopsis.trim(),
            ...(newCoverUrl.trim() ? { coverUrl: newCoverUrl.trim() } : {}),
            bigCoverUrl: newBigCoverUrl.trim() || '',
            featured: newSlider,
          },
          true
        );
        resetNovelForm();
        setShowNewNovelForm(false);
        await onRefreshAll();
        await loadDashboardData();
        showToast('success', `Novel "${res.novel.title}" berhasil diperbarui.`);
      } else {
        const res = await api.createNovel(
          {
            title: newTitle.trim(),
            altTitle: newAltTitle.trim() || undefined,
            authorId: newAuthorId || authors[0]?.id,
            genres: parsedGenres,
            status: newStatus,
            synopsis: newSynopsis.trim(),
            coverUrl: newCoverUrl.trim(),
            bigCoverUrl: newBigCoverUrl.trim() || undefined,
            featured: newSlider,
          },
          true
        );
        resetNovelForm();
        setShowNewNovelForm(false);
        await onRefreshAll();
        await loadDashboardData();
        setSelectedNovelId(res.novel.id);
        showToast('success', `Series "${res.novel.title}" created.`);
      }
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to save novel.');
    } finally {
      setCreatingNovel(false);
    }
  }

  async function handleDeleteNovel(id: string, title: string) {
    try {
      await api.deleteNovel(id);
      await onRefreshAll();
      await loadDashboardData();
      showToast('success', `Deleted "${title}".`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Delete failed.');
    }
  }

  async function handleStartEditChapter(chapterId: string) {
    try {
      const res = await api.getChapterById(chapterId);
      setEditingChapterId(res.chapter.id);
      setChNumber(res.chapter.number);
      setChTitle(res.chapter.title);
      setChContent(res.chapter.content.join('\n\n'));
      setChStatus(res.chapter.status);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to load chapter.');
    }
  }

  function resetChapterEditor() {
    setEditingChapterId(null);
    const nextNum =
      novelChapters.length > 0
        ? Math.max(...novelChapters.map((c) => c.number)) + 1
        : 1;
    setChNumber(nextNum);
    setChTitle('');
    setChContent('');
    setChStatus('published');
  }

  async function handleSaveChapter(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedNovelId || !chContent.trim()) return;
    setSavingChapter(true);
    try {
      if (editingChapterId) {
        const res = await api.updateChapter(
          editingChapterId,
          {
            number: chNumber,
            title: chTitle.trim() || `Chapter ${chNumber}`,
            content: chContent,
            status: chStatus,
          },
          true
        );
        showToast(
          'success',
          res.notification
            ? `Chapter ${res.chapter.number} published & reader notification sent.`
            : `Chapter ${res.chapter.number} updated.`
        );
      } else {
        const res = await api.createChapter(
          selectedNovelId,
          {
            number: chNumber,
            title: chTitle.trim() || `Chapter ${chNumber}`,
            content: chContent,
            status: chStatus,
          },
          true
        );
        showToast(
          'success',
          res.notification
            ? `Chapter ${res.chapter.number} published & readers notified.`
            : `Draft Chapter ${res.chapter.number} saved.`
        );
      }
      resetChapterEditor();
      await onRefreshAll();
      await loadChaptersForNovel(selectedNovelId);
      await loadDashboardData();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to save chapter.');
    } finally {
      setSavingChapter(false);
    }
  }

  async function handleDeleteChapter(chapterId: string) {
    try {
      await api.deleteChapter(chapterId, true);
      if (editingChapterId === chapterId) resetChapterEditor();
      await loadChaptersForNovel(selectedNovelId);
      await onRefreshAll();
      await loadDashboardData();
      showToast('success', 'Chapter removed.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to delete chapter.');
    }
  }

  async function handlePreviewScrape(e: React.FormEvent) {
    e.preventDefault();
    setPreviewing(true);
    setPreviewResult(null);
    try {
      const res = await api.previewScrape({
        url: scrapeUrl.trim(),
        rawHtml: useHtmlFallback && rawHtmlInput.trim() ? rawHtmlInput : undefined,
        cookieHeader: scrapeCookieHeader.trim() || undefined,
        userAgent: scrapeUserAgent.trim() || undefined,
      });
      setPreviewResult(res.preview);
      if (res.preview.blockedByRemote) {
        setUseHtmlFallback(true);
        showToast('error', res.preview.diagnosticMessage || 'Target memblokir request server.');
      } else {
        showToast(
          'success',
          `Terdeteksi ${res.preview.detectedChapters.length} chapter dalam ${res.preview.durationMs}ms.`
        );
      }
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Preview gagal.');
    } finally {
      setPreviewing(false);
    }
  }

  async function handleImportScrape() {
    setImporting(true);
    try {
      const res = await api.importScrape({
        url: scrapeUrl.trim(),
        rawHtml: useHtmlFallback && rawHtmlInput.trim() ? rawHtmlInput : undefined,
        rawChapterHtml:
          useHtmlFallback && rawChapterHtmlInput.trim() ? rawChapterHtmlInput : undefined,
        cookieHeader: scrapeCookieHeader.trim() || undefined,
        userAgent: scrapeUserAgent.trim() || undefined,
        concurrency,
        selectedChapters: previewResult?.detectedChapters,
        previewMeta:
          previewResult && !previewResult.blockedByRemote ? previewResult : undefined,
        autoSync: true,
      });
      await onRefreshAll();
      await loadDashboardData();
      if (res.importedCount === 0 && res.failedCount > 0) {
        showToast(
          'error',
          `Metadata "${res.novel.title}" tersimpan, tetapi 0 chapter terunduh (${res.job.notes || 'gagal mengambil halaman chapter'}).`
        );
      } else {
        showToast(
          'success',
          `Berhasil mengimpor "${res.novel.title}" (${res.importedCount} chapter · ${res.job.chaptersPerSec} ch/s).`
        );
      }
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Import gagal.');
    } finally {
      setImporting(false);
    }
  }

  async function handleSyncWatchedNovel(novelId: string) {
    setSyncingNovelId(novelId);
    try {
      const res = await api.syncNovelSource(
        novelId,
        scrapeCookieHeader.trim() || scrapeUserAgent.trim()
          ? {
              cookieHeader: scrapeCookieHeader.trim() || undefined,
              userAgent: scrapeUserAgent.trim() || undefined,
            }
          : undefined
      );
      await onRefreshAll();
      await loadDashboardData();
      showToast(
        'success',
        res.importedCount > 0
          ? `Sinkronisasi ${res.importedCount} chapter baru dalam ${res.durationMs}ms.`
          : res.message || 'Sudah sinkron dengan sumber.'
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Sinkronisasi gagal.');
    } finally {
      setSyncingNovelId(null);
    }
  }

  async function handleStartFullCrawl(e: React.FormEvent) {
    e.preventDefault();
    setStartingFullCrawl(true);
    try {
      lastCrawlProcessedRef.current = 0;
      const res = await api.startFullCrawl({
        listingUrl: crawlListingUrl.trim(),
        startPage: crawlStartPage,
        endPage: crawlEndPage,
        concurrency: crawlConcurrency,
        skipExisting: crawlSkipExisting,
        cookieHeader: scrapeCookieHeader.trim() || undefined,
        userAgent: scrapeUserAgent.trim() || undefined,
      });
      setFullCrawlStatus(res.crawl);
      showToast(
        'success',
        `Full Web Scrape dimulai: Page ${res.crawl.startPage} → ${res.crawl.endPage}.`
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal memulai Full Web Scrape.');
    } finally {
      setStartingFullCrawl(false);
    }
  }

  async function handleStopFullCrawl() {
    setStoppingFullCrawl(true);
    try {
      const res = await api.stopFullCrawl();
      setFullCrawlStatus(res.crawl);
      showToast('success', 'Menghentikan Full Web Scrape dengan aman...');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal menghentikan crawl.');
    } finally {
      setStoppingFullCrawl(false);
    }
  }

  async function handlePurgeCache() {
    setPurgingCache(true);
    try {
      const res = await api.purgeCache();
      setCacheStatus(res.cache);
      await onRefreshAll();
      await loadDashboardData();
      showToast(
        'success',
        `Cache berhasil di-purge (${res.clearedEntries} entri server + ${res.frontendCleared} entri browser dibersihkan, versi cache v${res.cache.cacheVersion}).`
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal melakukan purge cache.');
    } finally {
      setPurgingCache(false);
    }
  }

  async function handleRunCronNow() {
    setRunningCron(true);
    try {
      const res = await api.runCronNow();
      setCronStatus(res.cron);
      await onRefreshAll();
      await loadDashboardData();
      const s = res.cron.lastSummary;
      showToast(
        'success',
        s
          ? `Cron selesai: cek ${s.checkedNovels} novel Watchlist · ${s.updatedNovels} diperbarui (+${s.newChaptersAdded} chapter baru) · ${s.upToDateNovels} sudah up-to-date.`
          : 'Pengecekan Watchlist selesai.'
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal menjalankan cron Watchlist.');
    } finally {
      setRunningCron(false);
    }
  }

  async function handleToggleCron() {
    setTogglingCron(true);
    try {
      const nextEnabled = !(cronStatus?.enabled ?? true);
      const res = await api.toggleCron(nextEnabled);
      setCronStatus(res.cron);
      showToast(
        'success',
        res.cron.enabled
          ? `Penjadwalan Cron Otomatis (${res.cron.intervalHours} jam sekali) diaktifkan.`
          : 'Penjadwalan Cron Otomatis dijeda.'
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal mengubah status cron.');
    } finally {
      setTogglingCron(false);
    }
  }

  async function handleSaveAuthorProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!editAuthorId) return;
    setSavingAuthor(true);
    try {
      await api.updateAuthor(
        editAuthorId,
        {
          name: authorName,
          bio: authorBio,
          specialty: authorSpecialty,
          location: authorLocation,
          releaseSchedule: authorSchedule,
        },
        true
      );
      await onRefreshAll();
      showToast('success', 'Author profile updated.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setSavingAuthor(false);
    }
  }

  async function handleAssetFileChange(kind: 'logo' | 'favicon', file?: File | null) {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      showToast('error', 'Ukuran file maksimal 2 MB.');
      return;
    }
    const setBusy = kind === 'logo' ? setUploadingLogo : setUploadingFavicon;
    setBusy(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
        reader.readAsDataURL(file);
      });
      const res = await api.uploadAdminAsset(kind, dataUrl);
      if (kind === 'logo') {
        setWpLogoUrl(res.url);
      } else {
        setWpFaviconUrl(res.url);
      }
      onSettingsUpdated(res.settings);
      await onRefreshAll();
      showToast(
        'success',
        kind === 'logo' ? 'Logo website berhasil diunggah.' : 'Favicon website berhasil diunggah.'
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Upload gagal.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const [res, prefRes] = await Promise.all([
        api.updateAdminSettings({
          siteTitle: wpSiteTitle.trim() || 'KathaRealm',
          tagline: wpTagline.trim(),
          logoUrl: wpLogoUrl.trim(),
          faviconUrl: wpFaviconUrl.trim(),
          metaDescription: wpMetaDescription.trim(),
          defaultLanguage: wpDefaultLanguage,
          latestReleasesPerPage: Math.min(
            50,
            Math.max(1, Math.round(Number(wpLatestReleasesPerPage) || 4))
          ),
          sliderLimit: Math.min(
            20,
            Math.max(1, Math.round(Number(wpSliderLimit) || 5))
          ),
          allowRegistration: wpAllowRegistration,
          requireAuthorApproval: wpRequireAuthorApproval,
          googleVerification: wpGoogleVerification.trim(),
          bingVerification: wpBingVerification.trim(),
          yandexVerification: wpYandexVerification.trim(),
          adsEnabled: wpAdsEnabled,
          vipMonthlyPrice: wpVipMonthlyPrice.trim() || 'Rp 29.000',
          footerText: wpFooterText.trim(),
          footerCustomScript: wpFooterCustomScript.trim(),
        }),
        api.updateAdminPreferences({
          preferredTranslateLanguage: adminTranslateLang,
        }),
      ]);
      onSettingsUpdated(res.settings);
      onAdminAuthChange?.(prefRes.user);
      await onRefreshAll();
      showToast('success', 'Site settings, SEO tags, and translation preferences saved.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleToggleGlobalAds() {
    try {
      const next = !wpAdsEnabled;
      const res = await api.updateAdminSettings({ adsEnabled: next });
      setWpAdsEnabled(res.settings.adsEnabled);
      onSettingsUpdated(res.settings);
      await onRefreshAll();
      showToast('success', next ? 'Website ad slots enabled.' : 'Website ad slots paused.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to toggle ads.');
    }
  }

  function resetAdForm() {
    setEditingAdId(null);
    setAdName('');
    setAdSlot('header_leaderboard');
    setAdFormat('banner');
    setAdTitle('');
    setAdDescription('');
    setAdCtaLabel('Learn More');
    setAdTargetUrl('https://example.com');
    setAdImageUrl('');
    setAdScriptCode('');
    setAdActive(true);
  }

  function handleStartEditAd(ad: AdItem) {
    setEditingAdId(ad.id);
    setAdName(ad.name);
    setAdSlot(ad.slot);
    setAdFormat(ad.adFormat || 'banner');
    setAdTitle(ad.title);
    setAdDescription(ad.description);
    setAdCtaLabel(ad.ctaLabel);
    setAdTargetUrl(ad.targetUrl || 'https://example.com');
    setAdImageUrl(ad.imageUrl || '');
    setAdScriptCode(ad.scriptCode || '');
    setAdActive(ad.active);
  }

  async function handleSaveAd(e: React.FormEvent) {
    e.preventDefault();
    setSavingAd(true);
    try {
      const payload =
        adFormat === 'script'
          ? {
              name: adName,
              slot: adSlot,
              adFormat: 'script' as const,
              title: adTitle.trim() || adName.trim(),
              scriptCode: adScriptCode,
              targetUrl: '',
              active: adActive,
            }
          : {
              name: adName,
              slot: adSlot,
              adFormat: 'banner' as const,
              title: adTitle,
              description: adDescription,
              ctaLabel: adCtaLabel,
              targetUrl: adTargetUrl,
              imageUrl: adImageUrl,
              scriptCode: '',
              active: adActive,
            };

      if (editingAdId) {
        await api.updateAdminAd(editingAdId, payload);
        showToast('success', `Ad campaign "${adName}" updated.`);
      } else {
        await api.createAdminAd(payload);
        showToast('success', `Ad campaign "${adName}" created.`);
      }
      resetAdForm();
      await loadDashboardData();
      await onRefreshAll();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to save ad campaign.');
    } finally {
      setSavingAd(false);
    }
  }

  async function handleToggleAdActive(ad: AdItem) {
    try {
      await api.updateAdminAd(ad.id, { active: !ad.active });
      await loadDashboardData();
      await onRefreshAll();
      showToast('success', `Campaign "${ad.name}" ${!ad.active ? 'activated' : 'paused'}.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to update campaign.');
    }
  }

  async function handleDeleteAd(ad: AdItem) {
    try {
      await api.deleteAdminAd(ad.id);
      if (editingAdId === ad.id) resetAdForm();
      await loadDashboardData();
      await onRefreshAll();
      showToast('success', `Deleted ad "${ad.name}".`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to delete ad.');
    }
  }

  const pendingAuthorsCount = useMemo(
    () => adminUsers.filter((u) => u.role === 'author' && u.status === 'pending').length,
    [adminUsers]
  );

  const filteredAdminUsers = useMemo(() => {
    if (approvalFilter === 'all') return adminUsers;
    return adminUsers.filter((u) => u.status === approvalFilter);
  }, [adminUsers, approvalFilter]);

  const userManagerRows = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return adminUsers.filter((u) => {
      if (userRoleFilter !== 'all' && u.role !== userRoleFilter) return false;
      if (userStatusFilter !== 'all' && u.status !== userStatusFilter) return false;
      if (q) {
        const hay = `${u.name} ${u.email} ${u.specialty || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [adminUsers, userSearch, userRoleFilter, userStatusFilter]);

  const vipAccounts = useMemo(() => {
    return adminUsers.filter((u) => Boolean(u.isPaidMember) || Boolean(u.vipExpired));
  }, [adminUsers]);

  const activeVipCount = useMemo(
    () => adminUsers.filter((u) => Boolean(u.isPaidMember)).length,
    [adminUsers]
  );

  const expiredVipCount = useMemo(
    () => adminUsers.filter((u) => Boolean(u.vipExpired) && !u.isPaidMember).length,
    [adminUsers]
  );

  const expiringSoonVipCount = useMemo(() => {
    const sevenDaysMs = 7 * 86_400_000;
    const nowMs = Date.now();
    return adminUsers.filter((u) => {
      if (!u.isPaidMember || !u.vipExpiresAt) return false;
      const diff = new Date(u.vipExpiresAt).getTime() - nowMs;
      return diff > 0 && diff <= sevenDaysMs;
    }).length;
  }, [adminUsers]);

  const filteredVipAccounts = useMemo(() => {
    const q = vipSearch.trim().toLowerCase();
    return vipAccounts.filter((u) => {
      if (vipFilter === 'active' && !u.isPaidMember) return false;
      if (vipFilter === 'expired' && u.isPaidMember) return false;
      if (q) {
        const hay = `${u.name} ${u.email}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [vipAccounts, vipFilter, vipSearch]);

  useEffect(() => {
    if (!vipAssignUserId && adminUsers.length > 0) {
      const firstNonVip = adminUsers.find((u) => !u.isPaidMember) || adminUsers[0];
      setVipAssignUserId(firstNonVip.id);
    }
  }, [adminUsers, vipAssignUserId]);

  const menuItems: {
    id: DashboardTab;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number;
  }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    {
      id: 'approvals',
      label: 'Author Approvals',
      icon: Users,
      badge: pendingAuthorsCount > 0 ? pendingAuthorsCount : undefined,
    },
    {
      id: 'users',
      label: 'User Manager',
      icon: UserCog,
      badge: adminUsers.length > 0 ? adminUsers.length : undefined,
    },
    {
      id: 'vip',
      label: 'VIP Manager',
      icon: Crown,
      badge: activeVipCount > 0 ? activeVipCount : undefined,
    },
    { id: 'novels', label: 'Novel Manager', icon: BookMarked },
    { id: 'chapters', label: 'Chapter Studio', icon: FileText },
    { id: 'scraper', label: 'Auto Scraper', icon: DownloadCloud },
    { id: 'profile', label: 'Author Profile', icon: UserCheck },
    { id: 'ads', label: 'Ads Manager', icon: Megaphone },
    { id: 'settings', label: 'Site Settings', icon: Settings },
  ];

  const liveWordCount = useMemo(
    () => chContent.trim().split(/\s+/).filter(Boolean).length,
    [chContent]
  );

  const watchedNovels = useMemo(
    () =>
      novels.filter(
        (n) => Boolean(n.sourceUrl) && Boolean(n.autoSync) && n.status !== 'Completed'
      ),
    [novels]
  );

  const filteredManagerNovels = useMemo(() => {
    const q = novelManagerSearch.trim().toLowerCase();
    return novels.filter((n) => {
      if (novelManagerStatus !== 'All' && n.status !== novelManagerStatus) {
        return false;
      }
      if (q) {
        const hay = `${n.title} ${n.altTitle || ''} ${n.author.name} ${n.genres.join(' ')} ${n.sourceSite || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [novels, novelManagerSearch, novelManagerStatus]);

  const totalNovelManagerPages = Math.max(
    1,
    Math.ceil(filteredManagerNovels.length / NOVEL_MANAGER_PER_PAGE)
  );
  const safeNovelManagerPage = Math.min(
    Math.max(1, novelManagerPage),
    totalNovelManagerPages
  );
  const novelManagerStartIdx = (safeNovelManagerPage - 1) * NOVEL_MANAGER_PER_PAGE;
  const paginatedManagerNovels = useMemo(
    () =>
      filteredManagerNovels.slice(
        novelManagerStartIdx,
        novelManagerStartIdx + NOVEL_MANAGER_PER_PAGE
      ),
    [filteredManagerNovels, novelManagerStartIdx]
  );

  const goToNovelManagerPage = (nextPage: number) => {
    const clamped = Math.min(totalNovelManagerPages, Math.max(1, nextPage));
    setNovelManagerPage(clamped);
    if (novelManagerTopRef.current) {
      novelManagerTopRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  if (!adminAuthed) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F1F5F9] p-4 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#3C50E0] text-white">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-serif text-xl font-bold text-slate-900 dark:text-white">
                Administrator Panel
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {adminStatusLoading
                  ? 'Memeriksa status akses...'
                  : adminConfigured
                  ? 'Masukkan password administrator untuk masuk ke /admin'
                  : 'Pengaturan awal: buat password administrator'}
              </p>
            </div>
          </div>

          {!adminStatusLoading && (
            <form onSubmit={handleAdminAuthSubmit} className="mt-6 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {adminConfigured ? 'Password Administrator' : 'Password Baru Administrator'}
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-[#3C50E0] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              {!adminConfigured && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Konfirmasi Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={adminPasswordConfirm}
                    onChange={(e) => setAdminPasswordConfirm(e.target.value)}
                    placeholder="Ulangi password administrator"
                    className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-[#3C50E0] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              )}

              <RecaptchaWidget
                ref={adminRecaptchaRef}
                theme={theme}
                onTokenChange={setAdminRecaptchaToken}
                onConfigLoaded={(cfg) => {
                  setAdminRecaptchaEnabled(cfg.enabled);
                  setAdminRecaptchaMisconfigured(cfg.misconfigured);
                }}
              />

              {adminAuthError && (
                <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300">
                  {adminAuthError}
                </p>
              )}

              <button
                type="submit"
                disabled={adminSubmitting}
                className="h-10 w-full cursor-pointer rounded-lg bg-[#3C50E0] text-xs font-semibold text-white hover:bg-[#3244C8] disabled:opacity-50"
              >
                {adminSubmitting
                  ? 'Memverifikasi...'
                  : adminConfigured
                  ? 'Masuk ke Dashboard Admin'
                  : 'Simpan & Aktifkan Admin'}
              </button>
            </form>
          )}

          <div className="mt-6 border-t border-slate-100 pt-4 text-center dark:border-slate-800">
            <button
              type="button"
              onClick={() => onNavigate({ view: 'home' })}
              className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Kembali ke Halaman Utama
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-[#F1F5F9] text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* TailAdmin Dark Sidebar (#1C2434) */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-[260px] flex-col bg-[#1C2434] text-slate-200 transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-700/60 px-6">
          <button
            type="button"
            onClick={() => setTab('overview')}
            className="flex min-w-0 cursor-pointer items-center gap-2.5 text-left"
          >
            {settings.logoUrl ? (
              <img
                src={settings.logoUrl}
                alt={settings.siteTitle}
                referrerPolicy="no-referrer"
                className="h-8 w-8 shrink-0 rounded-lg bg-white/10 object-cover"
              />
            ) : (
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#3C50E0] text-white">
                <Layers className="h-4 w-4" />
              </div>
            )}
            <span className="truncate font-serif text-lg font-bold tracking-tight text-white">
              {settings.siteTitle}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="cursor-pointer text-slate-400 hover:text-white lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-6">
          <p className="mb-3 px-3 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            Menu
          </p>
          <nav className="space-y-1">
            {menuItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTab(item.id);
                    setSidebarOpen(false);
                  }}
                  className={`flex w-full cursor-pointer items-center justify-between rounded-md px-3.5 py-2.5 text-sm font-medium transition-colors ${
                    active
                      ? 'bg-[#333A48] text-white'
                      : 'text-slate-300 hover:bg-[#333A48]/60 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.badge !== undefined && (
                    <span className="rounded bg-amber-500 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-950 tabular-nums">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <p className="mt-8 mb-3 px-3 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            Reader Portal
          </p>
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => onNavigate({ view: 'home' })}
              className="flex w-full cursor-pointer items-center gap-3 rounded-md px-3.5 py-2.5 text-sm font-medium text-slate-300 hover:bg-[#333A48]/60 hover:text-white"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" />
              <span>Return to Site</span>
            </button>
            <button
              type="button"
              onClick={onOpenNotifications}
              className="flex w-full cursor-pointer items-center justify-between rounded-md px-3.5 py-2.5 text-sm font-medium text-slate-300 hover:bg-[#333A48]/60 hover:text-white"
            >
              <span className="flex items-center gap-3">
                <Bell className="h-4 w-4 shrink-0" />
                <span>Notifications</span>
              </span>
              {unreadCount > 0 && (
                <span className="rounded bg-[#3C50E0] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white tabular-nums">
                  {unreadCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* TailAdmin Top Header */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 sm:gap-4 sm:px-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open sidebar"
              className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-md border border-slate-200 text-slate-600 lg:hidden dark:border-slate-700 dark:text-slate-300"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0 truncate text-sm font-medium text-slate-500 dark:text-slate-400">
              <span className="hidden sm:inline">{settings.siteTitle}</span>
              <span className="mx-2 hidden sm:inline">/</span>
              <span className="font-semibold text-slate-900 capitalize dark:text-white">
                {menuItems.find((m) => m.id === tab)?.label}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            <button
              type="button"
              disabled={purgingCache}
              onClick={handlePurgeCache}
              title={
                cacheStatus
                  ? `Purge Server & Frontend Cache (${cacheStatus.entriesCount} entri · v${cacheStatus.cacheVersion})`
                  : 'Purge Server & Frontend Cache'
              }
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-3 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200 dark:hover:bg-amber-900/50"
            >
              <Trash2 className={`h-3.5 w-3.5 ${purgingCache ? 'animate-pulse' : ''}`} />
              <span className="hidden md:inline">
                {purgingCache ? 'Purging...' : 'Purge Cache'}
              </span>
              {cacheStatus && (
                <span className="rounded bg-amber-200/80 px-1.5 py-0.5 font-mono text-[10px] tabular-nums dark:bg-amber-900/70">
                  {cacheStatus.entriesCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Toggle dashboard dark mode"
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={onOpenNotifications}
              aria-label="Notifications"
              className="relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 font-mono text-[10px] font-bold text-white tabular-nums">
                  {unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => onNavigate({ view: 'home' })}
              className="hidden sm:inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md bg-[#3C50E0] px-3.5 text-xs font-semibold text-white hover:bg-[#3244C8] whitespace-nowrap"
            >
              <BookOpen className="h-3.5 w-3.5" />
              View Reader Site
            </button>

            <div className="hidden lg:flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 py-1 pr-2.5 pl-1 dark:border-slate-700 dark:bg-slate-800">
              <AccountAvatar
                user={adminMe}
                name="Administrator"
                seed={adminMe?.avatarSeed || 'admin-root'}
                style={adminMe?.avatarStyle || 'bottts-neutral'}
                role="admin"
                size="sm"
              />
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Admin
              </span>
            </div>

            <button
              type="button"
              onClick={handleAdminLogout}
              title="Sign Out Admin"
              aria-label="Sign Out Admin"
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-600 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-rose-950/50"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Feedback Toast */}
        {toast && (
          <div className="mx-4 mt-4 sm:mx-6">
            <div
              className={`flex items-center justify-between rounded-lg border px-4 py-3 text-xs font-medium ${
                toast.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200'
                  : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200'
              }`}
            >
              <span>{toast.text}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="cursor-pointer opacity-70 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Workspace Body */}
        <div className="flex-1 p-4 sm:p-6">
          {/* TAB 1: OVERVIEW */}
          {tab === 'overview' && (
            <div className="space-y-6">
              {/* 4 TailAdmin KPI Cards */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {[
                  {
                    label: 'Total Cumulative Reads',
                    value: formatNumber(stats?.totalViews ?? 0),
                    sub: 'Across all published series',
                    icon: Eye,
                  },
                  {
                    label: 'Published Chapters',
                    value: String(stats?.publishedChapters ?? 0),
                    sub: `${stats?.draftChapters ?? 0} drafts in queue`,
                    icon: FileText,
                  },
                  {
                    label: 'Active Webnovels',
                    value: String(stats?.totalNovels ?? novels.length),
                    sub: `${watchedNovels.length} auto-sync targets`,
                    icon: BookMarked,
                  },
                  {
                    label: 'Reader Alerts',
                    value: String(unreadCount),
                    sub: `${notifications.length} total notifications`,
                    icon: Bell,
                  },
                ].map((kpi) => {
                  const Icon = kpi.icon;
                  return (
                    <div
                      key={kpi.label}
                      className="rounded-md border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-[#3C50E0] dark:bg-slate-800 dark:text-indigo-400">
                        <Icon className="h-5 w-5" />
                      </div>
                      <div className="mt-4 font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-white">
                        {kpi.value}
                      </div>
                      <div className="mt-1 flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-600 dark:text-slate-300">
                          {kpi.label}
                        </span>
                        <span className="text-slate-400">{kpi.sub}</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Charts + Activity Grid */}
              <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
                {/* 7-Day Traffic Bar Chart */}
                <div className="rounded-md border border-slate-200 bg-white p-6 xl:col-span-8 dark:border-slate-800 dark:bg-slate-900">
                  <div className="mb-6 flex items-center justify-between">
                    <div>
                      <h2 className="text-base font-bold text-slate-900 dark:text-white">
                        Weekly Reader Traffic &amp; Chapter Releases
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Daily chapter impressions and published releases
                      </p>
                    </div>
                    <Activity className="h-4 w-4 text-[#3C50E0]" />
                  </div>

                  {stats && (
                    <div className="grid h-56 grid-cols-7 items-end gap-3 pt-4">
                      {(() => {
                        const maxReads = Math.max(
                          1,
                          ...stats.dailyTraffic.map((d) => d.reads)
                        );
                        return stats.dailyTraffic.map((day) => {
                          const heightPct = Math.max(
                            12,
                            Math.round((day.reads / maxReads) * 100)
                          );
                          return (
                            <div
                              key={day.label}
                              className="flex h-full flex-col items-center justify-end gap-2"
                            >
                              <span className="font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                                {formatNumber(day.reads)}
                              </span>
                              <div className="flex w-full max-w-[36px] flex-1 items-end rounded-t bg-slate-100 dark:bg-slate-800">
                                <div
                                  className="w-full rounded-t bg-[#3C50E0] transition-all"
                                  style={{ height: `${heightPct}%` }}
                                />
                              </div>
                              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                                {day.label}
                              </span>
                            </div>
                          );
                        });
                      })()}
                    </div>
                  )}
                </div>

                {/* Recent Reader Notifications */}
                <div className="rounded-md border border-slate-200 bg-white p-6 xl:col-span-4 dark:border-slate-800 dark:bg-slate-900">
                  <div className="mb-4 flex items-center justify-between">
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">
                      Latest Release Alerts
                    </h2>
                    <button
                      type="button"
                      onClick={onOpenNotifications}
                      className="cursor-pointer text-xs font-semibold text-[#3C50E0] hover:underline dark:text-indigo-400"
                    >
                      Open Center
                    </button>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {notifications.slice(0, 5).map((n) => (
                      <div key={n.id} className="py-3 first:pt-0 last:pb-0">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-[#3C50E0] dark:text-indigo-400">
                            {n.novelTitle}
                          </span>
                          <span className="font-mono text-slate-400 tabular-nums">
                            {formatRelativeTime(n.createdAt)}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-600 line-clamp-2 dark:text-slate-300">
                          {n.message}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Top Performing Series Table */}
              <div className="rounded-md border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                <div className="mb-4 flex items-center justify-between">
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Top Series Performance
                  </h2>
                  <button
                    type="button"
                    onClick={() => setTab('chapters')}
                    className="cursor-pointer text-xs font-semibold text-[#3C50E0] hover:underline dark:text-indigo-400"
                  >
                    Manage Chapters
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                        <th className="px-4 py-3 font-semibold">Series</th>
                        <th className="px-4 py-3 font-semibold">Author</th>
                        <th className="px-4 py-3 font-semibold">Status</th>
                        <th className="px-4 py-3 text-right font-semibold">Chapters</th>
                        <th className="px-4 py-3 text-right font-semibold">Views</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {(stats?.topNovels || []).map((row) => (
                        <tr key={row.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">
                            <button
                              type="button"
                              onClick={() => onNavigate({ view: 'novel', slug: row.slug })}
                              className="cursor-pointer hover:text-[#3C50E0] hover:underline"
                            >
                              {row.title}
                            </button>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                            {row.authorName}
                          </td>
                          <td className="px-4 py-3 text-xs font-medium text-slate-600 dark:text-slate-300">
                            {row.status}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                            {row.chapters}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                            {row.views.toLocaleString('en-US')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: NOVEL MANAGER */}
          {tab === 'novels' && (
            <div ref={novelManagerTopRef} className="space-y-5 scroll-mt-20">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                    Novel Catalog Manager
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Tambah novel baru, edit novel yang sudah terbit, unggah cover &amp; big cover, dan atur slider beranda.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleOpenNewNovelForm}
                  className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-md bg-[#3C50E0] px-4 text-xs font-semibold text-white hover:bg-[#3244C8]"
                >
                  <Plus className="h-4 w-4" />
                  {showNewNovelForm && !editingNovelId ? 'Close Form' : 'New Novel'}
                </button>
              </div>

              {showNewNovelForm && (
                <form
                  ref={novelFormRef}
                  onSubmit={handleSaveNovel}
                  className="grid grid-cols-1 gap-4 rounded-md border border-slate-200 bg-white p-6 md:grid-cols-2 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="md:col-span-2 flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        {editingNovelId ? 'Edit Published Novel' : 'Add New Novel'}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {editingNovelId
                          ? 'Perbarui metadata, cover portrait, big cover opsional, atau status slider novel ini.'
                          : 'Cover image wajib diunggah dari perangkat. Big cover bersifat opsional untuk tampilan slider.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        resetNovelForm();
                        setShowNewNovelForm(false);
                      }}
                      className="cursor-pointer rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
                      aria-label="Close novel form"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Series Title *
                    </label>
                    <input
                      type="text"
                      required
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                      placeholder="e.g. Echoes of the Jade Lantern"
                      className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 text-sm focus:border-[#3C50E0] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Alternate / Original Title
                    </label>
                    <input
                      type="text"
                      value={newAltTitle}
                      onChange={(e) => setNewAltTitle(e.target.value)}
                      placeholder="Optional original title"
                      className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 text-sm focus:border-[#3C50E0] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Author / Translator
                    </label>
                    <select
                      value={newAuthorId}
                      onChange={(e) => setNewAuthorId(e.target.value)}
                      className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-800"
                    >
                      {authors.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Status
                    </label>
                    <select
                      value={newStatus}
                      onChange={(e) => setNewStatus(e.target.value as NovelStatus)}
                      className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-800"
                    >
                      <option value="Ongoing">Ongoing</option>
                      <option value="Completed">Completed</option>
                      <option value="Hiatus">Hiatus</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Genres (comma-separated)
                    </label>
                    <input
                      type="text"
                      value={newGenres}
                      onChange={(e) => setNewGenres(e.target.value)}
                      className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Slider (Ya / Tidak · Khusus Administrator)
                    </label>
                    <select
                      value={newSlider ? 'ya' : 'tidak'}
                      onChange={(e) => setNewSlider(e.target.value === 'ya')}
                      className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-800"
                    >
                      <option value="tidak">Tidak</option>
                      <option value="ya">Ya (Tampilkan di Slider Beranda)</option>
                    </select>
                  </div>

                  {/* Cover Image Upload (Required for new novels) */}
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/40">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                        Cover Image{' '}
                        <span className="text-rose-600 dark:text-rose-400">
                          {editingNovelId ? '(Upload Image)' : '(Wajib · Upload Image)'}
                        </span>
                      </label>
                      {newCoverUrl && (
                        <span className="font-mono text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                          Uploaded
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-4">
                      <div className="h-24 w-16 shrink-0 overflow-hidden rounded border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
                        {newCoverUrl ? (
                          <img
                            src={newCoverUrl}
                            alt="Cover preview"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full flex-col items-center justify-center text-slate-400">
                            <Image className="h-5 w-5" />
                            <span className="mt-1 text-[9px]">3:4</span>
                          </div>
                        )}
                      </div>

                      <div className="flex-1 space-y-2">
                        <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800">
                          <Upload className="h-3.5 w-3.5" />
                          {uploadingCover
                            ? 'Mengunggah...'
                            : newCoverUrl
                            ? 'Ganti Cover Image'
                            : 'Upload Cover Image'}
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/gif"
                            disabled={uploadingCover}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              void handleNovelImageUpload('cover', file);
                              e.target.value = '';
                            }}
                            className="sr-only"
                          />
                        </label>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Format PNG, JPG, WEBP, atau GIF (maks. 4 MB). Rasio portrait direkomendasikan.
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Big Cover Upload (Optional) */}
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/40">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                        Big Cover{' '}
                        <span className="text-slate-500 dark:text-slate-400">
                          (Opsional · Upload Image)
                        </span>
                      </label>
                      {newBigCoverUrl && (
                        <button
                          type="button"
                          onClick={() => setNewBigCoverUrl('')}
                          className="cursor-pointer text-[11px] font-medium text-rose-600 hover:underline dark:text-rose-400"
                        >
                          Hapus Big Cover
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-4">
                      <div className="h-24 w-36 shrink-0 overflow-hidden rounded border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
                        {newBigCoverUrl ? (
                          <img
                            src={newBigCoverUrl}
                            alt="Big cover preview"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full flex-col items-center justify-center text-slate-400">
                            <Image className="h-5 w-5" />
                            <span className="mt-1 text-[9px]">16:9 Banner</span>
                          </div>
                        )}
                      </div>

                      <div className="flex-1 space-y-2">
                        <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800">
                          <Upload className="h-3.5 w-3.5" />
                          {uploadingBigCover
                            ? 'Mengunggah...'
                            : newBigCoverUrl
                            ? 'Ganti Big Cover'
                            : 'Upload Big Cover'}
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/gif"
                            disabled={uploadingBigCover}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              void handleNovelImageUpload('bigCover', file);
                              e.target.value = '';
                            }}
                            className="sr-only"
                          />
                        </label>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Banner lebar (16:9) untuk latar Slider &amp; header detail novel.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="md:col-span-2">
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Synopsis *
                    </label>
                    <textarea
                      rows={3}
                      required
                      value={newSynopsis}
                      onChange={(e) => setNewSynopsis(e.target.value)}
                      placeholder="Write a compelling summary..."
                      className="w-full rounded-md border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>

                  <div className="md:col-span-2 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        resetNovelForm();
                        setShowNewNovelForm(false);
                      }}
                      className="h-10 cursor-pointer rounded-md border border-slate-200 px-4 text-xs font-semibold dark:border-slate-700"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={creatingNovel || uploadingCover || uploadingBigCover}
                      className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-md bg-[#3C50E0] px-5 text-xs font-semibold text-white hover:bg-[#3244C8] disabled:opacity-50"
                    >
                      <Save className="h-3.5 w-3.5" />
                      {creatingNovel
                        ? 'Saving...'
                        : editingNovelId
                        ? 'Save Novel Changes'
                        : 'Create Series'}
                    </button>
                  </div>
                </form>
              )}

              {/* Novel Manager Search & Filter Bar */}
              <div className="flex flex-col gap-3 rounded-md border border-slate-200 bg-white p-3.5 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900">
                <div className="relative flex-1 sm:max-w-sm">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={novelManagerSearch}
                    onChange={(e) => {
                      setNovelManagerSearch(e.target.value);
                      setNovelManagerPage(1);
                    }}
                    placeholder="Cari judul, author, genre..."
                    className="h-9 w-full rounded-md border border-slate-200 bg-slate-50 pr-3 pl-9 text-xs text-slate-900 focus:border-[#3C50E0] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1 rounded-md bg-slate-100 p-1 dark:bg-slate-800">
                    {(['All', 'Ongoing', 'Completed', 'Hiatus'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => {
                          setNovelManagerStatus(st);
                          setNovelManagerPage(1);
                        }}
                        className={`cursor-pointer rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                          novelManagerStatus === st
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                  <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                    {filteredManagerNovels.length} novel
                  </span>
                </div>
              </div>

              <div className="rounded-md border border-slate-200 bg-white overflow-x-auto dark:border-slate-800 dark:bg-slate-900">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                      <th className="px-4 py-3 font-semibold">Novel</th>
                      <th className="px-4 py-3 font-semibold">Author</th>
                      <th className="px-4 py-3 font-semibold">Slider</th>
                      <th className="px-4 py-3 font-semibold">Source</th>
                      <th className="px-4 py-3 text-right font-semibold">Chapters</th>
                      <th className="px-4 py-3 text-right font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {paginatedManagerNovels.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400"
                        >
                          Tidak ada novel yang cocok dengan filter pencarian.
                        </td>
                      </tr>
                    ) : (
                      paginatedManagerNovels.map((n) => (
                        <tr key={n.id}>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <CoverArt
                                src={n.coverUrl}
                                title={n.title}
                                accent={n.coverAccent}
                                compact
                                className="h-12 w-9 shrink-0 rounded"
                              />
                              <div>
                                <p className="font-semibold text-slate-900 dark:text-white">
                                  {n.title}
                                </p>
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                  {n.status} · {n.genres.slice(0, 2).join(', ')}
                                  {n.bigCoverUrl ? ' · Big Cover' : ''}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                            {n.author.name}
                          </td>
                          <td className="px-4 py-3 text-xs">
                            <span
                              className={`font-semibold ${
                                n.featured
                                  ? 'text-indigo-600 dark:text-indigo-400'
                                  : 'text-slate-400'
                              }`}
                            >
                              {n.featured ? 'Ya' : 'Tidak'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                            {n.sourceSite || 'Original'}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                            {n.chapterCount}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleStartEditNovel(n)}
                                className="inline-flex cursor-pointer items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-300"
                              >
                                <Edit3 className="h-3 w-3" />
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedNovelId(n.id);
                                  setTab('chapters');
                                }}
                                className="cursor-pointer rounded border border-slate-200 px-2.5 py-1 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                              >
                                Chapters
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteNovel(n.id, n.title)}
                                aria-label={`Delete ${n.title}`}
                                className="cursor-pointer rounded border border-slate-200 p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Novel Manager Pagination Navigation (20 novels per page, matching frontend menu) */}
              {filteredManagerNovels.length > 0 && (
                <nav
                  aria-label="Novel manager pagination"
                  className="flex flex-col items-center justify-between gap-3 rounded-md border border-slate-200 bg-white px-4 py-3 sm:flex-row dark:border-slate-800 dark:bg-slate-900"
                >
                  <span className="text-center text-xs text-slate-500 tabular-nums sm:text-left dark:text-slate-400">
                    Showing {novelManagerStartIdx + 1}–
                    {Math.min(
                      novelManagerStartIdx + paginatedManagerNovels.length,
                      filteredManagerNovels.length
                    )}{' '}
                    of {filteredManagerNovels.length} · Page {safeNovelManagerPage}/
                    {totalNovelManagerPages}
                  </span>

                  <div className="flex flex-wrap items-center justify-center gap-1.5">
                    <button
                      type="button"
                      disabled={safeNovelManagerPage <= 1}
                      onClick={() => goToNovelManagerPage(safeNovelManagerPage - 1)}
                      className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap sm:h-8 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      <span>Prev</span>
                    </button>

                    {buildDashboardCompactPages(
                      safeNovelManagerPage,
                      totalNovelManagerPages
                    ).map((item, idx) =>
                      item === 'ellipsis' ? (
                        <span
                          key={`nm-ellipsis-${idx}`}
                          className="px-1 font-mono text-xs text-slate-400"
                        >
                          ...
                        </span>
                      ) : (
                        <button
                          key={item}
                          type="button"
                          onClick={() => goToNovelManagerPage(item)}
                          aria-current={item === safeNovelManagerPage ? 'page' : undefined}
                          className={`h-9 min-w-9 cursor-pointer rounded-md px-2 font-mono text-xs font-semibold tabular-nums transition-colors sm:h-8 sm:min-w-8 ${
                            item === safeNovelManagerPage
                              ? 'bg-[#3C50E0] text-white'
                              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                          }`}
                        >
                          {item}
                        </button>
                      )
                    )}

                    <button
                      type="button"
                      disabled={safeNovelManagerPage >= totalNovelManagerPages}
                      onClick={() => goToNovelManagerPage(safeNovelManagerPage + 1)}
                      className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap sm:h-8 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      <span>Next</span>
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </nav>
              )}
            </div>
          )}

          {/* TAB 3: CHAPTER STUDIO */}
          {tab === 'chapters' && (
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
              {/* Chapter Editor Form */}
              <form
                onSubmit={handleSaveChapter}
                className="space-y-4 rounded-md border border-slate-200 bg-white p-6 xl:col-span-6 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
                  <div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">
                      {editingChapterId ? 'Edit Chapter' : 'Publish New Chapter'}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Publishing immediately triggers reader release notifications.
                    </p>
                  </div>
                  {editingChapterId && (
                    <button
                      type="button"
                      onClick={resetChapterEditor}
                      className="cursor-pointer text-xs font-medium text-[#3C50E0] hover:underline"
                    >
                      New Chapter Instead
                    </button>
                  )}
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Target Novel
                  </label>
                  <select
                    value={selectedNovelId}
                    onChange={(e) => {
                      setSelectedNovelId(e.target.value);
                      setEditingChapterId(null);
                    }}
                    className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-800"
                  >
                    {novels.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Chapter #
                    </label>
                    <input
                      type="number"
                      min={1}
                      step="0.1"
                      required
                      value={chNumber}
                      onChange={(e) => setChNumber(Number(e.target.value))}
                      className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 font-mono text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Chapter Title
                    </label>
                    <input
                      type="text"
                      required
                      value={chTitle}
                      onChange={(e) => setChTitle(e.target.value)}
                      placeholder="e.g. Echoes Across the Courtyard"
                      className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <label className="font-semibold text-slate-700 dark:text-slate-300">
                      Chapter Manuscript (separated by blank lines)
                    </label>
                    <span className="font-mono text-slate-500 tabular-nums">
                      {liveWordCount} words
                    </span>
                  </div>
                  <textarea
                    rows={11}
                    required
                    value={chContent}
                    onChange={(e) => setChContent(e.target.value)}
                    placeholder="Write or paste your chapter paragraphs here..."
                    className="w-full rounded-md border border-slate-200 bg-slate-50 p-3 font-serif text-sm leading-relaxed focus:border-[#3C50E0] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setChStatus('published')}
                      className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold ${
                        chStatus === 'published'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      Publish &amp; Notify
                    </button>
                    <button
                      type="button"
                      onClick={() => setChStatus('draft')}
                      className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold ${
                        chStatus === 'draft'
                          ? 'bg-amber-600 text-white'
                          : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      Save as Draft
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={savingChapter}
                    className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-md bg-[#3C50E0] px-5 text-xs font-semibold text-white hover:bg-[#3244C8] disabled:opacity-50"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {savingChapter
                      ? 'Saving...'
                      : editingChapterId
                      ? 'Update Chapter'
                      : chStatus === 'published'
                      ? 'Publish Chapter'
                      : 'Save Draft'}
                  </button>
                </div>
              </form>

              {/* Chapter List for Selected Novel */}
              <div className="rounded-md border border-slate-200 bg-white p-6 xl:col-span-6 dark:border-slate-800 dark:bg-slate-900">
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">
                      Managed Chapters ({novelChapters.length})
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Click edit to modify content or toggle publish state
                    </p>
                  </div>
                </div>

                <div className="max-h-[540px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {novelChapters.length === 0 ? (
                    <p className="py-10 text-center text-xs text-slate-500">
                      No chapters yet for this novel. Write the first chapter on the left.
                    </p>
                  ) : (
                    [...novelChapters]
                      .sort((a, b) => b.number - a.number)
                      .map((ch) => (
                        <div
                          key={ch.id}
                          className="flex items-center justify-between gap-3 py-3"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 text-xs">
                              <span className="font-mono font-semibold text-[#3C50E0] tabular-nums dark:text-indigo-400">
                                Ch. {ch.number}
                              </span>
                              <span
                                className={`font-medium ${
                                  ch.status === 'published'
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-amber-600 dark:text-amber-400'
                                }`}
                              >
                                {ch.status === 'published' ? 'Published' : 'Draft'}
                              </span>
                              <span className="font-mono text-slate-400 tabular-nums">
                                · {ch.wordCount} words
                              </span>
                            </div>
                            <p className="truncate text-sm font-medium text-slate-900 dark:text-white">
                              {ch.title}
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleStartEditChapter(ch.id)}
                              aria-label={`Edit chapter ${ch.number}`}
                              className="cursor-pointer rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteChapter(ch.id)}
                              aria-label={`Delete chapter ${ch.number}`}
                              className="cursor-pointer rounded border border-slate-200 p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: READNOVELFULL, NOVELPING, NOVELROLL & NOVELFULL AUTO SCRAPER */}
          {tab === 'scraper' && (
            <div className="space-y-6">
              {/* Full Web Scrape (Latest Release Novels Page 125 -> 1) */}
              <div className="rounded-md border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
                  <div>
                    <h2 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
                      <Database className="h-4 w-4 text-[#3C50E0]" />
                      Full Web Scrape — Latest Release Novels (Page 125 → 1)
                    </h2>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Crawl otomatis seluruh novel di daftar Latest Release Novels dari halaman akhir menuju halaman pertama.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                    <span className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      Completed → Simpan DB Saja (Non-Watchlist)
                    </span>
                    <span className="rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
                      Ongoing → Watchlist + Simpan DB
                    </span>
                  </div>
                </div>

                <form onSubmit={handleStartFullCrawl} className="mt-4 space-y-4">
                  <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
                    <div className="lg:col-span-6">
                      <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        URL Daftar Latest Release Novels
                      </label>
                      <input
                        type="url"
                        required
                        value={crawlListingUrl}
                        onChange={(e) => setCrawlListingUrl(e.target.value)}
                        placeholder="https://readnovelfull.com/novel-list/latest-release-novel?page=125"
                        className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 text-sm focus:border-[#3C50E0] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800"
                      />
                    </div>
                    <div className="lg:col-span-2">
                      <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Dari Page
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={1000}
                        value={crawlStartPage}
                        onChange={(e) => setCrawlStartPage(Number(e.target.value) || 125)}
                        className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                      />
                    </div>
                    <div className="lg:col-span-2">
                      <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Sampai Page
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={1000}
                        value={crawlEndPage}
                        onChange={(e) => setCrawlEndPage(Number(e.target.value) || 1)}
                        className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                      />
                    </div>
                    <div className="lg:col-span-2">
                      <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Workers Chapter
                      </label>
                      <select
                        value={crawlConcurrency}
                        onChange={(e) => setCrawlConcurrency(Number(e.target.value))}
                        className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                      >
                        <option value={6}>6x Fast</option>
                        <option value={10}>10x Turbo</option>
                        <option value={16}>16x Ultra</option>
                        <option value={20}>20x Max</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={crawlSkipExisting}
                        onChange={(e) => setCrawlSkipExisting(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 text-[#3C50E0]"
                      />
                      Lewati novel yang sudah ada chapternya di DB (tetap sinkronkan aturan Watchlist)
                    </label>

                    <div className="flex items-center gap-2">
                      {fullCrawlStatus &&
                      (fullCrawlStatus.state === 'running' ||
                        fullCrawlStatus.state === 'stopping') ? (
                        <button
                          type="button"
                          disabled={stoppingFullCrawl || fullCrawlStatus.state === 'stopping'}
                          onClick={handleStopFullCrawl}
                          className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-md bg-rose-600 px-4 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                        >
                          <Square className="h-3.5 w-3.5" />
                          {fullCrawlStatus.state === 'stopping'
                            ? 'Menghentikan...'
                            : 'Hentikan Full Scrape'}
                        </button>
                      ) : (
                        <button
                          type="submit"
                          disabled={startingFullCrawl}
                          className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-md bg-[#3C50E0] px-5 text-xs font-semibold text-white hover:bg-[#3244C8] disabled:opacity-50"
                        >
                          <Play className="h-3.5 w-3.5" />
                          {startingFullCrawl
                            ? 'Memulai...'
                            : `Mulai Full Web Scrape (Page ${crawlStartPage} → ${crawlEndPage})`}
                        </button>
                      )}
                    </div>
                  </div>
                </form>

                {fullCrawlStatus && fullCrawlStatus.state !== 'idle' && (
                  <div className="mt-5 space-y-4 rounded-md border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-100">
                        <span
                          className={`inline-block h-2.5 w-2.5 rounded-full ${
                            fullCrawlStatus.state === 'running'
                              ? 'animate-pulse bg-emerald-500'
                              : fullCrawlStatus.state === 'stopping'
                              ? 'bg-amber-500'
                              : fullCrawlStatus.state === 'completed'
                              ? 'bg-[#3C50E0]'
                              : fullCrawlStatus.state === 'failed'
                              ? 'bg-rose-500'
                              : 'bg-slate-400'
                          }`}
                        />
                        <span className="uppercase">{fullCrawlStatus.state}</span>
                        <span className="font-mono text-slate-500 dark:text-slate-400">
                          · Page {fullCrawlStatus.currentPage} ({fullCrawlStatus.pagesProcessed}/
                          {fullCrawlStatus.totalPages} halaman)
                        </span>
                      </div>
                      {fullCrawlStatus.currentNovelTitle && (
                        <span className="max-w-md truncate text-slate-600 dark:text-slate-300">
                          Sedang memproses:{' '}
                          <strong className="text-slate-900 dark:text-white">
                            {fullCrawlStatus.currentNovelTitle}
                          </strong>
                        </span>
                      )}
                    </div>

                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                      <div
                        className="h-full bg-[#3C50E0] transition-all duration-300"
                        style={{
                          width: `${Math.min(
                            100,
                            Math.round(
                              (fullCrawlStatus.pagesProcessed /
                                Math.max(1, fullCrawlStatus.totalPages)) *
                                100
                            )
                          )}%`,
                        }}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <div className="rounded border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
                        <p className="text-[11px] font-medium text-slate-500">
                          Completed (DB Only)
                        </p>
                        <p className="mt-1 font-mono text-lg font-bold text-slate-900 tabular-nums dark:text-white">
                          {fullCrawlStatus.completedSavedCount}
                        </p>
                      </div>
                      <div className="rounded border border-emerald-200 bg-emerald-50/50 p-3 dark:border-emerald-900/50 dark:bg-emerald-950/20">
                        <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                          Ongoing (Watchlist + DB)
                        </p>
                        <p className="mt-1 font-mono text-lg font-bold text-emerald-700 tabular-nums dark:text-emerald-300">
                          {fullCrawlStatus.ongoingWatchedCount}
                        </p>
                      </div>
                      <div className="rounded border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
                        <p className="text-[11px] font-medium text-slate-500">
                          Chapter Tersimpan
                        </p>
                        <p className="mt-1 font-mono text-lg font-bold text-[#3C50E0] tabular-nums dark:text-indigo-400">
                          {fullCrawlStatus.chaptersImportedCount}
                        </p>
                      </div>
                      <div className="rounded border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
                        <p className="text-[11px] font-medium text-slate-500">
                          Dilewati / Gagal
                        </p>
                        <p className="mt-1 font-mono text-lg font-bold text-slate-700 tabular-nums dark:text-slate-200">
                          {fullCrawlStatus.novelsSkipped} / {fullCrawlStatus.novelsFailed}
                        </p>
                      </div>
                    </div>

                    {fullCrawlStatus.recentLogs.length > 0 && (
                      <div className="max-h-48 overflow-y-auto divide-y divide-slate-200 rounded border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-700 dark:bg-slate-900">
                        {fullCrawlStatus.recentLogs.map((log, idx) => (
                          <div
                            key={`${log.time}-${log.url}-${idx}`}
                            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                          >
                            <div className="min-w-0 flex-1">
                              <span className="font-mono text-[11px] text-slate-400">
                                p.{log.page}
                              </span>{' '}
                              <span className="font-semibold text-slate-800 dark:text-slate-100">
                                {log.title}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 text-[11px]">
                              <span
                                className={`rounded px-1.5 py-0.5 font-semibold ${
                                  log.status === 'Completed'
                                    ? 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                    : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                }`}
                              >
                                {log.status}
                              </span>
                              <span
                                className={`font-medium ${
                                  log.action === 'failed'
                                    ? 'text-rose-600'
                                    : log.watchlisted
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {log.action === 'saved'
                                  ? `${log.watchlisted ? 'Watchlist + DB' : 'DB Only'} · +${log.chaptersImported} ch.`
                                  : log.message || log.action}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
                {/* Scraper Control Panel */}
                <form
                  onSubmit={handlePreviewScrape}
                  className="space-y-4 rounded-md border border-slate-200 bg-white p-6 xl:col-span-6 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
                    <div>
                      <h2 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
                        <Zap className="h-4 w-4 text-[#3C50E0]" />
                        ReadNovelFull · NovelPing · NovelRoll · NovelFull
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Mendukung impor penuh tanpa batas batch chapter dengan AJAX Full TOC &amp; Cloudflare Fallback
                      </p>
                    </div>
                  </div>

                  {/* Quick Adapter Presets */}
                  <div>
                    <span className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Target Adapters (4 Aktif)
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        {
                          label: 'ReadNovelFull.com',
                          url: 'https://readnovelfull.com/lewd-system-every-scream-and-moan-is-exp.html',
                        },
                        {
                          label: 'NovelPing.com',
                          url: 'https://novelping.com/book/the-omniscient#tab-chapters-title',
                        },
                        {
                          label: 'NovelRoll.com',
                          url: 'https://novelroll.com/book/lewd-system-every-scream-and-moan-is-exp',
                        },
                        {
                          label: 'NovelFull.com',
                          url: 'https://novelfull.com/who-says-i-m-not-a-proper-adventurer.html',
                        },
                      ].map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => setScrapeUrl(preset.url)}
                          className={`cursor-pointer rounded border px-2.5 py-1 text-xs font-medium transition-colors ${
                            scrapeUrl.includes(preset.label.toLowerCase())
                              ? 'border-[#3C50E0] bg-[#3C50E0]/10 text-[#3C50E0] dark:border-indigo-400 dark:text-indigo-300'
                              : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-[#3C50E0] hover:text-[#3C50E0] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Novel Index URL
                    </label>
                    <div className="relative">
                      <Globe className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        type="url"
                        value={scrapeUrl}
                        onChange={(e) => setScrapeUrl(e.target.value)}
                        placeholder="https://readnovelfull.com/lewd-system-every-scream-and-moan-is-exp.html"
                        className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 pr-3 pl-9 text-sm focus:border-[#3C50E0] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Cakupan Impor Chapter
                      </label>
                      <div className="flex h-10 items-center rounded-md border border-emerald-200 bg-emerald-50/70 px-3 text-xs font-semibold text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300">
                        Semua Chapter Terdeteksi (Tanpa Batas)
                      </div>
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Parallel Workers
                      </label>
                      <select
                        value={concurrency}
                        onChange={(e) => setConcurrency(Number(e.target.value))}
                        className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                      >
                        <option value={6}>6x Fast</option>
                        <option value={10}>10x Turbo</option>
                        <option value={16}>16x Ultra</option>
                        <option value={20}>20x Max</option>
                      </select>
                    </div>
                  </div>

                  {/* Cloudflare Cookie & Raw HTML Fallback */}
                  <div className="rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/60">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setUseHtmlFallback((v) => !v)}
                        className="cursor-pointer text-xs font-semibold text-slate-700 hover:text-[#3C50E0] dark:text-slate-200"
                      >
                        {useHtmlFallback
                          ? 'Sembunyikan Mode Manual / Bypass Cloudflare'
                          : 'Buka Mode Manual / Bypass Cloudflare (Jika Server Kena 403)'}
                      </button>
                      {useHtmlFallback && (
                        <div className="flex flex-wrap items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => {
                              setScrapeUrl(
                                'https://novelping.com/book/the-omniscient#tab-chapters-title'
                              );
                              setRawHtmlInput(SAMPLE_NOVELPING_HTML);
                              setRawChapterHtmlInput(SAMPLE_CHAPTER_HTML);
                            }}
                            className="cursor-pointer text-[11px] font-semibold text-[#3C50E0] hover:underline dark:text-indigo-400"
                          >
                            Sample NovelPing
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setScrapeUrl(
                                'https://novelroll.com/book/lewd-system-every-scream-and-moan-is-exp'
                              );
                              setRawHtmlInput(SAMPLE_NOVELROLL_HTML);
                              setRawChapterHtmlInput(SAMPLE_CHAPTER_HTML);
                            }}
                            className="cursor-pointer text-[11px] font-semibold text-slate-600 hover:underline dark:text-slate-300"
                          >
                            Sample NovelRoll
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setScrapeUrl(
                                'https://novelfull.com/who-says-i-m-not-a-proper-adventurer.html'
                              );
                              setRawHtmlInput(SAMPLE_NOVELFULL_HTML);
                              setRawChapterHtmlInput(SAMPLE_CHAPTER_HTML);
                            }}
                            className="cursor-pointer text-[11px] font-semibold text-slate-600 hover:underline dark:text-slate-300"
                          >
                            Sample NovelFull
                          </button>
                        </div>
                      )}
                    </div>

                    {useHtmlFallback && (
                      <div className="mt-3 space-y-3">
                        <div className="rounded border border-indigo-200 bg-indigo-50/70 p-2.5 text-[11px] text-slate-700 dark:border-indigo-900/60 dark:bg-indigo-950/30 dark:text-slate-200">
                          <p className="font-semibold text-[#3C50E0] dark:text-indigo-300">
                            Ambil Otomatis dari Browser Laptop Anda (Tanpa Cloudflare):
                          </p>
                          <p className="mt-0.5 leading-relaxed">
                            Buka URL novel di browser laptop, tekan <kbd className="rounded border px-1">F12</kbd> → tab <b>Console</b>, jalankan script di bawah untuk mengunduh file <code>.json</code> (novel + banyak chapter sekaligus), lalu unggah file tersebut di sini.
                          </p>
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await navigator.clipboard.writeText(LAPTOP_BROWSER_SNIPPET);
                                  showToast('success', 'Script browser berhasil disalin ke clipboard.');
                                } catch {
                                  showToast(
                                    'error',
                                    'Browser memblokir salin otomatis—buka "Lihat Script" di sebelah untuk menyalin manual.'
                                  );
                                }
                              }}
                              className="cursor-pointer rounded bg-[#3C50E0] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#3244C8]"
                            >
                              Salin Script Browser
                            </button>
                            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                              <Upload className="h-3 w-3" />
                              Upload File .json / .html
                              <input
                                type="file"
                                accept=".json,.html,.htm,application/json,text/html"
                                className="hidden"
                                onChange={async (e) => {
                                  const file = e.target.files?.[0];
                                  if (!file) return;
                                  const text = await file.text();
                                  setRawHtmlInput(text);
                                  try {
                                    const parsed = JSON.parse(text) as { url?: string; chapters?: unknown[] };
                                    if (parsed.url) setScrapeUrl(parsed.url);
                                    showToast(
                                      'success',
                                      `File "${file.name}" dimuat (${Array.isArray(parsed.chapters) ? parsed.chapters.length : 0} chapter). Klik Scan & Preview atau Scrape & Import Now.`
                                    );
                                  } catch {
                                    showToast('success', `File HTML "${file.name}" dimuat.`);
                                  }
                                  e.target.value = '';
                                }}
                              />
                            </label>
                          </div>
                          <details className="mt-2">
                            <summary className="cursor-pointer text-[11px] font-medium text-slate-600 hover:text-[#3C50E0] dark:text-slate-300">
                              Lihat / Salin Script Manual
                            </summary>
                            <textarea
                              readOnly
                              rows={2}
                              value={LAPTOP_BROWSER_SNIPPET}
                              onFocus={(e) => e.currentTarget.select()}
                              className="mt-1.5 w-full rounded border border-slate-200 bg-white p-1.5 font-mono text-[10px] dark:border-slate-700 dark:bg-slate-900"
                            />
                          </details>
                        </div>

                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <div>
                            <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                              Cookie cf_clearance (Opsional untuk lokal/VPS)
                            </label>
                            <input
                              type="text"
                              value={scrapeCookieHeader}
                              onChange={(e) => setScrapeCookieHeader(e.target.value)}
                              placeholder="cf_clearance=..."
                              className="h-9 w-full rounded border border-slate-200 bg-white px-2.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                              Browser User-Agent (Opsional)
                            </label>
                            <input
                              type="text"
                              value={scrapeUserAgent}
                              onChange={(e) => setScrapeUserAgent(e.target.value)}
                              placeholder="Mozilla/5.0 ..."
                              className="h-9 w-full rounded border border-slate-200 bg-white px-2.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                            File JSON Bundle atau HTML Halaman Novel (View Page Source)
                          </label>
                          <textarea
                            rows={4}
                            value={rawHtmlInput}
                            onChange={(e) => setRawHtmlInput(e.target.value)}
                            placeholder="Paste isi file .json dari Script Browser Laptop, atau paste View Page Source HTML halaman buku NovelPing / NovelRoll / NovelFull..."
                            className="w-full rounded border border-slate-200 bg-white p-2.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                          />
                        </div>

                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                            HTML Halaman Chapter (Opsional jika pakai View Page Source)
                          </label>
                          <textarea
                            rows={3}
                            value={rawChapterHtmlInput}
                            onChange={(e) => setRawChapterHtmlInput(e.target.value)}
                            placeholder="Paste HTML halaman chapter (bisa lebih dari 1 HTML digabung) yang berisi #chr-content atau #chapter-content..."
                            className="w-full rounded border border-slate-200 bg-white p-2.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="submit"
                      disabled={previewing}
                      className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-md border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    >
                      {previewing ? 'Scanning DOM...' : '1. Scan & Preview'}
                    </button>

                    <button
                      type="button"
                      disabled={importing}
                      onClick={handleImportScrape}
                      className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-md bg-[#3C50E0] px-5 text-xs font-semibold text-white hover:bg-[#3244C8] disabled:opacity-50"
                    >
                      <DownloadCloud className="h-4 w-4" />
                      {importing ? 'Scraping Concurrently...' : '2. Scrape & Import Now'}
                    </button>
                  </div>
                </form>

                {/* Preview Output */}
                <div className="rounded-md border border-slate-200 bg-white p-6 xl:col-span-6 dark:border-slate-800 dark:bg-slate-900">
                  <h2 className="mb-3 text-base font-bold text-slate-900 dark:text-white">
                    Extracted Target Metadata
                  </h2>

                  {!previewResult ? (
                    <div className="flex h-64 flex-col items-center justify-center rounded-md border border-dashed border-slate-300 p-6 text-center dark:border-slate-700">
                      <Globe className="h-8 w-8 text-slate-400" />
                      <p className="mt-3 text-xs font-medium text-slate-600 dark:text-slate-300">
                        Masukkan URL target dari ReadNovelFull, NovelPing, NovelRoll, atau NovelFull lalu klik
                        &ldquo;1. Scan &amp; Preview&rdquo;.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="flex gap-4">
                        <CoverArt
                          src={previewResult.coverUrl}
                          title={previewResult.title}
                          compact
                          className="h-28 w-20 shrink-0 rounded border border-slate-200 dark:border-slate-700"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between text-xs text-slate-500">
                            <span className="font-semibold text-[#3C50E0]">
                              {previewResult.siteName}
                            </span>
                            <span className="font-mono tabular-nums">
                              Parsed in {previewResult.durationMs}ms
                            </span>
                          </div>
                          <h3 className="mt-1 font-serif text-lg font-bold text-slate-900 dark:text-white">
                            {previewResult.title}
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            Author: {previewResult.authorName} · {previewResult.status} ·{' '}
                            {previewResult.genres.join(', ')}
                          </p>
                          <p className="mt-2 text-xs text-slate-600 line-clamp-2 dark:text-slate-300">
                            {previewResult.synopsis}
                          </p>
                        </div>
                      </div>

                      {previewResult.blockedByRemote && (
                        <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
                          {previewResult.diagnosticMessage}
                        </div>
                      )}

                      <div>
                        <p className="mb-2 text-xs font-semibold text-slate-700 tabular-nums dark:text-slate-300">
                          Detected Chapters ({previewResult.detectedChapters.length})
                        </p>
                        <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 rounded border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                          {previewResult.detectedChapters.slice(0, 60).map((ch) => (
                            <div
                              key={`${ch.number}-${ch.url}`}
                              className="flex items-center justify-between px-3 py-2 text-xs"
                            >
                              <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                                <span className="font-mono text-[#3C50E0] tabular-nums">
                                  Ch. {ch.number}
                                </span>{' '}
                                — {ch.title}
                              </span>
                            </div>
                          ))}
                          {previewResult.detectedChapters.length > 60 && (
                            <div className="bg-slate-50 px-3 py-2 text-center text-[11px] font-medium text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
                              + {previewResult.detectedChapters.length - 60} chapter lainnya siap diimpor sekaligus
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Watchlist & Penjadwalan Cron Otomatis (12 Jam Sekali) */}
              <div className="rounded-md border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Clock className="h-5 w-5 text-[#3C50E0]" />
                      <h2 className="text-base font-bold text-slate-900 dark:text-white">
                        Watchlist &amp; Penjadwalan Cron Otomatis ({cronStatus?.intervalHours ?? 12} Jam Sekali)
                      </h2>
                      <span
                        className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                          cronStatus?.enabled ?? true
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                        }`}
                      >
                        {cronStatus?.isRunning
                          ? 'Sedang Mengecek...'
                          : cronStatus?.enabled ?? true
                          ? 'Aktif (Tiap 12 Jam)'
                          : 'Dijeda'}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Cron otomatis memeriksa novel di Watchlist dengan metode hemat resource: <b>cek chapter yang sudah ada di DB terlebih dahulu</b>, cek apakah ada chapter terbaru di sumber, lalu <b>hanya menambahkan chapter terbarunya ke DB</b> tanpa menimpa chapter lama.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={togglingCron}
                      onClick={handleToggleCron}
                      className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      {cronStatus?.enabled ?? true ? 'Jeda Cron' : 'Aktifkan Cron'}
                    </button>
                    <button
                      type="button"
                      disabled={runningCron || cronStatus?.isRunning}
                      onClick={handleRunCronNow}
                      className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md bg-[#3C50E0] px-4 text-xs font-semibold text-white hover:bg-[#3244C8] disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${
                          runningCron || cronStatus?.isRunning ? 'animate-spin' : ''
                        }`}
                      />
                      {runningCron || cronStatus?.isRunning
                        ? 'Mengecek Chapter Baru...'
                        : 'Cek Update Watchlist Sekarang'}
                    </button>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                    <p className="text-[11px] font-medium text-slate-500">Novel di Watchlist</p>
                    <p className="mt-1 font-mono text-lg font-bold text-slate-900 tabular-nums dark:text-white">
                      {watchedNovels.length}
                    </p>
                  </div>
                  <div className="rounded border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                    <p className="text-[11px] font-medium text-slate-500">Jalankan Terakhir</p>
                    <p className="mt-1 text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {cronStatus?.lastRunAt
                        ? formatRelativeTime(cronStatus.lastRunAt)
                        : 'Belum berjalan'}
                    </p>
                  </div>
                  <div className="rounded border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                    <p className="text-[11px] font-medium text-slate-500">Jadwal Berikutnya</p>
                    <p className="mt-1 text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {cronStatus?.enabled && cronStatus?.nextRunAt
                        ? new Date(cronStatus.nextRunAt).toLocaleString('id-ID', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : 'Dijeda'}
                    </p>
                  </div>
                  <div className="rounded border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                    <p className="text-[11px] font-medium text-slate-500">Hasil Siklus Terakhir</p>
                    <p className="mt-1 font-mono text-xs font-semibold text-emerald-700 tabular-nums dark:text-emerald-300">
                      {cronStatus?.lastSummary
                        ? `${cronStatus.lastSummary.updatedNovels} update (+${cronStatus.lastSummary.newChaptersAdded} ch) / ${cronStatus.lastSummary.upToDateNovels} up-to-date`
                        : 'Menunggu jadwal'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Watched Auto-Sync Targets + Scraper Job Telemetry */}
              <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
                <div className="rounded-md border border-slate-200 bg-white p-6 xl:col-span-5 dark:border-slate-800 dark:bg-slate-900">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">
                      Auto-Sync Watched Series ({watchedNovels.length})
                    </h2>
                    <span className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                      Ongoing Only
                    </span>
                  </div>
                  {watchedNovels.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Hanya novel hasil scrape berstatus Ongoing yang masuk ke Watchlist auto-sync. Novel berstatus Completed disimpan ke DB tanpa masuk Watchlist.
                    </p>
                  ) : (
                    <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                      {watchedNovels.map((n) => (
                        <div
                          key={n.id}
                          className="flex items-center justify-between gap-3 py-3"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                              {n.title}
                            </p>
                            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                              {n.sourceSite} · {n.status} · {n.chapterCount} ch.
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={syncingNovelId === n.id}
                            onClick={() => handleSyncWatchedNovel(n.id)}
                            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded border border-slate-200 px-3 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800"
                          >
                            <RefreshCw
                              className={`h-3.5 w-3.5 ${
                                syncingNovelId === n.id ? 'animate-spin' : ''
                              }`}
                            />
                            Sync
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-md border border-slate-200 bg-white p-6 xl:col-span-7 dark:border-slate-800 dark:bg-slate-900">
                  <h2 className="mb-3 text-base font-bold text-slate-900 dark:text-white">
                    Recent Scraper Runs &amp; Throughput
                  </h2>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                          <th className="px-3 py-2.5">Source / Novel</th>
                          <th className="px-3 py-2.5">Status</th>
                          <th className="px-3 py-2.5 text-right">Chapters</th>
                          <th className="px-3 py-2.5 text-right">Speed</th>
                          <th className="px-3 py-2.5 text-right">Duration</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {jobs.map((job) => (
                          <tr key={job.id}>
                            <td className="px-3 py-2.5">
                              <p className="font-semibold text-slate-900 dark:text-white">
                                {job.novelTitle}
                              </p>
                              <p className="text-[11px] text-slate-500">{job.siteName}</p>
                            </td>
                            <td className="px-3 py-2.5">
                              <span
                                className={`inline-flex items-center gap-1 font-medium capitalize ${
                                  job.status === 'completed'
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : job.status === 'partial'
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-rose-600 dark:text-rose-400'
                                }`}
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                {job.status}
                              </span>
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                              {job.chaptersScraped}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                              {job.chaptersPerSec} ch/s
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                              {job.durationMs} ms
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: AUTHOR PROFILE STUDIO */}
          {tab === 'profile' && (
            <form
              onSubmit={handleSaveAuthorProfile}
              className="mx-auto max-w-2xl space-y-4 rounded-md border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="border-b border-slate-200 pb-3 dark:border-slate-800">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Interactive Author Profile Settings
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Changes sync immediately to the public Author Profile page.
                </p>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Select Author Account
                </label>
                <select
                  value={editAuthorId}
                  onChange={(e) => setEditAuthorId(e.target.value)}
                  className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-800"
                >
                  {authors.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.handle})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Display Name
                  </label>
                  <input
                    type="text"
                    required
                    value={authorName}
                    onChange={(e) => setAuthorName(e.target.value)}
                    className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Location
                  </label>
                  <input
                    type="text"
                    value={authorLocation}
                    onChange={(e) => setAuthorLocation(e.target.value)}
                    className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Genre Specialty
                  </label>
                  <input
                    type="text"
                    value={authorSpecialty}
                    onChange={(e) => setAuthorSpecialty(e.target.value)}
                    className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Release Schedule
                  </label>
                  <input
                    type="text"
                    value={authorSchedule}
                    onChange={(e) => setAuthorSchedule(e.target.value)}
                    className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Author Biography
                </label>
                <textarea
                  rows={4}
                  value={authorBio}
                  onChange={(e) => setAuthorBio(e.target.value)}
                  className="w-full rounded-md border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() =>
                    onNavigate({ view: 'authors', selectedAuthorId: editAuthorId })
                  }
                  className="cursor-pointer text-xs font-semibold text-[#3C50E0] hover:underline dark:text-indigo-400"
                >
                  Preview Public Profile &rarr;
                </button>
                <button
                  type="submit"
                  disabled={savingAuthor}
                  className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-md bg-[#3C50E0] px-5 text-xs font-semibold text-white hover:bg-[#3244C8] disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  {savingAuthor ? 'Saving...' : 'Save Profile'}
                </button>
              </div>
            </form>
          )}

          {/* TAB 6: AUTHOR APPROVALS & USER MANAGEMENT */}
          {tab === 'approvals' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                    Persetujuan Penulis &amp; Manajemen Akun
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Akun pembaca langsung aktif; pengajuan akun penulis memerlukan persetujuan
                    administrator.
                  </p>
                </div>

                <div className="flex items-center gap-1 rounded-lg bg-white p-1 border border-slate-200 dark:border-slate-800 dark:bg-slate-900">
                  {(
                    [
                      { id: 'all', label: `Semua (${adminUsers.length})` },
                      { id: 'pending', label: `Menunggu (${pendingAuthorsCount})` },
                      { id: 'active', label: 'Aktif' },
                      { id: 'rejected', label: 'Ditolak' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setApprovalFilter(f.id)}
                      className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                        approvalFilter === f.id
                          ? 'bg-[#3C50E0] text-white'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="overflow-x-auto rounded-md border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                      <th className="px-4 py-3 font-semibold">Nama &amp; Email</th>
                      <th className="px-4 py-3 font-semibold">Peran</th>
                      <th className="px-4 py-3 font-semibold">Keterangan / Genre</th>
                      <th className="px-4 py-3 font-semibold">Status Akun</th>
                      <th className="px-4 py-3 font-semibold">Membership VIP</th>
                      <th className="px-4 py-3 text-right font-semibold">Aksi Admin</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredAdminUsers.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-4 py-10 text-center text-xs text-slate-500"
                        >
                          Tidak ada data akun pada filter ini.
                        </td>
                      </tr>
                    ) : (
                      filteredAdminUsers.map((u) => (
                        <tr key={u.id}>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2.5">
                              <AccountAvatar user={u} size="md" />
                              <div className="min-w-0">
                                <p className="truncate font-semibold text-slate-900 dark:text-white">
                                  {u.name}
                                </p>
                                <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                                  {u.email}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs font-medium capitalize text-slate-700 dark:text-slate-300">
                            {u.role === 'author' ? 'Penulis' : 'Pembaca'}
                          </td>
                          <td className="max-w-xs px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                            {u.specialty && (
                              <div className="font-semibold text-slate-800 dark:text-slate-200">
                                {u.specialty}
                              </div>
                            )}
                            <p className="line-clamp-2 text-slate-500 dark:text-slate-400">
                              {u.bio || 'Pembaca terdaftar (otomatis aktif).'}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-xs font-semibold">
                            {u.status === 'active' ? (
                              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                                <ShieldCheck className="h-3.5 w-3.5" />
                                Aktif
                              </span>
                            ) : u.status === 'pending' ? (
                              <span className="text-amber-600 dark:text-amber-400">
                                Menunggu Persetujuan
                              </span>
                            ) : (
                              <span className="text-rose-600 dark:text-rose-400">Ditolak</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs">
                            <div className="flex flex-col items-start gap-1">
                              {u.isPaidMember ? (
                                <span className="inline-flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-400">
                                  <Crown className="h-3.5 w-3.5" />
                                  VIP Bebas Iklan
                                </span>
                              ) : (
                                <span className="text-slate-500 dark:text-slate-400">Gratis</span>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  handleToggleUserMembership(u.id, !Boolean(u.isPaidMember))
                                }
                                className="cursor-pointer text-[11px] font-semibold text-[#3C50E0] hover:underline dark:text-indigo-400"
                              >
                                {u.isPaidMember ? 'Cabut VIP' : 'Aktifkan VIP'}
                              </button>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right">
                            {u.role === 'author' ? (
                              <div className="inline-flex items-center gap-2">
                                {u.status !== 'active' && (
                                  <button
                                    type="button"
                                    onClick={() => handleApprovalAction(u.id, 'active')}
                                    className="cursor-pointer rounded bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                                  >
                                    Setujui Penulis
                                  </button>
                                )}
                                {u.status !== 'rejected' && (
                                  <button
                                    type="button"
                                    onClick={() => handleApprovalAction(u.id, 'rejected')}
                                    className="cursor-pointer rounded border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-400 dark:hover:bg-rose-950/40"
                                  >
                                    Tolak
                                  </button>
                                )}
                              </div>
                            ) : (
                              <span className="text-xs text-slate-400">Auto-aktif</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB: USER MANAGER */}
          {tab === 'users' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                    User Manager
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Kelola seluruh akun pembaca dan penulis: tambah akun, ubah peran, atur status,
                    atau hapus akun.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => (showUserForm ? setShowUserForm(false) : openCreateUserForm())}
                  className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-md bg-[#3C50E0] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#3142C6]"
                >
                  {showUserForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                  {showUserForm ? 'Tutup Form' : 'Tambah User Baru'}
                </button>
              </div>

              {/* User Manager KPI Cards */}
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <div className="rounded-md border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Total Akun
                  </p>
                  <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-white">
                    {adminUsers.length}
                  </p>
                </div>
                <div className="rounded-md border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Pembaca (Reader)
                  </p>
                  <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-white">
                    {adminUsers.filter((u) => u.role === 'reader').length}
                  </p>
                </div>
                <div className="rounded-md border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Penulis (Author)
                  </p>
                  <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-white">
                    {adminUsers.filter((u) => u.role === 'author').length}
                  </p>
                </div>
                <div className="rounded-md border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Akun Aktif
                  </p>
                  <p className="mt-1 font-mono text-2xl font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
                    {adminUsers.filter((u) => u.status === 'active').length}
                  </p>
                </div>
              </div>

              {/* Create / Edit User Form */}
              {showUserForm && (
                <form
                  onSubmit={handleSaveUserForm}
                  className="space-y-4 rounded-md border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
                >
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {editingUserId ? 'Edit Akun User' : 'Tambah Akun User Baru'}
                  </h3>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Nama Lengkap *
                      </label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        value={formUserName}
                        onChange={(e) => setFormUserName(e.target.value)}
                        placeholder="Nama user"
                        className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-800"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Email *
                      </label>
                      <input
                        type="email"
                        required
                        disabled={Boolean(editingUserId)}
                        value={formUserEmail}
                        onChange={(e) => setFormUserEmail(e.target.value)}
                        placeholder="user@email.com"
                        className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 text-sm disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Peran (Role)
                      </label>
                      <select
                        value={formUserRole}
                        onChange={(e) =>
                          setFormUserRole(e.target.value as 'reader' | 'author')
                        }
                        className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-800"
                      >
                        <option value="reader">Pembaca (Reader)</option>
                        <option value="author">Penulis (Author)</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Status Akun
                      </label>
                      <select
                        value={formUserStatus}
                        onChange={(e) =>
                          setFormUserStatus(
                            e.target.value as 'active' | 'pending' | 'rejected'
                          )
                        }
                        className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-800"
                      >
                        <option value="active">Aktif</option>
                        <option value="pending">Menunggu Persetujuan</option>
                        <option value="rejected">Ditolak / Nonaktif</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        {editingUserId
                          ? 'Reset Password (Opsional)'
                          : 'Password * (Min. 6 karakter)'}
                      </label>
                      <input
                        type="password"
                        required={!editingUserId}
                        minLength={editingUserId ? undefined : 6}
                        value={formUserPassword}
                        onChange={(e) => setFormUserPassword(e.target.value)}
                        placeholder={editingUserId ? 'Kosongkan jika tetap' : 'Minimal 6 karakter'}
                        className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-800"
                      />
                    </div>
                  </div>

                  {formUserRole === 'author' && (
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Genre / Spesialisasi Penulis
                      </label>
                      <input
                        type="text"
                        value={formUserSpecialty}
                        onChange={(e) => setFormUserSpecialty(e.target.value)}
                        placeholder="Fantasy, Xianxia, Romance..."
                        className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-800"
                      />
                    </div>
                  )}

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Bio / Catatan Akun
                    </label>
                    <textarea
                      rows={2}
                      value={formUserBio}
                      onChange={(e) => setFormUserBio(e.target.value)}
                      placeholder="Deskripsi singkat profil user..."
                      className="w-full rounded-md border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowUserForm(false)}
                      className="h-9 cursor-pointer rounded-md border border-slate-200 px-4 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={savingUser}
                      className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md bg-[#3C50E0] px-4 text-xs font-semibold text-white hover:bg-[#3142C6] disabled:opacity-50"
                    >
                      <Save className="h-3.5 w-3.5" />
                      {savingUser ? 'Menyimpan...' : editingUserId ? 'Simpan Perubahan' : 'Buat Akun'}
                    </button>
                  </div>
                </form>
              )}

              {/* Search & Filters */}
              <div className="flex flex-col gap-3 rounded-md border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900">
                <div className="relative flex-1 max-w-md">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Cari nama, email, atau spesialisasi..."
                    className="h-9 w-full rounded-md border border-slate-200 bg-slate-50 pr-3 pl-9 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={userRoleFilter}
                    onChange={(e) =>
                      setUserRoleFilter(e.target.value as 'all' | 'reader' | 'author')
                    }
                    className="h-9 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="all">Semua Peran</option>
                    <option value="reader">Pembaca</option>
                    <option value="author">Penulis</option>
                  </select>

                  <select
                    value={userStatusFilter}
                    onChange={(e) =>
                      setUserStatusFilter(
                        e.target.value as 'all' | 'active' | 'pending' | 'rejected'
                      )
                    }
                    className="h-9 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="all">Semua Status</option>
                    <option value="active">Aktif</option>
                    <option value="pending">Menunggu</option>
                    <option value="rejected">Ditolak</option>
                  </select>
                </div>
              </div>

              {/* User Manager Table */}
              <div className="overflow-x-auto rounded-md border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                      <th className="px-4 py-3 font-semibold">User</th>
                      <th className="px-4 py-3 font-semibold">Peran</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 font-semibold">Status VIP</th>
                      <th className="px-4 py-3 font-semibold">Terdaftar</th>
                      <th className="px-4 py-3 text-right font-semibold">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {userManagerRows.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-10 text-center text-xs text-slate-500">
                          Tidak ada user yang sesuai dengan pencarian/filter.
                        </td>
                      </tr>
                    ) : (
                      userManagerRows.map((u) => (
                        <tr key={u.id}>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2.5">
                              <AccountAvatar user={u} size="md" />
                              <div className="min-w-0">
                                <p className="truncate font-semibold text-slate-900 dark:text-white">{u.name}</p>
                                <p className="truncate text-xs text-slate-500 dark:text-slate-400">{u.email}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs font-medium text-slate-700 dark:text-slate-300">
                            {u.role === 'author' ? 'Penulis' : 'Pembaca'}
                          </td>
                          <td className="px-4 py-3 text-xs font-semibold">
                            {u.status === 'active' ? (
                              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                                <ShieldCheck className="h-3.5 w-3.5" />
                                Aktif
                              </span>
                            ) : u.status === 'pending' ? (
                              <span className="text-amber-600 dark:text-amber-400">Menunggu</span>
                            ) : (
                              <span className="text-rose-600 dark:text-rose-400">Ditolak</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs">
                            {u.isPaidMember ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-400">
                                <Crown className="h-3.5 w-3.5" />
                                VIP Aktif
                              </span>
                            ) : u.vipExpired ? (
                              <span className="text-rose-600 dark:text-rose-400">
                                VIP Kedaluwarsa
                              </span>
                            ) : (
                              <span className="text-slate-500 dark:text-slate-400">Gratis</span>
                            )}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                            {new Date(u.createdAt).toLocaleDateString('id-ID', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditUserForm(u)}
                                className="inline-flex h-8 cursor-pointer items-center gap-1 rounded border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                              >
                                <Edit3 className="h-3 w-3" />
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setVipAssignUserId(u.id);
                                  setTab('vip');
                                }}
                                className="inline-flex h-8 cursor-pointer items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2.5 text-xs font-semibold text-amber-700 hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300"
                              >
                                <Crown className="h-3 w-3" />
                                VIP
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteUser(u)}
                                title="Hapus akun"
                                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded border border-rose-200 text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-400 dark:hover:bg-rose-950/40"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB: VIP MANAGER */}
          {tab === 'vip' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                    VIP Manager &amp; Durasi Akun VIP
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Pantau daftar akun VIP bebas iklan, sisa masa aktif, perpanjang durasi, atau
                    cabut status VIP.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setTab('settings')}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Settings className="h-3.5 w-3.5" />
                  Harga VIP ({settings.vipMonthlyPrice || 'Rp 29.000'})
                </button>
              </div>

              {/* VIP KPI Cards */}
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <div className="rounded-md border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    VIP Aktif
                  </p>
                  <p className="mt-1 font-mono text-2xl font-bold text-amber-600 tabular-nums dark:text-amber-400">
                    {activeVipCount}
                  </p>
                </div>
                <div className="rounded-md border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Segera Habis (≤ 7 Hari)
                  </p>
                  <p className="mt-1 font-mono text-2xl font-bold text-indigo-600 tabular-nums dark:text-indigo-400">
                    {expiringSoonVipCount}
                  </p>
                </div>
                <div className="rounded-md border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    VIP Kedaluwarsa
                  </p>
                  <p className="mt-1 font-mono text-2xl font-bold text-rose-600 tabular-nums dark:text-rose-400">
                    {expiredVipCount}
                  </p>
                </div>
                <div className="rounded-md border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Akun Gratis
                  </p>
                  <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-white">
                    {Math.max(0, adminUsers.length - activeVipCount)}
                  </p>
                </div>
              </div>

              {/* Activate / Set VIP Duration Form */}
              <form
                onSubmit={handleAssignVipFromForm}
                className="rounded-md border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="mb-3 flex items-center gap-2">
                  <Crown className="h-4 w-4 text-amber-500" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Aktifkan / Atur Durasi VIP Akun
                  </h3>
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-12 md:items-end">
                  <div className="md:col-span-5">
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Pilih Akun User
                    </label>
                    <select
                      value={vipAssignUserId}
                      onChange={(e) => setVipAssignUserId(e.target.value)}
                      className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-800"
                    >
                      {adminUsers.length === 0 ? (
                        <option value="">Belum ada akun user</option>
                      ) : (
                        adminUsers.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name} ({u.email}) — {u.isPaidMember ? 'VIP Aktif' : 'Gratis'}
                          </option>
                        ))
                      )}
                    </select>
                  </div>

                  <div className={vipAssignMode === 'custom' ? 'md:col-span-3' : 'md:col-span-4'}>
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Durasi VIP
                    </label>
                    <select
                      value={vipAssignMode}
                      onChange={(e) =>
                        setVipAssignMode(
                          e.target.value as '7' | '30' | '90' | '365' | 'custom' | 'lifetime'
                        )
                      }
                      className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-800"
                    >
                      <option value="7">7 Hari (Mingguan)</option>
                      <option value="30">30 Hari (1 Bulan)</option>
                      <option value="90">90 Hari (3 Bulan)</option>
                      <option value="365">365 Hari (1 Tahun)</option>
                      <option value="custom">Custom Jumlah Hari</option>
                      <option value="lifetime">Selamanya (Tanpa Batas)</option>
                    </select>
                  </div>

                  {vipAssignMode === 'custom' && (
                    <div className="md:col-span-2">
                      <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Hari
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={3650}
                        required
                        value={vipAssignCustomDays}
                        onChange={(e) =>
                          setVipAssignCustomDays(Math.max(1, Number(e.target.value) || 1))
                        }
                        className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 font-mono text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800"
                      />
                    </div>
                  )}

                  <div className={vipAssignMode === 'custom' ? 'md:col-span-2' : 'md:col-span-3'}>
                    <button
                      type="submit"
                      disabled={savingVip || adminUsers.length === 0}
                      className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-md bg-[#3C50E0] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#3142C6] disabled:opacity-50"
                    >
                      <Crown className="h-3.5 w-3.5" />
                      {savingVip ? 'Menyimpan...' : 'Aktifkan VIP'}
                    </button>
                  </div>
                </div>
              </form>

              {/* VIP Accounts List & Duration Filter */}
              <div className="flex flex-col gap-3 rounded-md border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900">
                <div className="relative flex-1 max-w-sm">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={vipSearch}
                    onChange={(e) => setVipSearch(e.target.value)}
                    placeholder="Cari akun VIP (nama/email)..."
                    className="h-9 w-full rounded-md border border-slate-200 bg-slate-50 pr-3 pl-9 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>

                <div className="flex items-center gap-1 rounded-md bg-slate-100 p-1 dark:bg-slate-800">
                  {(
                    [
                      { id: 'all', label: `Semua (${vipAccounts.length})` },
                      { id: 'active', label: `Aktif (${activeVipCount})` },
                      { id: 'expired', label: `Kedaluwarsa (${expiredVipCount})` },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setVipFilter(f.id)}
                      className={`cursor-pointer rounded px-3 py-1 text-xs font-semibold transition-colors ${
                        vipFilter === f.id
                          ? 'bg-white text-[#3C50E0] shadow-xs dark:bg-slate-900 dark:text-indigo-400'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="overflow-x-auto rounded-md border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                      <th className="px-4 py-3 font-semibold">Akun VIP</th>
                      <th className="px-4 py-3 font-semibold">Paket</th>
                      <th className="px-4 py-3 font-semibold">Mulai Aktif</th>
                      <th className="px-4 py-3 font-semibold">Berakhir &amp; Sisa Durasi</th>
                      <th className="px-4 py-3 text-right font-semibold">Kelola Durasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredVipAccounts.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-10 text-center text-xs text-slate-500">
                          Belum ada akun VIP pada kategori ini. Gunakan form di atas untuk
                          mengaktifkan VIP.
                        </td>
                      </tr>
                    ) : (
                      filteredVipAccounts.map((u) => {
                        const isLifetime = Boolean(u.isPaidMember && !u.vipExpiresAt);
                        const expMs = u.vipExpiresAt ? new Date(u.vipExpiresAt).getTime() : 0;
                        const diffMs = u.vipExpiresAt ? expMs - Date.now() : 0;
                        const remainingDays = Math.ceil(diffMs / 86_400_000);
                        const isExpired = !u.isPaidMember && Boolean(u.vipExpired);
                        const isExpiringSoon =
                          u.isPaidMember && Boolean(u.vipExpiresAt) && diffMs > 0 && diffMs <= 7 * 86_400_000;

                        const planLabel =
                          u.vipPlan === 'lifetime' || isLifetime
                            ? 'Selamanya'
                            : u.vipPlan === 'annual'
                            ? 'Tahunan'
                            : u.vipPlan === 'monthly'
                            ? 'Bulanan'
                            : 'Custom';

                        const isEditingRow = editingVipUserId === u.id;

                        return (
                          <tr key={u.id}>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2">
                                <Crown
                                  className={`h-4 w-4 shrink-0 ${
                                    isExpired ? 'text-rose-400' : 'text-amber-500'
                                  }`}
                                />
                                <div>
                                  <p className="font-semibold text-slate-900 dark:text-white">
                                    {u.name}
                                  </p>
                                  <p className="text-xs text-slate-500 dark:text-slate-400">
                                    {u.email} · {u.role === 'author' ? 'Penulis' : 'Pembaca'}
                                  </p>
                                </div>
                              </div>
                            </td>

                            <td className="px-4 py-3 text-xs font-semibold text-slate-700 dark:text-slate-300">
                              {planLabel}
                            </td>

                            <td className="px-4 py-3 font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                              {u.paidSince
                                ? new Date(u.paidSince).toLocaleDateString('id-ID', {
                                    day: '2-digit',
                                    month: 'short',
                                    year: 'numeric',
                                  })
                                : '-'}
                            </td>

                            <td className="px-4 py-3 text-xs">
                              {isLifetime ? (
                                <span className="inline-flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-400">
                                  <Clock className="h-3.5 w-3.5" />
                                  Selamanya (Tanpa Batas)
                                </span>
                              ) : (
                                <div className="space-y-0.5">
                                  <div className="flex items-center gap-1.5 font-mono text-slate-700 tabular-nums dark:text-slate-200">
                                    <Calendar className="h-3 w-3 text-slate-400" />
                                    {u.vipExpiresAt
                                      ? new Date(u.vipExpiresAt).toLocaleDateString('id-ID', {
                                          day: '2-digit',
                                          month: 'short',
                                          year: 'numeric',
                                        })
                                      : '-'}
                                  </div>
                                  {isExpired ? (
                                    <span className="inline-block font-semibold text-rose-600 dark:text-rose-400">
                                      Kedaluwarsa ({Math.abs(remainingDays)} hari lalu)
                                    </span>
                                  ) : (
                                    <span
                                      className={`inline-block font-semibold tabular-nums ${
                                        isExpiringSoon
                                          ? 'text-amber-600 dark:text-amber-400'
                                          : 'text-emerald-600 dark:text-emerald-400'
                                      }`}
                                    >
                                      Sisa {remainingDays} hari
                                    </span>
                                  )}
                                </div>
                              )}
                            </td>

                            <td className="px-4 py-3 text-right">
                              {isEditingRow ? (
                                <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                  <label className="inline-flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300">
                                    <input
                                      type="checkbox"
                                      checked={editVipLifetime}
                                      onChange={(e) => setEditVipLifetime(e.target.checked)}
                                    />
                                    Selamanya
                                  </label>
                                  {!editVipLifetime && (
                                    <input
                                      type="number"
                                      min={1}
                                      max={3650}
                                      value={editVipDays}
                                      onChange={(e) =>
                                        setEditVipDays(Math.max(1, Number(e.target.value) || 1))
                                      }
                                      className="h-8 w-20 rounded border border-slate-200 bg-slate-50 px-2 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800"
                                    />
                                  )}
                                  <button
                                    type="button"
                                    disabled={savingVip}
                                    onClick={() => handleSaveInlineVipDuration(u.id)}
                                    className="h-8 cursor-pointer rounded bg-[#3C50E0] px-2.5 text-xs font-semibold text-white hover:bg-[#3142C6]"
                                  >
                                    Simpan
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingVipUserId(null)}
                                    className="h-8 cursor-pointer rounded border border-slate-200 px-2 text-xs text-slate-600 dark:border-slate-700 dark:text-slate-300"
                                  >
                                    Batal
                                  </button>
                                </div>
                              ) : (
                                <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                  {!isLifetime && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleToggleUserMembership(u.id, true, {
                                          durationDays: 30,
                                          extend: true,
                                        })
                                      }
                                      className="h-8 cursor-pointer rounded border border-emerald-200 bg-emerald-50 px-2.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300"
                                    >
                                      +30 Hari
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingVipUserId(u.id);
                                      setEditVipLifetime(isLifetime);
                                      setEditVipDays(remainingDays > 0 ? remainingDays : 30);
                                    }}
                                    className="h-8 cursor-pointer rounded border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                                  >
                                    Ubah Durasi
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleUserMembership(u.id, false)}
                                    className="h-8 cursor-pointer rounded border border-rose-200 px-2.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-400 dark:hover:bg-rose-950/40"
                                  >
                                    Cabut VIP
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 7: ADS MANAGER */}
          {tab === 'ads' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                    Ads Manager &amp; Website Ad Slots
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Manage sponsored banners across Header Leaderboard, In-Feed Native, Sidebar
                    Rectangle, and Chapter Bottom slots.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleToggleGlobalAds}
                  className={`inline-flex h-10 cursor-pointer items-center gap-2 rounded-md px-4 text-xs font-semibold transition-colors ${
                    wpAdsEnabled
                      ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                      : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  <Megaphone className="h-4 w-4" />
                  {wpAdsEnabled ? 'Ads Globally Enabled' : 'Ads Globally Paused'}
                </button>
              </div>

              {/* Ads KPI Summary */}
              {(() => {
                const totalImpressions = adminAds.reduce((s, a) => s + a.impressions, 0);
                const totalClicks = adminAds.reduce((s, a) => s + a.clicks, 0);
                const ctr =
                  totalImpressions > 0
                    ? ((totalClicks / totalImpressions) * 100).toFixed(2)
                    : '0.00';
                const activeAdsCount = adminAds.filter((a) => a.active).length;

                return (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    {[
                      {
                        label: 'Active Campaigns',
                        value: `${activeAdsCount} / ${adminAds.length}`,
                      },
                      { label: 'Total Impressions', value: formatNumber(totalImpressions) },
                      { label: 'Total Clicks', value: formatNumber(totalClicks) },
                      { label: 'Average CTR', value: `${ctr}%` },
                    ].map((stat) => (
                      <div
                        key={stat.label}
                        className="rounded-md border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                      >
                        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                          {stat.label}
                        </p>
                        <p className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums dark:text-white">
                          {stat.value}
                        </p>
                      </div>
                    ))}
                  </div>
                );
              })()}

              <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
                {/* Create / Edit Ad Form */}
                <form
                  onSubmit={handleSaveAd}
                  className="space-y-4 rounded-md border border-slate-200 bg-white p-6 xl:col-span-5 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      {editingAdId ? 'Edit Ad Campaign' : 'Create Ad Campaign'}
                    </h3>
                    {editingAdId && (
                      <button
                        type="button"
                        onClick={resetAdForm}
                        className="cursor-pointer text-xs font-medium text-slate-500 hover:text-slate-800"
                      >
                        Cancel Edit
                      </button>
                    )}
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Campaign Name
                    </label>
                    <input
                      type="text"
                      required
                      value={adName}
                      onChange={(e) => setAdName(e.target.value)}
                      placeholder="e.g. Autumn Audiobook Promo"
                      className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Website Ad Slot
                    </label>
                    <select
                      value={adSlot}
                      onChange={(e) => setAdSlot(e.target.value as AdSlotType)}
                      className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-800"
                    >
                      <option value="header_leaderboard">Header Leaderboard (Top Leaderboard)</option>
                      <option value="home_section_top">Above Filter Section (Di Atas Section Filter)</option>
                      <option value="home_section_bottom">Below Filter Section (Di Bawah Section Filter)</option>
                      <option value="in_feed_native">In-Feed Native (After 2nd Novel)</option>
                      <option value="sidebar_rectangle">Sidebar Rectangle (Right Column)</option>
                      <option value="novel_info_top">Novel Info Top (Di Atas Novel Info)</option>
                      <option value="novel_info_bottom">Novel Info Bottom (Di Bawah Novel Info)</option>
                      <option value="directory_below_filter">Directory Below Filter (Di Bawah Filter Direktori)</option>
                      <option value="directory_above_pagination">Directory Above Navigation (Di Atas Navigasi Direktori)</option>
                      <option value="chapter_top">Chapter Top (Sebelum Isi Chapter)</option>
                      <option value="chapter_bottom">Chapter Bottom (Below Chapter Prose)</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Ad Format
                    </label>
                    <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                      <button
                        type="button"
                        onClick={() => setAdFormat('banner')}
                        className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                          adFormat === 'banner'
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                        }`}
                      >
                        Banner / Native
                      </button>
                      <button
                        type="button"
                        onClick={() => setAdFormat('script')}
                        className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                          adFormat === 'script'
                            ? 'bg-white text-[#3C50E0] shadow-xs dark:bg-slate-900 dark:text-indigo-400'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                        }`}
                      >
                        Third-Party Script
                      </button>
                    </div>
                  </div>

                  {adFormat === 'script' ? (
                    <div>
                      <div className="mb-1 flex items-center justify-between">
                        <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Ad Network Script Code (JuicyAds, PropellerAds, Galaksion, etc.)
                        </label>
                      </div>
                      <textarea
                        rows={7}
                        required
                        value={adScriptCode}
                        onChange={(e) => setAdScriptCode(e.target.value)}
                        placeholder={`<ins id="12345" data-width="728" data-height="90"></ins>\n<script type="text/javascript" async src="https://poweredby.jads.co/js/jads.js"></script>`}
                        className="w-full rounded-md border border-slate-200 bg-slate-50 p-3 font-mono text-xs leading-relaxed text-slate-800 focus:border-[#3C50E0] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                      <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                        Paste the HTML/JS snippet provided by your ad network. Supports{' '}
                        <code className="font-mono">&lt;script&gt;</code>,{' '}
                        <code className="font-mono">&lt;ins&gt;</code>, and{' '}
                        <code className="font-mono">&lt;iframe&gt;</code> tags mounted directly in the
                        selected slot.
                      </p>
                    </div>
                  ) : (
                    <>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Ad Headline Title
                        </label>
                        <input
                          type="text"
                          required
                          value={adTitle}
                          onChange={(e) => setAdTitle(e.target.value)}
                          placeholder="Headline shown to readers"
                          className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-800"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Short Description
                        </label>
                        <textarea
                          rows={2}
                          value={adDescription}
                          onChange={(e) => setAdDescription(e.target.value)}
                          placeholder="Concise promotional copy..."
                          className="w-full rounded-md border border-slate-200 bg-slate-50 p-2.5 text-sm dark:border-slate-700 dark:bg-slate-800"
                        />
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                            CTA Button Label
                          </label>
                          <input
                            type="text"
                            value={adCtaLabel}
                            onChange={(e) => setAdCtaLabel(e.target.value)}
                            placeholder="Learn More"
                            className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-800"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                            Target URL (https://)
                          </label>
                          <input
                            type="url"
                            required
                            value={adTargetUrl}
                            onChange={(e) => setAdTargetUrl(e.target.value)}
                            placeholder="https://example.com"
                            className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-800"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Banner Image URL (optional)
                        </label>
                        <input
                          type="text"
                          value={adImageUrl}
                          onChange={(e) => setAdImageUrl(e.target.value)}
                          placeholder="https://... or /src/assets/images/..."
                          className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-800"
                        />
                      </div>
                    </>
                  )}

                  <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={adActive}
                      onChange={(e) => setAdActive(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-[#3C50E0]"
                    />
                    Campaign Active (visible in selected slot)
                  </label>

                  <button
                    type="submit"
                    disabled={savingAd}
                    className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-md bg-[#3C50E0] px-4 text-xs font-semibold text-white hover:bg-[#3244C8] disabled:opacity-50"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {savingAd
                      ? 'Saving...'
                      : editingAdId
                      ? 'Update Ad Campaign'
                      : 'Publish Ad Campaign'}
                  </button>
                </form>

                {/* Ad Campaigns Table */}
                <div className="rounded-md border border-slate-200 bg-white p-6 xl:col-span-7 dark:border-slate-800 dark:bg-slate-900">
                  <h3 className="mb-4 text-sm font-bold text-slate-900 dark:text-white">
                    Configured Ad Slots ({adminAds.length})
                  </h3>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                          <th className="px-3 py-2.5">Campaign &amp; Slot</th>
                          <th className="px-3 py-2.5 text-right">Impressions</th>
                          <th className="px-3 py-2.5 text-right">Clicks</th>
                          <th className="px-3 py-2.5 text-right">CTR</th>
                          <th className="px-3 py-2.5 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {adminAds.map((ad) => {
                          const adCtr =
                            ad.impressions > 0
                              ? ((ad.clicks / ad.impressions) * 100).toFixed(1)
                              : '0.0';
                          return (
                            <tr key={ad.id}>
                              <td className="px-3 py-3">
                                <p className="font-semibold text-slate-900 dark:text-white">
                                  {ad.name}
                                </p>
                                <p className="text-[11px] text-slate-500 line-clamp-1">
                                  {ad.adFormat === 'script'
                                    ? 'Third-party JS / HTML script tag'
                                    : ad.title}
                                </p>
                                <div className="mt-1 flex items-center gap-2 font-mono text-[10px]">
                                  <span className="text-[#3C50E0] dark:text-indigo-400">
                                    {ad.slot}
                                  </span>
                                  <span className="text-slate-400">·</span>
                                  <span className="uppercase text-slate-500 dark:text-slate-400">
                                    {ad.adFormat === 'script' ? 'Script' : 'Banner'}
                                  </span>
                                </div>
                              </td>
                              <td className="px-3 py-3 text-right font-mono tabular-nums">
                                {ad.impressions.toLocaleString('en-US')}
                              </td>
                              <td className="px-3 py-3 text-right font-mono tabular-nums">
                                {ad.clicks.toLocaleString('en-US')}
                              </td>
                              <td className="px-3 py-3 text-right font-mono tabular-nums">
                                {adCtr}%
                              </td>
                              <td className="px-3 py-3 text-right">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleToggleAdActive(ad)}
                                    className={`cursor-pointer rounded px-2 py-1 text-[11px] font-semibold ${
                                      ad.active
                                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                                    }`}
                                  >
                                    {ad.active ? 'Active' : 'Paused'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleStartEditAd(ad)}
                                    aria-label={`Edit ${ad.name}`}
                                    className="cursor-pointer rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                                  >
                                    <Edit3 className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteAd(ad)}
                                    aria-label={`Delete ${ad.name}`}
                                    className="cursor-pointer rounded border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-400"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 8: WORDPRESS-STYLE SITE SETTINGS */}
          {tab === 'settings' && (
            <form
              onSubmit={handleSaveSettings}
              className="mx-auto max-w-4xl space-y-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                    General, SEO &amp; Language Settings
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    WordPress-style site identity, search engine verification tags, sitemap/robots
                    status, and bilingual defaults.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <a
                    href="/sitemap.xml"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-9 items-center rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    sitemap.xml
                  </a>
                  <a
                    href="/robots.txt"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-9 items-center rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    robots.txt
                  </a>
                </div>
              </div>

              {/* Section 1: Site Identity (WordPress General Settings) */}
              <div className="space-y-4 rounded-md border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                <h3 className="border-b border-slate-200 pb-2.5 text-sm font-bold text-slate-900 dark:border-slate-800 dark:text-white">
                  Site Identity &amp; Localization
                </h3>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Site Title (Judul Situs)
                    </label>
                    <input
                      type="text"
                      required
                      value={wpSiteTitle}
                      onChange={(e) => setWpSiteTitle(e.target.value)}
                      className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Tagline / Slogan
                    </label>
                    <input
                      type="text"
                      value={wpTagline}
                      onChange={(e) => setWpTagline(e.target.value)}
                      className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {/* Site Logo Upload (no URL input) */}
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Upload Logo Website
                    </label>
                    <div className="flex items-center gap-3 rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800">
                      {wpLogoUrl ? (
                        <img
                          src={wpLogoUrl}
                          alt="Logo preview"
                          referrerPolicy="no-referrer"
                          className="h-12 w-12 shrink-0 rounded border border-slate-200 bg-white object-cover dark:border-slate-600"
                        />
                      ) : (
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded border border-dashed border-slate-300 text-slate-400 dark:border-slate-600">
                          <Image className="h-5 w-5" />
                        </div>
                      )}
                      <div className="flex flex-1 flex-wrap items-center gap-2">
                        <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md bg-[#3C50E0] px-3 text-xs font-semibold text-white hover:bg-[#3244C8]">
                          <Upload className="h-3.5 w-3.5" />
                          <span>{uploadingLogo ? 'Uploading...' : 'Upload Logo'}</span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/gif"
                            disabled={uploadingLogo}
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              void handleAssetFileChange('logo', f);
                              e.target.value = '';
                            }}
                            className="sr-only"
                          />
                        </label>
                        {wpLogoUrl && (
                          <button
                            type="button"
                            onClick={() => setWpLogoUrl('')}
                            className="inline-flex h-9 cursor-pointer items-center rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:border-slate-600 dark:bg-slate-900 dark:text-rose-400"
                          >
                            Hapus
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Website Favicon Upload */}
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Upload Favicon Website
                    </label>
                    <div className="flex items-center gap-3 rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800">
                      {wpFaviconUrl ? (
                        <img
                          src={wpFaviconUrl}
                          alt="Favicon preview"
                          referrerPolicy="no-referrer"
                          className="h-12 w-12 shrink-0 rounded border border-slate-200 bg-white object-contain p-1.5 dark:border-slate-600"
                        />
                      ) : (
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded border border-dashed border-slate-300 text-slate-400 dark:border-slate-600">
                          <Globe className="h-5 w-5" />
                        </div>
                      )}
                      <div className="flex flex-1 flex-wrap items-center gap-2">
                        <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100">
                          <Upload className="h-3.5 w-3.5" />
                          <span>{uploadingFavicon ? 'Uploading...' : 'Upload Favicon'}</span>
                          <input
                            type="file"
                            accept="image/png,image/x-icon,image/vnd.microsoft.icon,image/webp"
                            disabled={uploadingFavicon}
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              void handleAssetFileChange('favicon', f);
                              e.target.value = '';
                            }}
                            className="sr-only"
                          />
                        </label>
                        {wpFaviconUrl && (
                          <button
                            type="button"
                            onClick={() => setWpFaviconUrl('')}
                            className="inline-flex h-9 cursor-pointer items-center rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:border-slate-600 dark:bg-slate-900 dark:text-rose-400"
                          >
                            Hapus
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Default Site Language (Bahasa Situs)
                    </label>
                    <select
                      value={wpDefaultLanguage}
                      onChange={(e) => setWpDefaultLanguage(e.target.value as SiteLanguage)}
                      className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-800"
                    >
                      <option value="en">English (EN)</option>
                      <option value="id">Bahasa Indonesia (ID)</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Novel di Latest Releases (per Halaman)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      required
                      value={wpLatestReleasesPerPage}
                      onChange={(e) =>
                        setWpLatestReleasesPerPage(Math.max(1, Number(e.target.value) || 1))
                      }
                      className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 font-mono text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Jumlah Slider yang Tampil (Beranda)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      required
                      value={wpSliderLimit}
                      onChange={(e) =>
                        setWpSliderLimit(Math.min(20, Math.max(1, Number(e.target.value) || 1)))
                      }
                      className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 font-mono text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Footer Attribution Text
                  </label>
                  <input
                    type="text"
                    value={wpFooterText}
                    onChange={(e) => setWpFooterText(e.target.value)}
                    className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>

                <div className="flex flex-col gap-3 rounded-md border border-slate-200 bg-slate-50/70 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-700 dark:bg-slate-800/40">
                  <div>
                    <label
                      htmlFor="admin-translate-lang"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200"
                    >
                      <Languages className="h-4 w-4 text-[#3C50E0] dark:text-indigo-400" />
                      Bahasa Hasil Translate Chapter (Akun Administrator)
                    </label>
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      Secara default mengikuti bahasa website yang aktif. Pilih bahasa tertentu jika
                      Anda ingin hasil translate chapter akun Admin selalu menggunakan bahasa tersebut.
                    </p>
                  </div>
                  <select
                    id="admin-translate-lang"
                    value={adminTranslateLang}
                    onChange={(e) => setAdminTranslateLang(e.target.value)}
                    className="h-10 min-w-[230px] rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    <option value="site">Ikuti Bahasa Website (Default)</option>
                    {TRANSLATE_LANGUAGES.map((opt) => (
                      <option key={opt.code} value={opt.code}>
                        {opt.labelId}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Section 2: SEO & Search Engine Verification Tags */}
              <div className="space-y-4 rounded-md border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                <h3 className="border-b border-slate-200 pb-2.5 text-sm font-bold text-slate-900 dark:border-slate-800 dark:text-white">
                  SEO Metadata &amp; Search Engine Verification
                </h3>

                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      SEO Meta Description
                    </label>
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                      {wpMetaDescription.length}/160 chars
                    </span>
                  </div>
                  <textarea
                    rows={2}
                    value={wpMetaDescription}
                    onChange={(e) => setWpMetaDescription(e.target.value)}
                    className="w-full rounded-md border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Google Search Console Code
                    </label>
                    <input
                      type="text"
                      value={wpGoogleVerification}
                      onChange={(e) => setWpGoogleVerification(e.target.value)}
                      placeholder="google-site-verification token"
                      className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Bing Webmaster Code
                    </label>
                    <input
                      type="text"
                      value={wpBingVerification}
                      onChange={(e) => setWpBingVerification(e.target.value)}
                      placeholder="msvalidate.01 token"
                      className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Yandex Webmaster Code
                    </label>
                    <input
                      type="text"
                      value={wpYandexVerification}
                      onChange={(e) => setWpYandexVerification(e.target.value)}
                      placeholder="yandex-verification token"
                      className="h-10 w-full rounded-md border border-slate-200 bg-slate-50 px-3 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                </div>
              </div>

              {/* Section 3: Membership, Approvals & Monetization */}
              <div className="space-y-3 rounded-md border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                <h3 className="border-b border-slate-200 pb-2.5 text-sm font-bold text-slate-900 dark:border-slate-800 dark:text-white">
                  Membership &amp; Monetization Controls
                </h3>

                <label className="flex cursor-pointer items-center justify-between rounded-md border border-slate-100 p-3 dark:border-slate-800">
                  <div>
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">
                      Allow New User Registrations
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Anyone can register as a Reader or apply for an Author account.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={wpAllowRegistration}
                    onChange={(e) => setWpAllowRegistration(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-[#3C50E0]"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between rounded-md border border-slate-100 p-3 dark:border-slate-800">
                  <div>
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">
                      Require Administrator Approval for Authors
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Readers activate immediately; new Authors wait for admin approval.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={wpRequireAuthorApproval}
                    onChange={(e) => setWpRequireAuthorApproval(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-[#3C50E0]"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between rounded-md border border-slate-100 p-3 dark:border-slate-800">
                  <div>
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">
                      Display Website Ad Slots
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Master switch controlling all ad placements managed in Ads Manager.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={wpAdsEnabled}
                    onChange={(e) => setWpAdsEnabled(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-[#3C50E0]"
                  />
                </label>

                <div className="pt-1">
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Harga Paket VIP Bebas Iklan (Menghilangkan Ads + Custom Script Footer)
                  </label>
                  <input
                    type="text"
                    value={wpVipMonthlyPrice}
                    onChange={(e) => setWpVipMonthlyPrice(e.target.value)}
                    placeholder="Rp 29.000"
                    className="h-10 w-full max-w-xs rounded-md border border-slate-200 bg-slate-50 px-3 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>

                <div className="pt-2">
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Custom Footer Script (Analytics, Popunder, or Global Footer Code)
                  </label>
                  <textarea
                    rows={5}
                    value={wpFooterCustomScript}
                    onChange={(e) => setWpFooterCustomScript(e.target.value)}
                    placeholder={`<!-- Optional: mounted automatically in public site footer when filled -->\n<script async src="https://example.com/analytics.js"></script>`}
                    className="w-full rounded-md border border-slate-200 bg-slate-50 p-3 font-mono text-xs leading-relaxed text-slate-800 focus:border-[#3C50E0] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    When filled, this custom script is rendered and executed inside the public site
                    footer across reader pages. Leave empty to disable.
                  </p>
                </div>

                <div className="flex justify-end pt-3">
                  <button
                    type="submit"
                    disabled={savingSettings}
                    className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-md bg-[#3C50E0] px-6 text-xs font-semibold text-white hover:bg-[#3244C8] disabled:opacity-50"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {savingSettings ? 'Saving Settings...' : 'Save Site Settings'}
                  </button>
                </div>
              </div>

              {/* Section 4: Frontend & API Cache Control (Dashboard is Never Cached) */}
              <div className="space-y-4 rounded-md border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800">
                  <div>
                    <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                      <Database className="h-4 w-4 text-[#3C50E0]" />
                      Frontend &amp; Server Data Cache (Dashboard Tidak Di-Cache)
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Halaman publik &amp; data API pembaca di-cache otomatis (TTL{' '}
                      {cacheStatus?.ttlSeconds ?? 300}s) agar beban server ringan. Halaman &amp; API
                      Dashboard selalu live tanpa cache.
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={purgingCache}
                    onClick={handlePurgeCache}
                    className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-md bg-amber-600 px-4 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {purgingCache ? 'Membersihkan Cache...' : 'Purge Semua Cache'}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                    <p className="text-[11px] font-medium text-slate-500">Versi Cache Aktif</p>
                    <p className="mt-1 font-mono text-lg font-bold text-slate-900 tabular-nums dark:text-white">
                      v{cacheStatus?.cacheVersion ?? 1}
                    </p>
                  </div>
                  <div className="rounded border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                    <p className="text-[11px] font-medium text-slate-500">Entri Cache Server</p>
                    <p className="mt-1 font-mono text-lg font-bold text-[#3C50E0] tabular-nums dark:text-indigo-400">
                      {cacheStatus?.entriesCount ?? 0}
                    </p>
                  </div>
                  <div className="rounded border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                    <p className="text-[11px] font-medium text-slate-500">Cache Hits / Misses</p>
                    <p className="mt-1 font-mono text-sm font-bold text-emerald-700 tabular-nums dark:text-emerald-300">
                      {cacheStatus?.hits ?? 0} / {cacheStatus?.misses ?? 0}
                    </p>
                  </div>
                  <div className="rounded border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                    <p className="text-[11px] font-medium text-slate-500">Terakhir Di-Purge</p>
                    <p className="mt-1 text-xs font-semibold text-slate-700 dark:text-slate-200">
                      {cacheStatus?.lastPurgedAt
                        ? formatRelativeTime(cacheStatus.lastPurgedAt)
                        : '—'}
                    </p>
                  </div>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
