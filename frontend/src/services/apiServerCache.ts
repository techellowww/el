/**
 * In-memory server-side cache, used only for agency branding (read on every page, rarely changed).
 * Do not cache record lists here: each serverless instance has its own copy, so a change made through
 * another instance or route would keep showing old data. The browser cache (lib/apiCache.ts) covers those.
 */

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

const serverCache = new Map<string, CacheEntry<any>>();

export function getServerCache<T>(key: string): T | null {
  const entry = serverCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    serverCache.delete(key);
    return null;
  }
  return entry.data;
}

export function setServerCache<T>(key: string, data: T, ttlMs: number = 15000): void {
  serverCache.set(key, {
    data,
    expiresAt: Date.now() + ttlMs,
  });
}

export function invalidateServerCache(pattern: string): void {
  for (const key of serverCache.keys()) {
    if (key.includes(pattern)) {
      serverCache.delete(key);
    }
  }
}
