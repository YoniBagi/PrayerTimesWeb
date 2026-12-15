import { get, ref } from 'firebase/database';
import { db } from '../firebase';
import { loadRainPaths as loadPaths, type RainFetcher, type RainPathResult } from './rainLoad';

export type { RainFetcher, RainPathResult };

async function readFirebasePath(path: string): Promise<unknown> {
  const snap = await get(ref(db, path));
  return snap.val();
}

export function loadRainPaths(
  paths: readonly string[],
  force: boolean,
  now = Date.now(),
  fetcher: RainFetcher = readFirebasePath,
): Promise<Record<string, RainPathResult>> {
  return loadPaths(paths, force, now, fetcher);
}
