import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AuthModal } from './components/AuthModal';
import { Footer } from './components/Footer';
import { HomePage } from './components/HomePage';
import { Navbar, type AppRoute } from './components/Navbar';
import { NotificationDrawer } from './components/NotificationDrawer';
import { SeoHead } from './components/SeoHead';
import { SkeletonHome } from './components/SkeletonHome';

const AuthorProfileView = lazy(() =>
  import('./components/AuthorProfileView').then((m) => ({ default: m.AuthorProfileView }))
);
const AuthorWorkspaceModal = lazy(() =>
  import('./components/AuthorWorkspaceModal').then((m) => ({ default: m.AuthorWorkspaceModal }))
);
const ChapterReaderView = lazy(() =>
  import('./components/ChapterReaderView').then((m) => ({ default: m.ChapterReaderView }))
);
const DirectoryView = lazy(() =>
  import('./components/DirectoryView').then((m) => ({ default: m.DirectoryView }))
);
const NovelDetailView = lazy(() =>
  import('./components/NovelDetailView').then((m) => ({ default: m.NovelDetailView }))
);
const TailAdminDashboard = lazy(() =>
  import('./components/TailAdminDashboard').then((m) => ({ default: m.TailAdminDashboard }))
);
const UserAccountView = lazy(() =>
  import('./components/UserAccountView').then((m) => ({ default: m.UserAccountView }))
);
const VipMembershipModal = lazy(() =>
  import('./components/VipMembershipModal').then((m) => ({ default: m.VipMembershipModal }))
);
import type {
  AdItem,
  Author,
  Chapter,
  Novel,
  NovelWithMeta,
  ReaderNotification,
  ReadingHistoryItem,
  SiteLanguage,
  SiteSettings,
  UserAccount,
} from './types';
import {
  api,
  getLocalHistory,
  getSavedLanguage,
  getSavedTheme,
  saveLanguagePreference,
  saveThemePreference,
  setAdminToken,
  setSessionCacheScope,
  setUserToken,
} from './utils/api';

