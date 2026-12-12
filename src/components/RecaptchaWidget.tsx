import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { api, type RecaptchaConfig } from '../utils/api';

interface GrecaptchaApi {
  ready: (cb: () => void) => void;
  render: (
    container: HTMLElement,
    parameters: {
      sitekey: string;
      theme?: 'light' | 'dark';
      size?: 'normal' | 'compact';
      callback?: (token: string) => void;
      'expired-callback'?: () => void;
      'error-callback'?: () => void;
    }
  ) => number;
  reset: (widgetId?: number) => void;
}

declare global {
  interface Window {
    grecaptcha?: GrecaptchaApi;
    __krRecaptchaOnLoad?: () => void;
  }
}

export interface RecaptchaWidgetHandle {
  reset: () => void;
}

interface RecaptchaWidgetProps {
  theme?: 'light' | 'dark';
  compact?: boolean;
  onTokenChange: (token: string) => void;
  onConfigLoaded?: (config: RecaptchaConfig) => void;
  className?: string;
}

let cachedConfigPromise: Promise<RecaptchaConfig> | null = null;
let recaptchaScriptPromise: Promise<GrecaptchaApi> | null = null;

function fetchSharedRecaptchaConfig(): Promise<RecaptchaConfig> {
  if (!cachedConfigPromise) {
    cachedConfigPromise = api.getRecaptchaConfig().catch(() => {
      cachedConfigPromise = null;
      return { enabled: false, misconfigured: false, siteKey: '' };
    });
  }
  return cachedConfigPromise;
}

function loadRecaptchaScript(): Promise<GrecaptchaApi> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Window is not available'));
  }
  if (window.grecaptcha && typeof window.grecaptcha.render === 'function') {
    return Promise.resolve(window.grecaptcha);
  }
  if (recaptchaScriptPromise) {
    return recaptchaScriptPromise;
  }

  recaptchaScriptPromise = new Promise<GrecaptchaApi>((resolve, reject) => {
    const resolveWhenReady = () => {
      if (!window.grecaptcha) {
        recaptchaScriptPromise = null;
        reject(new Error('Google reCAPTCHA gagal dimuat.'));
        return;
      }
      if (typeof window.grecaptcha.render === 'function') {
        resolve(window.grecaptcha);
        return;
      }
      window.grecaptcha.ready(() => {
        if (window.grecaptcha) {
          resolve(window.grecaptcha);
        } else {
          recaptchaScriptPromise = null;
          reject(new Error('Google reCAPTCHA tidak tersedia.'));
        }
      });
    };

    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-google-recaptcha="v2"]'
    );
    if (existing) {
      existing.addEventListener('load', resolveWhenReady, { once: true });
      existing.addEventListener(
        'error',
        () => {
          recaptchaScriptPromise = null;
          reject(new Error('Gagal memuat skrip Google reCAPTCHA.'));
        },
        { once: true }
      );
      if (window.grecaptcha) {
        resolveWhenReady();
      }
      return;
    }

    window.__krRecaptchaOnLoad = () => {
      delete window.__krRecaptchaOnLoad;
      resolveWhenReady();
    };

    const script = document.createElement('script');
    script.src =
      'https://www.google.com/recaptcha/api.js?onload=__krRecaptchaOnLoad&render=explicit';
    script.async = true;
    script.defer = true;
    script.dataset.googleRecaptcha = 'v2';
    script.onerror = () => {
      delete window.__krRecaptchaOnLoad;
      recaptchaScriptPromise = null;
      reject(new Error('Gagal memuat skrip Google reCAPTCHA.'));
    };
    document.head.appendChild(script);
  });

  return recaptchaScriptPromise;
}

export const RecaptchaWidget = forwardRef<RecaptchaWidgetHandle, RecaptchaWidgetProps>(
  function RecaptchaWidget(
    { theme = 'light', compact = false, onTokenChange, onConfigLoaded, className = '' },
    ref
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const widgetIdRef = useRef<number | null>(null);
    const onTokenChangeRef = useRef(onTokenChange);
    const onConfigLoadedRef = useRef(onConfigLoaded);
    const [config, setConfig] = useState<RecaptchaConfig | null>(null);
    const [loadError, setLoadError] = useState('');

    onTokenChangeRef.current = onTokenChange;
    onConfigLoadedRef.current = onConfigLoaded;

    useImperativeHandle(ref, () => ({
      reset() {
        onTokenChangeRef.current('');
        if (
          widgetIdRef.current !== null &&
          window.grecaptcha &&
          typeof window.grecaptcha.reset === 'function'
        ) {
          try {
            window.grecaptcha.reset(widgetIdRef.current);
          } catch {
            // Ignore reset race condition if widget unmounted
          }
        }
      },
    }));

    useEffect(() => {
      let active = true;
      void fetchSharedRecaptchaConfig().then((cfg) => {
        if (!active) return;
        setConfig(cfg);
        onConfigLoadedRef.current?.(cfg);
      });
      return () => {
        active = false;
      };
    }, []);

    useEffect(() => {
      if (!config?.enabled || !config.siteKey || !containerRef.current) return;
      let cancelled = false;
      const mountHost = containerRef.current;

      // Clear previous widget child node safely before rendering (e.g., on theme change)
      while (mountHost.firstChild) {
        mountHost.removeChild(mountHost.firstChild);
      }
      widgetIdRef.current = null;
      onTokenChangeRef.current('');
      setLoadError('');

      const target = document.createElement('div');
      mountHost.appendChild(target);

      void loadRecaptchaScript()
        .then((grecaptcha) => {
          if (cancelled || !mountHost.contains(target)) return;
          widgetIdRef.current = grecaptcha.render(target, {
            sitekey: config.siteKey,
            theme,
            size: compact ? 'compact' : 'normal',
            callback: (token: string) => {
              if (!cancelled) {
                setLoadError('');
                onTokenChangeRef.current(token);
              }
            },
            'expired-callback': () => {
              if (!cancelled) {
                onTokenChangeRef.current('');
              }
            },
            'error-callback': () => {
              if (!cancelled) {
                onTokenChangeRef.current('');
                setLoadError('Verifikasi Google reCAPTCHA gagal dimuat. Muat ulang halaman.');
              }
            },
          });
        })
        .catch((err) => {
          if (!cancelled) {
            setLoadError(
              err instanceof Error ? err.message : 'Gagal memuat Google reCAPTCHA.'
            );
          }
        });

      return () => {
        cancelled = true;
        widgetIdRef.current = null;
      };
    }, [config?.enabled, config?.siteKey, theme, compact]);

    if (!config) return null;

    if (config.misconfigured) {
      return (
        <p
          className={`rounded-lg border border-amber-300/70 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200 ${className}`}
        >
          Konfigurasi Google reCAPTCHA belum lengkap di server. Pastikan RECAPTCHA_SITE_KEY dan
          RECAPTCHA_SECRET_KEY keduanya sudah diisi.
        </p>
      );
    }

    if (!config.enabled) return null;

    return (
      <div className={className}>
        <div ref={containerRef} className="overflow-x-auto" />
        {loadError && (
          <p className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
            {loadError}
          </p>
        )}
      </div>
    );
  }
);
