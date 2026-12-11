import { getStrings } from '../i18n';
import type { SiteLanguage, SiteSettings } from '../types';
import type { AppRoute } from './Navbar';
import { ScriptMount } from './ScriptMount';

interface FooterProps {
  onNavigate: (route: AppRoute) => void;
  isPaidMember?: boolean;
  settings: SiteSettings;
  language: SiteLanguage;
}

export function Footer({
  onNavigate,
  isPaidMember = false,
  settings,
  language,
}: FooterProps) {
  const t = getStrings(language);

  return (
    <footer className="mt-16 border-t border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950">
      <div className="mx-auto max-w-[1280px] px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-4">
          <div className="md:col-span-2">
            <div className="flex items-center gap-2.5">
              {settings.logoUrl && (
                <img
                  src={settings.logoUrl}
                  alt={settings.siteTitle}
                  referrerPolicy="no-referrer"
                  className="h-6 w-6 rounded object-cover"
                />
              )}
              <span className="font-serif text-lg font-bold text-slate-900 dark:text-white">
                {settings.siteTitle}
              </span>
            </div>
            <p className="mt-1 text-xs font-medium text-indigo-600 dark:text-indigo-400">
              {settings.tagline}
            </p>
            <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              {settings.metaDescription}
            </p>
          </div>

          <div className="md:col-start-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              {t.footer.readerHeading}
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-slate-600 dark:text-slate-400">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate({ view: 'home' })}
                  className="cursor-pointer hover:text-slate-900 dark:hover:text-white"
                >
                  {t.footer.latestReleases}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate({ view: 'directory' })}
                  className="cursor-pointer hover:text-slate-900 dark:hover:text-white"
                >
                  {t.footer.seriesDirectory}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate({ view: 'authors' })}
                  className="cursor-pointer hover:text-slate-900 dark:hover:text-white"
                >
                  {t.footer.authorsLink}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate({ view: 'account', tab: 'history' })}
                  className="cursor-pointer hover:text-slate-900 dark:hover:text-white"
                >
                  {t.nav.accountPage}
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-8 flex flex-col items-start justify-between gap-3 border-t border-slate-200 pt-6 text-xs text-slate-500 sm:flex-row sm:items-center dark:border-slate-800 dark:text-slate-400">
          <span>
            &copy; {new Date().getFullYear()} {settings.siteTitle}. {settings.footerText}
          </span>
          <span>{t.footer.optimizedNote}</span>
        </div>

        {!isPaidMember &&
          settings.footerCustomScript &&
          settings.footerCustomScript.trim() !== '' && (
            <ScriptMount code={settings.footerCustomScript} className="mt-3" />
          )}
      </div>
    </footer>
  );
}
