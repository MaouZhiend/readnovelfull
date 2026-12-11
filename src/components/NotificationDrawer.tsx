import { Bell, CheckCheck, LogIn, X } from 'lucide-react';
import { useState } from 'react';
import type { ReaderNotification, SiteLanguage } from '../types';
import { formatRelativeTime } from '../utils/api';
import { CoverArt } from './CoverArt';
import type { AppRoute } from './Navbar';

interface NotificationDrawerProps {
  open: boolean;
  onClose: () => void;
  notifications: ReaderNotification[];
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onNavigate: (route: AppRoute) => void;
  isAuthenticated?: boolean;
  language?: SiteLanguage;
  onRequireAuth?: (mode?: 'login' | 'register') => void;
}

export function NotificationDrawer({
  open,
  onClose,
  notifications,
  onMarkRead,
  onMarkAllRead,
  onNavigate,
  isAuthenticated = false,
  language = 'en',
  onRequireAuth,
}: NotificationDrawerProps) {
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  if (!open) return null;

  const list =
    filter === 'unread' ? notifications.filter((n) => !n.isRead) : notifications;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/40 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Chapter Release Notifications"
    >
      <div className="flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-950">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Release Notifications
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close notifications"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!isAuthenticated ? (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
              <Bell className="h-6 w-6" />
            </div>
            <h3 className="mt-4 text-sm font-bold text-slate-900 dark:text-white">
              {language === 'id'
                ? 'Follow & Notify Khusus User Terdaftar'
                : 'Follow & Notify for Registered Users'}
            </h3>
            <p className="mt-2 max-w-xs text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {language === 'id'
                ? 'Masuk atau daftar akun terlebih dahulu untuk mengikuti novel favorit dan menerima notifikasi saat chapter baru dirilis.'
                : 'Sign in or register an account to follow webnovels and receive alerts whenever new chapters are released.'}
            </p>
            {onRequireAuth && (
              <div className="mt-5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onRequireAuth('login');
                  }}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  {language === 'id' ? 'Masuk' : 'Sign In'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onRequireAuth('register');
                  }}
                  className="inline-flex h-9 cursor-pointer items-center rounded-lg border border-slate-200 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {language === 'id' ? 'Daftar' : 'Register'}
                </button>
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-2.5 dark:border-slate-800">
              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => setFilter('all')}
                  className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium ${
                    filter === 'all'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  All ({notifications.length})
                </button>
                <button
                  type="button"
                  onClick={() => setFilter('unread')}
                  className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium ${
                    filter === 'unread'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Unread ({notifications.filter((n) => !n.isRead).length})
                </button>
              </div>

              <button
                type="button"
                onClick={onMarkAllRead}
                className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all read
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {list.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  {language === 'id'
                    ? 'Belum ada notifikasi. Ikuti novel favorit Anda agar notifikasi rilis chapter baru muncul di sini.'
                    : 'No chapter release notifications yet. Follow any novel to receive alerts when new chapters drop.'}
                </div>
              ) : (
            list.map((notif) => (
              <button
                key={notif.id}
                type="button"
                onClick={() => {
                  if (!notif.isRead) onMarkRead(notif.id);
                  onClose();
                  onNavigate({
                    view: 'read',
                    slug: notif.novelSlug,
                    chapterNumber: notif.chapterNumber,
                  });
                }}
                className={`flex w-full cursor-pointer items-start gap-3.5 p-4 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-900/70 ${
                  !notif.isRead ? 'bg-indigo-50/40 dark:bg-indigo-950/20' : ''
                }`}
              >
                <CoverArt
                  src={notif.coverUrl}
                  title={notif.novelTitle}
                  compact
                  className="h-16 w-12 shrink-0 rounded border border-slate-200 dark:border-slate-800"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                      {notif.type === 'scraper_sync' ? 'Auto-Scraper Sync' : 'New Chapter Release'}
                    </span>
                    <span className="shrink-0 font-mono text-[11px] text-slate-400 tabular-nums">
                      {formatRelativeTime(notif.createdAt)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs font-semibold text-slate-900 dark:text-white">
                    {notif.novelTitle} · Ch. {notif.chapterNumber}
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {notif.message}
                  </p>
                  {!notif.isRead && (
                    <span className="mt-1.5 inline-block text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                      Unread · Click to read chapter
                    </span>
                  )}
                </div>
              </button>
            ))
          )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
