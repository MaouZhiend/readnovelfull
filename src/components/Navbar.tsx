import { Bell, Crown, Globe, LogIn, LogOut, Menu, Moon, PenLine, Sun, User, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { getStrings } from '../i18n';
import type { SiteLanguage, SiteSettings, UserAccount } from '../types';
import { AccountAvatar } from './AccountAvatar';

export type AppRoute =
  | { view: 'home'; page?: number }
  | { view: 'directory'; page?: number }
  | { view: 'novel'; slug: string }
  | { view: 'read'; slug: string; chapterNumber: number }
  | { view: 'authors'; selectedAuthorId?: string }
  | { view: 'account'; tab?: 'followed' | 'history' | 'profile' }
  | {
      view: 'admin';
      tab?:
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
    };

interface NavbarProps {
  route: AppRoute;
  onNavigate: (route: AppRoute) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  unreadNotifications: number;
  onOpenNotifications: () => void;
  currentUser: UserAccount | null;
  onOpenAuth: (initialMode?: 'login' | 'register') => void;
  onLogout: () => void;
  onOpenAuthorWorkspace: () => void;
  onOpenVipModal: () => void;
  settings: SiteSettings;
  language: SiteLanguage;
  onChangeLanguage: (lang: SiteLanguage) => void;
}

export function Navbar({
  route,
  onNavigate,
  theme,
  onToggleTheme,
  unreadNotifications,
  onOpenNotifications,
  currentUser,
  onOpenAuth,
  onLogout,
  onOpenAuthorWorkspace,
  onOpenVipModal,
  settings,
  language,
  onChangeLanguage,
}: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const headerRef = useRef<HTMLElement | null>(null);
  const t = getStrings(language);

  useEffect(() => {
    setMobileOpen(false);
    setAccountMenuOpen(false);
  }, [route]);

  useEffect(() => {
    if (!mobileOpen && !accountMenuOpen) return;
    function handleOutside(e: MouseEvent) {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setMobileOpen(false);
        setAccountMenuOpen(false);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setMobileOpen(false);
        setAccountMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [mobileOpen, accountMenuOpen]);

  const navItems: { label: string; active: boolean; target: AppRoute }[] = [
    { label: t.nav.releases, active: route.view === 'home', target: { view: 'home' } },
    { label: t.nav.directory, active: route.view === 'directory', target: { view: 'directory' } },
    { label: t.nav.authors, active: route.view === 'authors', target: { view: 'authors' } },
  ];

  return (
    <header
      ref={headerRef}
      className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-950/95"
    >
      <div className="mx-auto flex h-16 max-w-[1280px] items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6 md:gap-8 lg:px-8">
        {/* Zone 1: Single-line brand wordmark / optional logo */}
        <button
          type="button"
          onClick={() => onNavigate({ view: 'home' })}
          className="flex min-w-0 cursor-pointer items-center gap-2 font-serif text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap sm:gap-2.5 sm:text-xl sm:shrink-0 dark:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-600"
        >
          {settings.logoUrl && (
            <img
              src={settings.logoUrl}
              alt={settings.siteTitle}
              referrerPolicy="no-referrer"
              className="h-7 w-7 shrink-0 rounded object-cover"
            />
          )}
          <span className="max-w-[140px] truncate sm:max-w-none">{settings.siteTitle}</span>
        </button>

        {/* Zone 2: Concise single-line text links */}
        <nav className="hidden md:flex items-center gap-7" aria-label="Primary">
          {navItems.map((item) => (
            <button
              key={item.target.view}
              type="button"
              onClick={() => onNavigate(item.target)}
              className={`cursor-pointer border-b-2 py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                item.active
                  ? 'border-indigo-600 text-slate-900 dark:border-indigo-400 dark:text-white'
                  : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:text-slate-300 dark:hover:border-slate-700 dark:hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {/* Zone 3: Theme, Notifications, Auth / Account & Mobile Menu Trigger */}
        <div className="relative flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Light Mode' : 'Night Reading Mode'}
            className="hidden sm:flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-900 dark:hover:text-white"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={onOpenNotifications}
            aria-label="Open chapter release notifications"
            className="relative flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-900 dark:hover:text-white"
          >
            <Bell className="h-4 w-4" />
            {currentUser && unreadNotifications > 0 && (
              <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-indigo-600 px-1 font-mono text-[10px] font-semibold text-white tabular-nums">
                {unreadNotifications > 9 ? '9+' : unreadNotifications}
              </span>
            )}
          </button>

          {!currentUser ? (
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0 sm:px-4 dark:bg-indigo-600 dark:hover:bg-indigo-500"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t.nav.loginRegister}</span>
              <span className="sm:hidden">{language === 'id' ? 'Masuk' : 'Sign In'}</span>
            </button>
          ) : (
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  setAccountMenuOpen((v) => !v);
                }}
                aria-expanded={accountMenuOpen}
                className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 sm:gap-2 sm:px-2.5 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                <AccountAvatar user={currentUser} size="sm" />
                {currentUser.isPaidMember && (
                  <Crown className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                )}
                <span className="max-w-[72px] truncate sm:max-w-[110px]">{currentUser.name}</span>
              </button>

              {accountMenuOpen && (
                <div className="absolute right-0 z-50 mt-2 w-[min(17rem,calc(100vw-1.5rem))] rounded-xl border border-slate-200 bg-white p-3 shadow-lg dark:border-slate-800 dark:bg-slate-900">
                  <div className="border-b border-slate-100 pb-2.5 dark:border-slate-800">
                    <div className="flex items-center gap-2.5">
                      <AccountAvatar user={currentUser} size="md" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                          {currentUser.name}
                        </p>
                        <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                          {currentUser.email}
                        </p>
                      </div>
                    </div>
                    <p className="mt-1.5 text-[11px] font-medium">
                      <span className="capitalize text-slate-700 dark:text-slate-300">
                        {currentUser.role === 'admin'
                          ? 'Administrator'
                          : currentUser.role === 'author'
                          ? language === 'id'
                            ? 'Penulis'
                            : 'Author'
                          : language === 'id'
                          ? 'Pembaca'
                          : 'Reader'}
                      </span>
                      <span className="mx-1.5 text-slate-300 dark:text-slate-700">·</span>
                      {currentUser.status === 'active' ? (
                        <span className="text-emerald-600 dark:text-emerald-400">
                          {language === 'id' ? 'Aktif' : 'Active'}
                        </span>
                      ) : currentUser.status === 'pending' ? (
                        <span className="text-amber-600 dark:text-amber-400">
                          {language === 'id' ? 'Menunggu Persetujuan Admin' : 'Pending Approval'}
                        </span>
                      ) : (
                        <span className="text-rose-600 dark:text-rose-400">
                          {language === 'id' ? 'Ditolak' : 'Rejected'}
                        </span>
                      )}
                    </p>
                  </div>

                  {/* Reader & Author Language Preference */}
                  <div className="mt-2.5 flex items-center justify-between border-b border-slate-100 pb-2.5 dark:border-slate-800">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      <Globe className="h-3.5 w-3.5" />
                      {t.nav.language}
                    </span>
                    <div className="flex gap-1 rounded-md bg-slate-100 p-0.5 dark:bg-slate-800">
                      {(['en', 'id'] as const).map((langOption) => (
                        <button
                          key={langOption}
                          type="button"
                          onClick={() => onChangeLanguage(langOption)}
                          className={`cursor-pointer rounded px-2 py-0.5 text-[11px] font-semibold uppercase ${
                            language === langOption
                              ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-white'
                              : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                          }`}
                        >
                          {langOption}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="mt-2 space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        onNavigate({ view: 'account', tab: 'followed' });
                      }}
                      className="flex min-h-[40px] w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <User className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                      <span>{t.nav.accountPage}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        onOpenVipModal();
                      }}
                      className={`flex min-h-[40px] w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium ${
                        currentUser.isPaidMember
                          ? 'text-amber-700 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-950/40'
                          : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Crown className="h-3.5 w-3.5 text-amber-500" />
                      <span>
                        {currentUser.isPaidMember ? t.nav.vipActive : t.nav.vipMembership}
                      </span>
                    </button>

                    {currentUser.role === 'author' && currentUser.status === 'active' && (
                      <button
                        type="button"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          onOpenAuthorWorkspace();
                        }}
                        className="flex min-h-[40px] w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950/40"
                      >
                        <PenLine className="h-3.5 w-3.5" />
                        {t.nav.authorWorkspace}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        onLogout();
                      }}
                      className="flex min-h-[40px] w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      {t.nav.signOut}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setAccountMenuOpen(false);
              setMobileOpen((prev) => !prev);
            }}
            aria-label="Toggle navigation menu"
            aria-expanded={mobileOpen}
            className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 md:hidden dark:border-slate-800 dark:text-slate-200 dark:hover:bg-slate-900"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Mobile navigation drawer */}
      {mobileOpen && (
        <div className="max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-slate-200 bg-white px-4 py-3 shadow-lg md:hidden dark:border-slate-800 dark:bg-slate-950">
          <nav className="flex flex-col gap-1" aria-label="Mobile navigation">
            {navItems.map((item) => (
              <button
                key={item.target.view}
                type="button"
                onClick={() => {
                  onNavigate(item.target);
                  setMobileOpen(false);
                }}
                className={`flex min-h-[44px] w-full cursor-pointer items-center justify-between rounded-lg px-3.5 text-left text-sm font-medium transition-colors ${
                  item.active
                    ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                    : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-900'
                }`}
              >
                <span>{item.label}</span>
                {item.active && (
                  <span className="h-1.5 w-1.5 rounded-full bg-indigo-600 dark:bg-indigo-400" />
                )}
              </button>
            ))}
          </nav>

          {/* Mobile Quick Display & Language Controls */}
          <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
            <button
              type="button"
              onClick={onToggleTheme}
              className="flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="h-4 w-4 text-amber-500" />
                  <span>{language === 'id' ? 'Mode Terang' : 'Light Mode'}</span>
                </>
              ) : (
                <>
                  <Moon className="h-4 w-4 text-indigo-600" />
                  <span>{language === 'id' ? 'Mode Malam' : 'Night Mode'}</span>
                </>
              )}
            </button>

            <div className="flex min-h-[44px] items-center justify-between rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-slate-800 dark:bg-slate-900">
              {(['en', 'id'] as const).map((langOption) => (
                <button
                  key={langOption}
                  type="button"
                  onClick={() => onChangeLanguage(langOption)}
                  className={`flex h-full flex-1 cursor-pointer items-center justify-center rounded-md text-xs font-semibold uppercase transition-colors ${
                    language === langOption
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                  }`}
                >
                  {langOption}
                </button>
              ))}
            </div>
          </div>

          {!currentUser && (
            <div className="mt-3 border-t border-slate-100 pt-3 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  onOpenAuth('login');
                }}
                className="flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500"
              >
                <LogIn className="h-4 w-4" />
                <span>{t.nav.loginRegister}</span>
              </button>
            </div>
          )}
        </div>
      )}
    </header>
  );
}

