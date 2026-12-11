import { useEffect, useRef } from 'react';

interface ScriptMountProps {
  code: string;
  className?: string;
}

const ALLOWED_EMBED_TAGS = new Set([
  'script',
  'ins',
  'div',
  'span',
  'iframe',
  'noscript',
  'a',
  'img',
  'p',
]);

function normalizeExternalUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('//')) {
    return `https:${trimmed}`;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function copySafeAttributes(source: Element, target: HTMLElement): void {
  const tagName = source.tagName.toLowerCase();
  for (const attr of Array.from(source.attributes)) {
    const name = attr.name.toLowerCase();
    // Strip inline DOM event handlers (e.g., onload, onerror, onclick)
    if (name.startsWith('on')) continue;

    if (name === 'src' || name === 'href') {
      const safeUrl = normalizeExternalUrl(attr.value);
      if (safeUrl) {
        target.setAttribute(attr.name, safeUrl);
      }
      continue;
    }

    if (tagName === 'iframe' && name === 'sandbox') {
      target.setAttribute('sandbox', attr.value);
      continue;
    }

    target.setAttribute(attr.name, attr.value);
  }
}

function buildSanitizedNode(node: Node): Node | null {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent || '';
    if (!text.trim()) return null;
    return document.createTextNode(text);
  }

  if (node.nodeType !== Node.ELEMENT_NODE) {
    return null;
  }

  const el = node as Element;
  const tag = el.tagName.toLowerCase();
  if (!ALLOWED_EMBED_TAGS.has(tag)) {
    return null;
  }

  if (tag === 'script') {
    const srcAttr = el.getAttribute('src');
    const inlineCode = el.textContent || '';
    if (srcAttr) {
      const safeSrc = normalizeExternalUrl(srcAttr);
      if (!safeSrc) return null;
    } else if (!inlineCode.trim()) {
      return null;
    }

    const scriptEl = document.createElement('script');
    copySafeAttributes(el, scriptEl);
    if (inlineCode) {
      scriptEl.textContent = inlineCode;
    }
    return scriptEl;
  }

  if (tag === 'iframe') {
    const srcAttr = el.getAttribute('src');
    if (!srcAttr || !normalizeExternalUrl(srcAttr)) {
      return null;
    }
    const iframeEl = document.createElement('iframe');
    copySafeAttributes(el, iframeEl);
    iframeEl.setAttribute('loading', 'lazy');
    return iframeEl;
  }

  const containerEl = document.createElement(tag);
  copySafeAttributes(el, containerEl);
  for (const child of Array.from(el.childNodes)) {
    const sanitizedChild = buildSanitizedNode(child);
    if (sanitizedChild) {
      containerEl.appendChild(sanitizedChild);
    }
  }
  return containerEl;
}

export function ScriptMount({ code, className = '' }: ScriptMountProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    while (host.firstChild) {
      host.removeChild(host.firstChild);
    }

    const trimmed = code.trim();
    if (!trimmed) return;

    const parser = new DOMParser();
    const doc = parser.parseFromString(trimmed, 'text/html');

    const headNodes = Array.from(doc.head.childNodes).filter(
      (n) => n.nodeType === Node.ELEMENT_NODE && (n as Element).tagName.toLowerCase() === 'script'
    );
    const bodyNodes = Array.from(doc.body.childNodes);

    for (const rawNode of [...headNodes, ...bodyNodes]) {
      const safeNode = buildSanitizedNode(rawNode);
      if (safeNode) {
        host.appendChild(safeNode);
      }
    }

    return () => {
      while (host.firstChild) {
        host.removeChild(host.firstChild);
      }
    };
  }, [code]);

  if (!code.trim()) return null;

  return <div ref={hostRef} className={className} />;
}
