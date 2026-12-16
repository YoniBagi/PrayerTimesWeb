import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadRainPaths, oldestSavedStamp, type RainFetcher } from '../src/data/rainLoad.ts';
import {
  forecastFailed,
  hasUsableSummary,
  parseForecast,
  parseStationSummary,
  withSeries,
} from '../src/data/rain.ts';
import { RAIN_FORECAST, RAIN_SERIES_PRIMARY, RAIN_SUMMARY_COMPARE, RAIN_SUMMARY_PRIMARY } from '../src/data/rainPaths.ts';

test('a thrown forecast read stays missing and leaves the station series', async () => {
  const fetcher = throwingFetcher(RAIN_FORECAST);
  const loaded = await loadRainPaths(
    [RAIN_SUMMARY_PRIMARY, RAIN_SERIES_PRIMARY, RAIN_FORECAST],
    true,
    1_700_000_000_000,
    fetcher,
  );
  const primary = withSeries(
    parseStationSummary(loaded[RAIN_SUMMARY_PRIMARY].value),
    loaded[RAIN_SERIES_PRIMARY].value,
  );
  assert.equal(loaded[RAIN_FORECAST].status, 'ready');
  assert.equal(loaded[RAIN_FORECAST].value, null);
  assert.equal(forecastFailed(parseForecast(loaded[RAIN_FORECAST].value)), true);
  assert.equal(hasUsableSummary(primary), true);
  assert.equal(primary?.seasonToDateMm, 12.5);
  assert.deepEqual(primary?.cumulative?.current, [4]);
});

test('a thrown compare-station read stays missing and leaves station 121', async () => {
  const loaded = await loadRainPaths(
    [RAIN_SUMMARY_PRIMARY, RAIN_SUMMARY_COMPARE],
    true,
    1_700_000_000_000,
    throwingFetcher(RAIN_SUMMARY_COMPARE),
  );
  const primary = parseStationSummary(loaded[RAIN_SUMMARY_PRIMARY].value);
  const compare = parseStationSummary(loaded[RAIN_SUMMARY_COMPARE].value);
  assert.equal(loaded[RAIN_SUMMARY_COMPARE].value, null);
  assert.equal(compare, null);
  assert.equal(hasUsableSummary(primary), true);
  assert.equal(primary?.seasonToDateMm, 12.5);
});

test('a thrown read keeps an expired cache and marks it stale', async () => {
  const memory = new Map<string, string>();
  const previous = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => {
      memory.set(key, value);
    },
    removeItem: (key: string) => {
      memory.delete(key);
    },
    clear: () => {
      memory.clear();
    },
    key: (index: number) => [...memory.keys()][index] ?? null,
    get length() {
      return memory.size;
    },
  };
  try {
    const savedAt = 1_700_000_000_000;
    await loadRainPaths([RAIN_SUMMARY_PRIMARY], true, savedAt, async () => ({ seasonToDateMm: 9 }));
    const later = savedAt + 11 * 60 * 1000;
    const loaded = await loadRainPaths(
      [RAIN_SUMMARY_PRIMARY],
      true,
      later,
      async () => {
        throw new Error('offline');
      },
    );
    assert.equal(loaded[RAIN_SUMMARY_PRIMARY].fromStaleCache, true);
    assert.equal(loaded[RAIN_SUMMARY_PRIMARY].savedAt, savedAt);
    assert.equal((loaded[RAIN_SUMMARY_PRIMARY].value as { seasonToDateMm: number }).seasonToDateMm, 9);
  } finally {
    if (previous === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      globalThis.localStorage = previous;
    }
  }
});

test('focus refresh ignores null savedAt from a failed read', () => {
  const now = 5_000_000;
  assert.equal(oldestSavedStamp([now, null, now + 1000]), now);
  assert.equal(oldestSavedStamp([null, null]), null);
});

test('path reads start together', async () => {
  let started = 0;
  let release: () => void = () => {};
  const gate = new Promise<void>(resolve => {
    release = resolve;
  });
  const fetcher: RainFetcher = async path => {
    started += 1;
    await gate;
    if (path === RAIN_FORECAST) throw new Error('forecast down');
    return { seasonToDateMm: 1 };
  };
  const pending = loadRainPaths(
    [RAIN_SUMMARY_PRIMARY, RAIN_FORECAST],
    true,
    1_700_000_000_000,
    fetcher,
  );
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(started, 2);
  release();
  const loaded = await pending;
  assert.equal(loaded[RAIN_SUMMARY_PRIMARY].value && (loaded[RAIN_SUMMARY_PRIMARY].value as { seasonToDateMm: number }).seasonToDateMm, 1);
  assert.equal(loaded[RAIN_FORECAST].value, null);
});

function throwingFetcher(failPath: string): RainFetcher {
  return async path => {
    if (path === failPath) throw new Error(`read failed: ${path}`);
    if (path === RAIN_SUMMARY_PRIMARY) return { seasonToDateMm: 12.5, status: 'ok' };
    if (path === RAIN_SERIES_PRIMARY) {
      return { cumulative: { stepDays: 1, current: [4], normal: [5], last: [1] } };
    }
    return { seasonToDateMm: 3 };
  };
}
