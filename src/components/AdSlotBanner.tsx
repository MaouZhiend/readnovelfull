import { ExternalLink } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { AdItem, AdSlotType } from '../types';
import { api } from '../utils/api';
import { ScriptMount } from './ScriptMount';

interface AdSlotBannerProps {
  slot: AdSlotType;
  ads: AdItem[];
  adsEnabled: boolean;
  className?: string;
}

export function AdSlotBanner({
  slot,
  ads,
  adsEnabled,
  className = '',
}: AdSlotBannerProps) {
  const trackedRef = useRef<string | null>(null);

  const ad = ads.find((item) => item.slot === slot && item.active);

  useEffect(() => {
    if (!adsEnabled || !ad) return;
    if (trackedRef.current === ad.id) return;
    trackedRef.current = ad.id;
    void api.trackAdEvent(ad.id, 'impression').catch(() => undefined);
  }, [adsEnabled, ad?.id]);

  if (!adsEnabled || !ad) return null;

  const isSidebar = slot === 'sidebar_rectangle';
  const isLeaderboard = slot === 'header_leaderboard';

  if (ad.adFormat === 'script' && ad.scriptCode?.trim()) {
    return (
      <aside
        aria-label={`Sponsored: ${ad.name}`}
        className={`overflow-hidden rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900 ${className}`}
      >
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-[11px] font-medium tracking-wide text-slate-400 uppercase">
            Sponsored
          </span>
          <span className="text-[11px] text-slate-400 truncate">{ad.name}</span>
        </div>
        <ScriptMount
          code={ad.scriptCode}
          className="flex min-h-[48px] w-full items-center justify-center overflow-x-auto"
        />
      </aside>
    );
  }

  function handleAdClick() {
    if (!ad) return;
    void api.trackAdEvent(ad.id, 'click').catch(() => undefined);
  }

  return (
    <aside
      aria-label={`Sponsored: ${ad.name}`}
      className={`overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 ${className}`}
    >
      <div
        className={`flex ${
          isSidebar
            ? 'flex-col gap-3 p-5'
            : isLeaderboard
            ? 'flex-col justify-between gap-3 px-5 py-3.5 sm:flex-row sm:items-center'
            : 'flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center'
        }`}
      >
        <div className={`flex ${isSidebar ? 'flex-col gap-3' : 'items-center gap-4'} min-w-0 flex-1`}>
          {ad.imageUrl && (
            <img
              src={ad.imageUrl}
              alt={ad.title}
              referrerPolicy="no-referrer"
              className={
                isSidebar
                  ? 'h-36 w-full rounded-lg object-cover border border-slate-200 dark:border-slate-800'
                  : 'h-14 w-24 shrink-0 rounded-lg object-cover border border-slate-200 dark:border-slate-800'
              }
            />
          )}

          <div className="min-w-0">
            <span className="text-[11px] font-medium tracking-wide text-slate-400 uppercase">
              Sponsored
            </span>
            <p className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white">
              {ad.title}
            </p>
            {ad.description && (
              <p className="mt-0.5 text-xs leading-relaxed text-slate-600 line-clamp-2 dark:text-slate-300">
                {ad.description}
              </p>
            )}
          </div>
        </div>

        <a
          href={ad.targetUrl}
          target="_blank"
          rel="noopener noreferrer sponsored"
          onClick={handleAdClick}
          className={`inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-4 text-xs font-semibold text-slate-800 transition-colors hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-indigo-700 dark:hover:bg-indigo-950/60 ${
            isSidebar ? 'w-full' : ''
          }`}
        >
          <span>{ad.ctaLabel || 'Learn More'}</span>
          <ExternalLink className="h-3 w-3" />
        </a>
      </div>
    </aside>
  );
}
