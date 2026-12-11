const CACHE_PREFIX = 'katharealm_fe_cache_v1:';
const CACHE_META_KEY = 'katharealm_fe_cache_version_v1';
const DEFAULT_TTL_MS = 5 * 60 * 1000; // 5 minutes
const MAX_MEMORY_ENTRIES = 120;

interface CacheEnvelope<T> {
  data: T;
  version: number;
  expiresAt: number;
}

const memoryCache = new Map<string, CacheEnvelope<unknown>>();
let knownServerCacheVersion = 1;

try {
  const saved = localStorage.getItem(CACHE_META_KEY);
  const parsed = saved ? Number.parseInt(saved, 10) : 1;
  if (!Number.isNaN(parsed) && parsed > 0) {
    knownServerCacheVersion = parsed;
  }
} catch {
  // Ignore storage restrictions
}

export function getKnownServerCacheVersion(): number {
  return knownServerCacheVersion;
}

export function syncServerCacheVersion(nextVersion: number): boolean {
  if (!Number.isFinite(nextVersion) || nextVersion <= 0) return false;
  if (nextVersion !== knownServerCacheVersion) {
    knownServerCacheVersion = nextVersion;
    clearFrontendCache(false);
    try {
      localStorage.setItem(CACHE_META_KEY, String(nextVersion));
    } catch {
      // Ignore storage restrictions
    }
    return true;
  }
  return false;
}

export function getCachedEntry<T>(key: string): T | null {
  const now = Date.now();
  const mem = memoryCache.get(key);
  if (mem) {
    if (mem.version === knownServerCacheVersion && mem.expiresAt > now) {
      return mem.data as T;
    }
    memoryCache.delete(key);
  }

  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEnvelope<T>;
    if (
      parsed &&
      parsed.version === knownServerCacheVersion &&
      typeof parsed.expiresAt === 'number' &&
      parsed.expiresAt > now
    ) {
      memoryCache.set(key, parsed);
      return parsed.data;
    }
    localStorage.removeItem(`${CACHE_PREFIX}${key}`);
  } catch {
    // Ignore invalid JSON or storage error
  }
  return null;
}

export function setCachedEntry<T>(
  key: string,
  data: T,
  ttlMs = DEFAULT_TTL_MS
): void {
  const envelope: CacheEnvelope<T> = {
    data,
    version: knownServerCacheVersion,
    expiresAt: Date.now() + ttlMs,
  };

  if (memoryCache.size >= MAX_MEMORY_ENTRIES) {
    const firstKey = memoryCache.keys().next().value;
    if (firstKey) memoryCache.delete(firstKey);
  }
  memoryCache.set(key, envelope);

  try {
    const serialized = JSON.stringify(envelope);
    if (serialized.length <= 220_000) {
      localStorage.setItem(`${CACHE_PREFIX}${key}`, serialized);
    }
  } catch {
    // Ignore storage quota exceeded
  }
}

export function clearFrontendCache(keepVersionKey = true): number {
  const memCount = memoryCache.size;
  memoryCache.clear();
  let storageCleared = 0;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(CACHE_PREFIX)) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      localStorage.removeItem(k);
      storageCleared++;
    }
    if (!keepVersionKey) {
      localStorage.setItem(CACHE_META_KEY, String(knownServerCacheVersion));
    }
  } catch {
    // Ignore storage error
  }
  return Math.max(memCount, storageCleared);
}