const DEFAULT_SETTINGS: SiteSettings = {
  siteTitle: 'KathaRealm',
  tagline: 'Curated Webnovels & Serialized Translations',
  logoUrl: '',
  faviconUrl: '',
  metaDescription:
    'Read curated webnovels and serialized translations with fast chapter updates, night reading mode, scrolling history, and verified author profiles.',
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

function parsePathToRoute(pathname: string, search = ''): AppRoute {
  const clean = pathname.replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(search);
  const rawPage = Number.parseInt(params.get('page') || '1', 10);
  const page = Number.isNaN(rawPage) || rawPage < 1 ? 1 : rawPage;

  if (clean === '/admin' || clean.startsWith('/admin/')) {
    const sub = clean.replace('/admin', '').replace(/^\/+/, '');
    const allowedTabs = [
      'overview',
      'approvals',
      'users',
      'vip',
      'novels',
      'chapters',
      'scraper',
      'profile',
      'settings',
      'ads',
    ];
    const tab = allowedTabs.includes(sub)
      ? (sub as
          | 'overview'
          | 'approvals'
          | 'users'
          | 'vip'
          | 'novels'
          | 'chapters'
          | 'scraper'
          | 'profile'
          | 'settings'
          | 'ads')
      : 'overview';
    return { view: 'admin', tab };
  }
  if (clean === '/directory') return { view: 'directory', page };
  if (clean === '/history') return { view: 'account', tab: 'history' };
  if (clean === '/account' || clean.startsWith('/account/')) {
    const sub = clean.replace('/account', '').replace(/^\/+/, '');
    const tab =
      sub === 'history' || sub === 'profile' || sub === 'followed' ? sub : 'followed';
    return { view: 'account', tab };
  }
  if (clean === '/authors') return { view: 'authors' };
  if (clean.startsWith('/authors/')) {
    return { view: 'authors', selectedAuthorId: decodeURIComponent(clean.slice(9)) };
  }
  if (clean.startsWith('/novel/')) {
    return { view: 'novel', slug: decodeURIComponent(clean.slice(7)) };
  }
  if (clean.startsWith('/read/')) {
    const parts = clean.slice(6).split('/');
    const slug = decodeURIComponent(parts[0] || '');
    const rawChapterPart = decodeURIComponent(parts[1] || '1').trim();
    const match = rawChapterPart.match(/^(?:chapter-)?(\d+)$/i);
    const chapterNumber = Math.max(1, Number(match ? match[1] : rawChapterPart) || 1);
    if (slug) return { view: 'read', slug, chapterNumber };
  }
  return { view: 'home', page };
}

function routeToPath(route: AppRoute): string {
  switch (route.view) {
    case 'admin':
      return route.tab && route.tab !== 'overview' ? `/admin/${route.tab}` : '/admin';
    case 'directory':
      return `/directory/?page=${Math.max(1, route.page || 1)}`;
    case 'account':
      return route.tab && route.tab !== 'followed' ? `/account/${route.tab}` : '/account';
    case 'authors':
      return route.selectedAuthorId
        ? `/authors/${encodeURIComponent(route.selectedAuthorId)}`
        : '/authors';
    case 'novel':
      return `/novel/${encodeURIComponent(route.slug)}`;
    case 'read':
      return `/read/${encodeURIComponent(route.slug)}/chapter-${route.chapterNumber}`;
    default:
      return route.page && route.page > 1 ? `/?page=${route.page}` : '/';
  }
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() =>
    parsePathToRoute(window.location.pathname, window.location.search)
  );
  const [theme, setTheme] = useState<'light' | 'dark'>(() => getSavedTheme());

  // Site Settings, Ads & Bilingual State (EN / ID)
  const [settings, setSettings] = useState<SiteSettings>(DEFAULT_SETTINGS);
  const [language, setLanguage] = useState<SiteLanguage>(() => getSavedLanguage('en'));
  const [hasExplicitLangChoice, setHasExplicitLangChoice] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('katharealm_lang_v1');
      return saved === 'en' || saved === 'id';
    } catch {
      return false;
    }
  });
  const [ads, setAds] = useState<AdItem[]>([]);
  const [adsEnabled, setAdsEnabled] = useState(true);
  const [loadedChapterMeta, setLoadedChapterMeta] = useState<{
    novel: Novel;
    author: Author;
    chapter: Chapter;
  } | null>(null);

  // Mandatory Homepage Skeleton Loading state (header and footer stay mounted)
  const [homeLoading, setHomeLoading] = useState(true);

  const [novels, setNovels] = useState<NovelWithMeta[]>([]);
  const [authors, setAuthors] = useState<Author[]>([]);
  const [notifications, setNotifications] = useState<ReaderNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [history, setHistory] = useState<ReadingHistoryItem[]>(() => getLocalHistory());
  const [notifOpen, setNotifOpen] = useState(false);

  // User Auth State (Reader, Author, or active Admin session)
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [adminUser, setAdminUser] = useState<UserAccount | null>(null);
  const [sessionHydrated, setSessionHydrated] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register'>('login');
  const [authorWorkspaceOpen, setAuthorWorkspaceOpen] = useState(false);
  const [vipModalOpen, setVipModalOpen] = useState(false);

  const effectiveUser = currentUser || adminUser;
  const isPaidMember = Boolean(currentUser?.isPaidMember);
  const effectiveAdsEnabled = adsEnabled && !isPaidMember;

  // Homepage filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedGenre, setSelectedGenre] = useState('all');
  const [selectedStatus, setSelectedStatus] = useState('All');

  // Normalize initial homepage, directory, or legacy chapter URL
  useEffect(() => {
    if (route.view === 'home' || route.view === 'directory' || route.view === 'read') {
      const expected = routeToPath(route);
      const current = `${window.location.pathname}${window.location.search}`;
      if (current !== expected) {
        window.history.replaceState({}, '', expected);
      }
    }
  }, []);

  // Browser back/forward button support for /admin and reader routes
  useEffect(() => {
    const onPopState = () => {
      setRoute(parsePathToRoute(window.location.pathname, window.location.search));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Sync `.dark` class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveThemePreference(theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const handleChangeLanguage = useCallback((nextLang: SiteLanguage) => {
    setLanguage(nextLang);
    setHasExplicitLangChoice(true);
    saveLanguagePreference(nextLang);
  }, []);

  const isAdminView = route.view === 'admin';
  const isAdminViewRef = useRef(isAdminView);
  isAdminViewRef.current = isAdminView;

  // Hydrate persistent 24-hour HttpOnly cookie sessions for Reader, Author, and Admin
  useEffect(() => {
    let mounted = true;
    api
      .getSession()
      .then((res) => {
        if (!mounted) return;
        setCurrentUser(res.user);
        setAdminUser(res.adminUser);
        setSessionCacheScope('user', res.user?.id || null);
        setSessionCacheScope('admin', res.adminUser?.id || null);
      })
      .catch(() => {
        // Ignore transient session hydration failure
      })
      .finally(() => {
        if (mounted) {
          setSessionHydrated(true);
        }
      });
    return () => {
      mounted = false;
    };
  }, []);

  const refreshAllData = useCallback(
    async (withHomeSkeleton = false, bypassCache = false) => {
      if (withHomeSkeleton) {
        setHomeLoading(true);
      }

      try {
        const adminMode = isAdminViewRef.current;
        const useAdminNotifs = !currentUser && Boolean(adminUser);
        const noCache = bypassCache || adminMode;
        const [bootRes, notifRes, histRes] = await Promise.all([
          api.getBootstrap(noCache),
          api.getNotifications(useAdminNotifs),
          api.getReadingHistory(),
        ]);
        setNovels(bootRes.novels);
        setAuthors(bootRes.authors);
        setNotifications(notifRes.notifications);
        setUnreadCount(notifRes.unreadCount);
        setSettings(bootRes.settings);
        setAds(bootRes.ads);
        setAdsEnabled(bootRes.adsEnabled);

        if (!hasExplicitLangChoice) {
          setLanguage(bootRes.settings.defaultLanguage);
        }

        const mergedMap = new Map<string, ReadingHistoryItem>();
        [...getLocalHistory(), ...histRes.history].forEach((item) => {
          const existing = mergedMap.get(item.novelId);
          if (
            !existing ||
            new Date(item.updatedAt).getTime() > new Date(existing.updatedAt).getTime()
          ) {
            mergedMap.set(item.novelId, item);
          }
        });
        const merged = Array.from(mergedMap.values()).sort(
          (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
        );
        setHistory(merged);
      } finally {
        setHomeLoading(false);
      }
    },
    [hasExplicitLangChoice, currentUser, adminUser]
  );

  useEffect(() => {
    if (!sessionHydrated) return;
    void refreshAllData(route.view === 'home');
  }, [sessionHydrated, refreshAllData]);

  // Periodically poll notifications & refresh current user/admin session status
  useEffect(() => {
    if (!sessionHydrated) return;
    const timer = window.setInterval(async () => {
      try {
        const useAdminNotifs = !currentUser && Boolean(adminUser);
        const res = await api.getNotifications(useAdminNotifs);
        setNotifications(res.notifications);
        setUnreadCount(res.unreadCount);
        if (currentUser) {
          const me = await api.getMe(false);
          setCurrentUser(me.user);
          setSessionCacheScope('user', me.user?.id || null);
        }
        if (adminUser) {
          const meAdmin = await api.getMe(true);
          setAdminUser(meAdmin.user);
          setSessionCacheScope('admin', meAdmin.user?.id || null);
        }
      } catch {
        // ignore background poll failures
      }
    }, 15000);
    return () => window.clearInterval(timer);
  }, [sessionHydrated, currentUser, adminUser]);

  const navigate = useCallback(
    (next: AppRoute) => {
      const nextPath = routeToPath(next);
      const currentFull = `${window.location.pathname}${window.location.search}`;
      if (currentFull !== nextPath) {
        window.history.pushState({}, '', nextPath);
      }
      const isSamePaginatedView =
        route.view === next.view &&
        (next.view === 'home' || next.view === 'directory');
      isAdminViewRef.current = next.view === 'admin';
      setRoute(next);
      if (next.view === 'admin' && route.view !== 'admin') {
        void refreshAllData(false, true);
      }
      if (next.view !== 'read' && !isSamePaginatedView) {
        setLoadedChapterMeta(null);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [route.view, refreshAllData]
  );

  const handleOpenAuth = useCallback((initialMode: 'login' | 'register' = 'login') => {
    setAuthModalMode(initialMode);
    setAuthModalOpen(true);
  }, []);

  const handleToggleBookmark = useCallback(
    async (novelId: string) => {
      if (!effectiveUser) {
        handleOpenAuth('login');
        return;
      }
      await api.updateNovel(novelId, { toggleBookmark: true });
      await refreshAllData(false);
    },
    [effectiveUser, handleOpenAuth, refreshAllData]
  );

  const handleToggleFollowAuthor = useCallback(
    async (authorId: string) => {
      if (!effectiveUser) {
        handleOpenAuth('login');
        return;
      }
      await api.updateAuthor(authorId, { toggleFollow: true });
      await refreshAllData(false);
    },
    [effectiveUser, handleOpenAuth, refreshAllData]
  );

  const handleRemoveHistory = useCallback(async (novelId: string) => {
    const res = await api.deleteReadingHistory(novelId);
    setHistory(res.history);
  }, []);

  const handleMarkNotificationRead = useCallback(async (id: string) => {
    const useAdminNotifs = !currentUser && Boolean(adminUser);
    const res = await api.markNotificationRead(id, useAdminNotifs);
    setNotifications(res.notifications);
    setUnreadCount(res.unreadCount);
  }, [currentUser, adminUser]);

  const handleMarkAllNotificationsRead = useCallback(async () => {
    const useAdminNotifs = !currentUser && Boolean(adminUser);
    const res = await api.markAllNotificationsRead(useAdminNotifs);
    setNotifications(res.notifications);
    setUnreadCount(res.unreadCount);
  }, [currentUser, adminUser]);

  const handleLogout = useCallback(() => {
    setUserToken(null);
    setSessionCacheScope('user', null);
    setCurrentUser(null);
    setAdminToken(null);
    setSessionCacheScope('admin', null);
    setAdminUser(null);
    setAuthorWorkspaceOpen(false);
    setNotifications([]);
    setUnreadCount(0);
    void api
      .logout('all')
      .catch(() => {
        // ignore logout request errors
      })
      .finally(() => {
        void refreshAllData(false, true);
      });
  }, [refreshAllData]);

  const followedNovelIdSet = useMemo(
    () => new Set(novels.filter((n) => n.isBookmarked).map((n) => n.id)),
    [novels]
  );

  const followedNotifications = useMemo(() => {
    if (!effectiveUser) return [];
    return notifications.filter((n) => followedNovelIdSet.has(n.novelId));
  }, [effectiveUser, notifications, followedNovelIdSet]);

  const followedUnreadCount = useMemo(
    () => followedNotifications.filter((n) => !n.isRead).length,
    [followedNotifications]
  );

  const historyBySlug = useMemo(() => {
    const map = new Map<string, ReadingHistoryItem>();
    history.forEach((h) => map.set(h.novelSlug, h));
    return map;
  }, [history]);

  // Dynamic SEO Head Configuration per Route
  const seoProps = useMemo(() => {
    const origin = window.location.origin;

    if (route.view === 'novel') {
      const novel = novels.find((n) => n.slug === route.slug);
      if (novel) {
        return {
          pageTitle: novel.title,
          description: novel.synopsis,
          ogImage: novel.coverUrl,
          structuredData: {
            '@context': 'https://schema.org',
            '@type': 'Book',
            name: novel.title,
            description: novel.synopsis,
            author: { '@type': 'Person', name: novel.author.name },
            genre: novel.genres,
            url: `${origin}/novel/${encodeURIComponent(novel.slug)}`,
          },
        };
      }
    }

    if (route.view === 'read') {
      const novel =
        loadedChapterMeta?.novel || novels.find((n) => n.slug === route.slug);
      if (novel) {
        const chTitle = loadedChapterMeta?.chapter?.title
          ? `: ${loadedChapterMeta.chapter.title}`
          : '';
        return {
          pageTitle: `${novel.title} – Ch. ${route.chapterNumber}${chTitle}`,
          description: novel.synopsis,
          ogImage: novel.coverUrl,
          structuredData: {
            '@context': 'https://schema.org',
            '@type': 'Article',
            headline: `${novel.title} Chapter ${route.chapterNumber}${chTitle}`,
            isPartOf: { '@type': 'Book', name: novel.title },
            url: `${origin}/read/${encodeURIComponent(novel.slug)}/chapter-${route.chapterNumber}`,
          },
        };
      }
    }

    if (route.view === 'directory') {
      return {
        pageTitle: language === 'id' ? 'Direktori Novel' : 'Series Directory',
        description: settings.metaDescription,
      };
    }

    if (route.view === 'authors') {
      return {
        pageTitle: language === 'id' ? 'Profil Penulis & Penerjemah' : 'Authors & Translators',
        description: settings.metaDescription,
      };
    }

    if (route.view === 'account') {
      return {
        pageTitle: language === 'id' ? 'Halaman User' : 'User Account',
        description: settings.metaDescription,
      };
    }

    return {
      description: settings.metaDescription,
      ogImage: novels[0]?.coverUrl,
    };
  }, [route, novels, loadedChapterMeta, language, settings.metaDescription]);

  // Separate Administrator Route (/admin)
  if (route.view === 'admin') {
    return (
      <>
        <SeoHead
          settings={settings}
          language={language}
          pageTitle="Administrator Panel"
        />
        <Suspense
          fallback={
            <div className="flex min-h-screen items-center justify-center bg-slate-50 text-xs font-medium text-slate-500 dark:bg-slate-950 dark:text-slate-400">
              Loading Administrator Panel...
            </div>
          }
        >
          <TailAdminDashboard
            initialTab={route.tab || 'overview'}
            novels={novels}
            authors={authors}
            notifications={followedNotifications}
            settings={settings}
            onSettingsUpdated={(nextSettings) => {
              setSettings(nextSettings);
              setAdsEnabled(nextSettings.adsEnabled);
              if (!hasExplicitLangChoice) {
                setLanguage(nextSettings.defaultLanguage);
              }
            }}
            theme={theme}
            onToggleTheme={toggleTheme}
            onOpenNotifications={() => setNotifOpen(true)}
            onRefreshAll={() => refreshAllData(false, true)}
            onNavigate={navigate}
            onAdminAuthChange={(nextAdmin) => {
              setSessionCacheScope('admin', nextAdmin?.id || null);
              setAdminUser(nextAdmin);
              void refreshAllData(false, true);
            }}
          />
        </Suspense>
        <NotificationDrawer
          open={notifOpen}
          onClose={() => setNotifOpen(false)}
          notifications={followedNotifications}
          onMarkRead={handleMarkNotificationRead}
          onMarkAllRead={handleMarkAllNotificationsRead}
          onNavigate={navigate}
          isAuthenticated={Boolean(effectiveUser)}
          language={language}
          onRequireAuth={handleOpenAuth}
        />
      </>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <SeoHead
        settings={settings}
        language={language}
        pageTitle={seoProps.pageTitle}
        description={seoProps.description}
        ogImage={seoProps.ogImage}
        structuredData={seoProps.structuredData}
      />

      {/* Header always stays mounted and interactive during homepage skeleton loading */}
      <Navbar
        route={route}
        onNavigate={navigate}
        theme={theme}
        onToggleTheme={toggleTheme}
        unreadNotifications={followedUnreadCount}
        onOpenNotifications={() => setNotifOpen(true)}
        currentUser={effectiveUser}
        onOpenAuth={handleOpenAuth}
        onLogout={handleLogout}
        onOpenAuthorWorkspace={() => setAuthorWorkspaceOpen(true)}
        onOpenVipModal={() => setVipModalOpen(true)}
        settings={settings}
        language={language}
        onChangeLanguage={handleChangeLanguage}
      />

      <div className="flex-1">
        {route.view === 'home' &&
          (homeLoading ? (
            <SkeletonHome />
          ) : (
            <HomePage
              novels={novels}
              authors={authors}
              history={history}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              selectedGenre={selectedGenre}
              onGenreChange={setSelectedGenre}
              selectedStatus={selectedStatus}
              onStatusChange={setSelectedStatus}
              currentPage={route.page || 1}
              onPageChange={(page) => navigate({ view: 'home', page })}
              onRefreshSkeleton={() => void refreshAllData(true, true)}
              onNavigate={navigate}
              onToggleBookmark={handleToggleBookmark}
              onToggleFollowAuthor={handleToggleFollowAuthor}
              language={language}
              latestReleasesPerPage={settings.latestReleasesPerPage}
              sliderLimit={settings.sliderLimit || 5}
              ads={ads}
              adsEnabled={effectiveAdsEnabled}
            />
          ))}

        <Suspense
          fallback={
            <div className="mx-auto max-w-[1280px] px-4 py-12 text-center text-xs font-medium text-slate-500 dark:text-slate-400">
              Loading...
            </div>
          }
        >
          {route.view === 'directory' && (
            <DirectoryView
              novels={novels}
              history={history}
              currentPage={route.page || 1}
              onPageChange={(page) => navigate({ view: 'directory', page })}
              onNavigate={navigate}
              onToggleBookmark={handleToggleBookmark}
              language={language}
              ads={ads}
              adsEnabled={effectiveAdsEnabled}
            />
          )}

          {route.view === 'novel' && (
            <NovelDetailView
              slug={route.slug}
              historyItem={historyBySlug.get(route.slug)}
              currentUser={effectiveUser}
              language={language}
              theme={theme}
              ads={ads}
              adsEnabled={effectiveAdsEnabled}
              onNavigate={navigate}
              onBookmarkChanged={() => void refreshAllData(false)}
              onRequireAuth={handleOpenAuth}
            />
          )}

          {route.view === 'read' && (
            <ChapterReaderView
              slug={route.slug}
              chapterNumber={route.chapterNumber}
              globalTheme={theme}
              historyItem={historyBySlug.get(route.slug)}
              onHistorySaved={setHistory}
              onNavigate={navigate}
              language={language}
              ads={ads}
              adsEnabled={effectiveAdsEnabled}
              currentUser={effectiveUser}
              onRequireAuth={handleOpenAuth}
              onChapterLoaded={setLoadedChapterMeta}
            />
          )}

          {route.view === 'authors' && (
            <AuthorProfileView
              selectedAuthorId={route.selectedAuthorId}
              onNavigate={navigate}
              onAuthorsUpdated={() => void refreshAllData(false)}
            />
          )}

          {route.view === 'account' && (
            <UserAccountView
              initialTab={route.tab || 'followed'}
              currentUser={effectiveUser}
              novels={novels}
              history={history}
              language={language}
              onChangeLanguage={handleChangeLanguage}
              onNavigate={navigate}
              onToggleBookmark={handleToggleBookmark}
              onRemoveHistory={handleRemoveHistory}
              onOpenAuth={handleOpenAuth}
              onOpenVipModal={() => setVipModalOpen(true)}
              onUserUpdated={(updatedUser) => {
                if (updatedUser.role === 'admin') {
                  setAdminUser(updatedUser);
                } else {
                  setCurrentUser(updatedUser);
                }
                void refreshAllData(false);
              }}
            />
          )}
        </Suspense>
      </div>

      {/* Footer always stays mounted during homepage skeleton loading */}
      <Footer
        onNavigate={navigate}
        isPaidMember={isPaidMember}
        settings={settings}
        language={language}
      />

      <NotificationDrawer
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        notifications={followedNotifications}
        onMarkRead={handleMarkNotificationRead}
        onMarkAllRead={handleMarkAllNotificationsRead}
        onNavigate={navigate}
        isAuthenticated={Boolean(effectiveUser)}
        language={language}
        onRequireAuth={handleOpenAuth}
      />

      <AuthModal
        open={authModalOpen}
        initialMode={authModalMode}
        theme={theme}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={(user) => {
          setSessionCacheScope('user', user.id);
          setCurrentUser(user);
          void refreshAllData(false, true);
        }}
      />

      <Suspense fallback={null}>
        {vipModalOpen && (
          <VipMembershipModal
            open={vipModalOpen}
            onClose={() => setVipModalOpen(false)}
            currentUser={currentUser}
            settings={settings}
            language={language}
            onRequireLogin={() => handleOpenAuth('login')}
            onUpgraded={(user) => {
              setCurrentUser(user);
              void refreshAllData(false);
            }}
          />
        )}

        {currentUser && currentUser.role === 'author' && currentUser.status === 'active' && authorWorkspaceOpen && (
          <AuthorWorkspaceModal
            open={authorWorkspaceOpen}
            user={currentUser}
            novels={novels}
            onClose={() => setAuthorWorkspaceOpen(false)}
            onRefreshAll={() => refreshAllData(false)}
            onUserUpdated={(updatedUser) => {
              setCurrentUser(updatedUser);
            }}
            language={language}
            onChangeLanguage={handleChangeLanguage}
          />
        )}
      </Suspense>
    </div>
  );
}
