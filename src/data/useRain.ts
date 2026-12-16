import { useCallback, useEffect, useRef, useState } from 'react';
import { isStale } from '../logic/rainFormat';
import { buildPreview } from '../rain/preview';
import { oldestSavedStamp } from './rainLoad';
import { loadRainPaths, type RainPathResult } from './rainFetch';
import {
  forecastFailed,
  hasUsableSummary,
  parseForecast,
  parseStationSummary,
  withSeries,
  type ForecastView,
  type StationSummary,
} from './rain';
import {
  HOME_RAIN_READS,
  PAGE_RAIN_READS,
  RAIN_FORECAST,
  RAIN_SERIES_PRIMARY,
  RAIN_SUMMARY_COMPARE,
  RAIN_SUMMARY_PRIMARY,
  rainCacheIsFresh,
} from './rainPaths';

interface RainBase {
  status: 'loading' | 'ready' | 'unavailable';
  primary: StationSummary | null;
  stale: boolean;
  savedNotice: boolean;
  measuredAt: string | null;
  computedAt: string | null;
  savedAt: string | null;
  now: Date;
  reload: () => void;
}

export interface RainHomeModel extends RainBase {}

export interface RainPageModel extends RainBase {
  compare: StationSummary | null;
  forecast: ForecastView | null;
  forecastPending: boolean;
  forecastDown: boolean;
}

export function useRainHome(): RainHomeModel {
  const loaded = useRainLoad(HOME_RAIN_READS);
  const primary = parseStationSummary(valueOf(loaded.results, RAIN_SUMMARY_PRIMARY));
  return present(loaded, primary);
}

export function useRainPage(): RainPageModel {
  const loaded = useRainLoad(PAGE_RAIN_READS);
  const primary = withSeries(
    parseStationSummary(valueOf(loaded.results, RAIN_SUMMARY_PRIMARY)),
    valueOf(loaded.results, RAIN_SERIES_PRIMARY),
  );
  const compare = parseStationSummary(valueOf(loaded.results, RAIN_SUMMARY_COMPARE));
  const forecast = parseForecast(valueOf(loaded.results, RAIN_FORECAST));
  const forecastPending = loaded.status === 'loading' && !loaded.results[RAIN_FORECAST];
  const forecastResult = loaded.results[RAIN_FORECAST];
  const forecastDown = loaded.status !== 'loading'
    && (forecastResult?.status === 'error' || forecastFailed(forecast));
  return {
    ...present(loaded, primary),
    compare,
    forecast,
    forecastPending,
    forecastDown,
  };
}

interface LoadState {
  status: 'loading' | 'ready' | 'unavailable';
  results: Record<string, RainPathResult>;
  savedNotice: boolean;
  savedAt: string | null;
  now: Date;
  reload: () => void;
}

function useRainLoad(paths: readonly string[]): LoadState {
  const previewKind = import.meta.env.DEV
    ? new URLSearchParams(window.location.search).get('rainPreview')
    : null;
  const [now, setNow] = useState(() => new Date());
  const [status, setStatus] = useState<LoadState['status']>('loading');
  const [results, setResults] = useState<Record<string, RainPathResult>>({});
  const [savedNotice, setSavedNotice] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const oldestSavedAt = useRef(0);
  const generation = useRef(0);
  const pathsKey = paths.join('|');

  const run = useCallback(async (force: boolean, token: number) => {
    if (previewKind) {
      const preview = buildPreview(previewKind, new Date());
      if (!preview || generation.current !== token) return;
      const next = previewResults(preview, paths);
      setResults(next);
      setSavedNotice(false);
      setSavedAt(null);
      setStatus(hasUsableSummary(parseStationSummary(next[RAIN_SUMMARY_PRIMARY]?.value)) ? 'ready' : 'unavailable');
      oldestSavedAt.current = Date.now();
      return;
    }
    const loaded = await loadRainPaths(paths, force);
    if (generation.current !== token) return;
    const primary = loaded[RAIN_SUMMARY_PRIMARY];
    const stale = primary?.fromStaleCache === true;
    const oldest = oldestSavedStamp(paths.map(path => loaded[path]?.savedAt ?? null));
    setResults(loaded);
    setSavedNotice(stale);
    setSavedAt(stale ? new Date().toISOString() : null);
    setStatus(hasUsableSummary(parseStationSummary(primary?.value)) ? 'ready' : 'unavailable');
    oldestSavedAt.current = oldest ?? Date.now();
  }, [pathsKey, previewKind, paths]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const token = generation.current + 1;
    generation.current = token;
    void run(false, token);
    const onFocus = () => {
      if (document.visibilityState === 'hidden') return;
      if (rainCacheIsFresh(oldestSavedAt.current, Date.now())) return;
      void run(false, generation.current);
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      generation.current += 1;
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [run]);

  return {
    status,
    results,
    savedNotice,
    savedAt,
    now,
    reload: () => { void run(true, generation.current); },
  };
}

function present(loaded: LoadState, primary: StationSummary | null): RainBase {
  const measuredAt = primary?.lastMeasurementAt ?? primary?.computedAt ?? null;
  const computedAt = primary?.computedAt ?? null;
  const dataError = primary?.status === 'error' && hasUsableSummary(primary);
  return {
    status: loaded.status,
    primary,
    stale: loaded.status === 'ready' && measuredAt !== null && isStale(measuredAt, loaded.now.toISOString()),
    savedNotice: loaded.status === 'ready' && (loaded.savedNotice || dataError),
    measuredAt,
    computedAt,
    savedAt: loaded.savedAt ?? computedAt,
    now: loaded.now,
    reload: loaded.reload,
  };
}

function valueOf(results: Record<string, RainPathResult>, path: string): unknown {
  const row = results[path];
  if (!row || row.status === 'error') return null;
  return row.value;
}

function previewResults(
  preview: NonNullable<ReturnType<typeof buildPreview>>,
  paths: readonly string[],
): Record<string, RainPathResult> {
  const byPath: Record<string, unknown> = {
    [RAIN_SUMMARY_PRIMARY]: preview.summary121,
    [RAIN_SUMMARY_COMPARE]: preview.summary74,
    [RAIN_SERIES_PRIMARY]: preview.series121,
    [RAIN_FORECAST]: preview.forecast,
  };
  const out: Record<string, RainPathResult> = {};
  for (const path of paths) {
    out[path] = { status: 'ready', value: byPath[path] ?? null, fromStaleCache: false, savedAt: Date.now() };
  }
  return out;
}
