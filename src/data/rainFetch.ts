import { get, ref } from 'firebase/database';
import { db } from '../firebase';
import { rainCacheIsFresh } from './rainPaths';

const CACHE_PREFIX = 'sorek.rain.cache.v2:';

export interface RainPathResult {
  status: 'ready' | 'error';
  value: unknown;
  /** Network failed and an older cache entry was shown. */
  fromStaleCache: boolean;
  /** When this value was stored. Null when the read failed and nothing was cached. */
  savedAt: number | null;
}

interface CacheEntry {
  savedAt: number;
  value: unknown;
}

export async function loadRainPaths(
  paths: readonly string[],
  force: boolean,
  now = Date.now(),
): Promise<Record<string, RainPathResult>> {
  const out: Record<string, RainPathResult> = {};
  await Promise.all(paths.map(async path => {
    out[path] = await loadOne(path, force, now);
  }));
  return out;
}

async function loadOne(path: string, force: boolean, now: number): Promise<RainPathResult> {
  const cached = readCache(path);
  if (!force && cached && rainCacheIsFresh(cached.savedAt, now)) {
    return { status: 'ready', value: cached.value, fromStaleCache: false, savedAt: cached.savedAt };
  }
  try {
    const snap = await get(ref(db, path));
    const value = snap.val();
    writeCache(path, value, now);
    return { status: 'ready', value, fromStaleCache: false, savedAt: now };
  } catch {
    if (cached) return { status: 'ready', value: cached.value, fromStaleCache: true, savedAt: cached.savedAt };
    return { status: 'error', value: null, fromStaleCache: false, savedAt: null };
  }
}

function readCache(path: string): CacheEntry | null {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + path);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry;
    if (!parsed || typeof parsed.savedAt !== 'number') return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCache(path: string, value: unknown, now: number) {
  try {
    const entry: CacheEntry = { savedAt: now, value };
    localStorage.setItem(CACHE_PREFIX + path, JSON.stringify(entry));
  } catch {
    // A full or private store still shows the response for this visit.
  }
}
