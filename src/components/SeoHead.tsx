import { useEffect } from 'react';
import type { SiteLanguage, SiteSettings } from '../types';

interface SeoHeadProps {
  settings: SiteSettings;
  language: SiteLanguage;
  pageTitle?: string;
  description?: string;
  ogImage?: string;
  structuredData?: Record<string, unknown>;
}

function upsertMeta(attr: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!content) {
    if (el) el.remove();
    return;
  }
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonical(href: string) {
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

function upsertFavicon(href: string) {
  const rels = ['icon', 'shortcut icon'] as const;
  for (const rel of rels) {
    let link = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
    if (!href) {
      if (link) link.remove();
      continue;
    }
    if (!link) {
      link = document.createElement('link');
      link.setAttribute('rel', rel);
      document.head.appendChild(link);
    }
    link.setAttribute('href', href);
  }
}

export function SeoHead({
  settings,
  language,
  pageTitle,
  description,
  ogImage,
  structuredData,
}: SeoHeadProps) {
  useEffect(() => {
    document.documentElement.lang = language;

    const fullTitle = pageTitle
      ? `${pageTitle} – ${settings.siteTitle}`
      : `${settings.siteTitle} – ${settings.tagline}`;
    document.title = fullTitle;

    const desc = (description || settings.metaDescription).slice(0, 160);
    const canonicalUrl = `${window.location.origin}${window.location.pathname}`;

    upsertCanonical(canonicalUrl);
    upsertMeta('name', 'description', desc);
    upsertMeta('name', 'robots', 'index, follow');

    // OpenGraph
    upsertMeta('property', 'og:type', 'website');
    upsertMeta('property', 'og:site_name', settings.siteTitle);
    upsertMeta('property', 'og:title', fullTitle);
    upsertMeta('property', 'og:description', desc);
    upsertMeta('property', 'og:url', canonicalUrl);
    if (ogImage) {
      const absoluteImg = ogImage.startsWith('http')
        ? ogImage
        : `${window.location.origin}${ogImage}`;
      upsertMeta('property', 'og:image', absoluteImg);
    }

    // Twitter Cards
    upsertMeta('name', 'twitter:card', 'summary_large_image');
    upsertMeta('name', 'twitter:title', fullTitle);
    upsertMeta('name', 'twitter:description', desc);

    upsertFavicon((settings.faviconUrl || '').trim());

    // Search Engine Verification Meta Tags
    upsertMeta('name', 'google-site-verification', settings.googleVerification.trim());
    upsertMeta('name', 'msvalidate.01', settings.bingVerification.trim());
    upsertMeta('name', 'yandex-verification', settings.yandexVerification.trim());

    // Schema.org JSON-LD
    const scriptId = 'katharealm-jsonld';
    let script = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement('script');
      script.id = scriptId;
      script.type = 'application/ld+json';
      document.head.appendChild(script);
    }

    const defaultSchema = {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: settings.siteTitle,
      description: desc,
      url: window.location.origin,
      inLanguage: language === 'id' ? 'id-ID' : 'en-US',
      potentialAction: {
        '@type': 'SearchAction',
        target: `${window.location.origin}/directory?q={search_term_string}`,
        'query-input': 'required name=search_term_string',
      },
    };

    script.textContent = JSON.stringify(structuredData || defaultSchema);
  }, [settings, language, pageTitle, description, ogImage, structuredData]);

  return null;
}
