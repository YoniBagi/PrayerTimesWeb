import { rainCacheIsFresh } from './rainPaths.ts';

const CACHE_PREFIX = 'sorek.rain.cache.v2:';

export interface RainPathResult {
  status: 'ready' | 'error';
  value: unknown;
  /** True when the network read threw and a previously stored value is shown. */
  fromStaleCache: boolean;
  savedAt: number | null;
}

/** Reads one RTDB node. The caller supplies this so tests can throw per path. */
export type RainFetcher = (path: string) => Promise<unknown>;

interface CacheEntry {
  savedAt: number;
  value: unknown;
}

interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const missingNode = (): RainPathResult => ({
  status: 'ready',
  value: null,
  fromStaleCache: false,
  savedAt: null,
});

export async function loadRainPaths(
  paths: readonly string[],
  force: boolean,
  now: number,
  fetcher: RainFetcher,
): Promise<Record<string, RainPathResult>> {
  const settled = await Promise.allSettled(paths.map(path => loadOne(path, force, now, fetcher)));
  const out: Record<string, RainPathResult> = {};
  settled.forEach((result, index) => {
    const path = paths[index];
    out[path] = result.status === 'fulfilled' ? result.value : missingNode();
  });
  return out;
}

async function loadOne(
  path: string,
  force: boolean,
  now: number,
  fetcher: RainFetcher,
): Promise<RainPathResult> {
  const cached = readCache(path);
  if (!force && cached && rainCacheIsFresh(cached.savedAt, now)) {
    return { status: 'ready', value: cached.value, fromStaleCache: false, savedAt: cached.savedAt };
  }
  try {
    const value = await fetcher(path);
    writeCache(path, value ?? null, now);
    return { status: 'ready', value: value ?? null, fromStaleCache: false, savedAt: now };
  } catch (error) {
    if (cached) {
      return { status: 'ready', value: cached.value, fromStaleCache: true, savedAt: cached.savedAt };
    }
    throw error;
  }
}

/** Earliest successful save. Null stamps from a failed read are ignored. */
export function oldestSavedStamp(savedAts: readonly (number | null)[]): number | null {
  let oldest: number | null = null;
  for (const stamp of savedAts) {
    if (stamp === null) continue;
    if (oldest === null || stamp < oldest) oldest = stamp;
  }
  return oldest;
}

function readCache(path: string): CacheEntry | null {
  const store = browserStore();
  if (!store) return null;
  try {
    const raw = store.getItem(CACHE_PREFIX + path);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry;
    if (!parsed || typeof parsed.savedAt !== 'number') return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCache(path: string, value: unknown, now: number) {
  const store = browserStore();
  if (!store) return;
  try {
    const entry: CacheEntry = { savedAt: now, value };
    store.setItem(CACHE_PREFIX + path, JSON.stringify(entry));
  } catch {
    // A full or private store still shows the response for this visit.
  }
}

function browserStore(): KeyValueStore | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}
