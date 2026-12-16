/** Parsed rain view. Missing fields stay null and are never coerced to 0. */

export interface MonthPoint {
  month: number;
  actualMm: number | null;
  normalMm: number | null;
}

export interface TomorrowHint {
  mm: number | null;
  probPct: number | null;
}

export interface CumulativeSeries {
  /** Day spacing from the series payload. Missing or invalid values fall back to 1. */
  stepDays: number;
  current: (number | null)[];
  last: (number | null)[] | null;
  normal: (number | null)[];
  /** Season-day of the last current point when it is not on a step boundary. */
  currentLastDay: number | null;
}

export interface StationSummary {
  source: string | null;
  lastMeasurementAt: string | null;
  computedAt: string | null;
  status: 'ok' | 'stale' | 'error' | null;
  seasonToDateMm: number | null;
  normalToDateMm: number | null;
  percentOfNormal: number | null;
  seasonNormalMm: number | null;
  lastSeasonToDateMm: number | null;
  remainingToNormalMm: number | null;
  aboveNormalMm: number | null;
  rainDays: number | null;
  last24hMm: number | null;
  last7dMm: number | null;
  last24hCoverage: number | null;
  last24hFrom: string | null;
  recentCollectionStartedAt: string | null;
  dayCutoffLocal: string | null;
  distanceKm: number | null;
  tomorrow: TomorrowHint | null;
  monthly: MonthPoint[] | null;
  cumulative: CumulativeSeries | null;
}

export interface ForecastDay {
  date: string;
  code: number | null;
  mm: number | null;
  prob: number | null;
}

export interface ForecastHour {
  t: string;
  code: number | null;
  mm: number | null;
  prob: number | null;
}

export interface ForecastView {
  fetchedAt: string | null;
  status: string | null;
  daily: ForecastDay[] | null;
  hourly: ForecastHour[] | null;
  total7dMm: number | null;
}

function stepDaysOf(value: unknown): number {
  const parsed = num(value);
  if (parsed === null || parsed < 1) return 1;
  return parsed;
}

function dayIndexOf(value: unknown): number | null {
  const parsed = num(value);
  if (parsed === null || parsed < 0) return null;
  return parsed;
}

function num(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return null;
}

function str(value: unknown): string | null {
  if (typeof value === 'string' && value.trim() !== '') return value;
  return null;
}

function record(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function numList(value: unknown): (number | null)[] | null {
  if (!Array.isArray(value)) return null;
  return value.map(num);
}

function statusOf(value: unknown): StationSummary['status'] {
  if (value === 'ok' || value === 'stale' || value === 'error') return value;
  return null;
}

export function parseStationSummary(value: unknown): StationSummary | null {
  const row = record(value);
  if (!row) return null;
  return {
    source: str(row.source),
    lastMeasurementAt: str(row.lastMeasurementAt),
    computedAt: str(row.computedAt),
    status: statusOf(row.status),
    seasonToDateMm: num(row.seasonToDateMm),
    normalToDateMm: num(row.normalToDateMm),
    percentOfNormal: num(row.percentOfNormal),
    seasonNormalMm: num(row.seasonNormalMm),
    lastSeasonToDateMm: num(row.lastSeasonToDateMm),
    remainingToNormalMm: num(row.remainingToNormalMm),
    aboveNormalMm: num(row.aboveNormalMm),
    rainDays: num(row.rainDays),
    last24hMm: num(row.last24hMm),
    last7dMm: num(row.last7dMm),
    last24hCoverage: num(row.last24hCoverage),
    last24hFrom: str(row.last24hFrom),
    recentCollectionStartedAt: str(row.recentCollectionStartedAt),
    dayCutoffLocal: str(row.dayCutoffLocal),
    distanceKm: num(row.distanceKm),
    tomorrow: parseTomorrow(row.tomorrow),
    monthly: null,
    cumulative: null,
  };
}

function parseTomorrow(value: unknown): TomorrowHint | null {
  const row = record(value);
  if (!row) return null;
  return { mm: num(row.mm), probPct: num(row.probPct) };
}

/** Chart arrays. They are not read from the summary node. */
export function parseSeries(value: unknown): Pick<StationSummary, 'monthly' | 'cumulative'> | null {
  const row = record(value);
  if (!row) return null;
  const monthlyRaw = Array.isArray(row.monthly) ? row.monthly : null;
  const monthly = monthlyRaw
    ? monthlyRaw.flatMap(item => {
        const point = record(item);
        if (!point) return [];
        const month = num(point.month);
        if (month === null) return [];
        return [{ month, actualMm: num(point.actualMm), normalMm: num(point.normalMm) }];
      })
    : null;
  const cumulativeRaw = record(row.cumulative);
  const current = cumulativeRaw ? numList(cumulativeRaw.current) : null;
  const normal = cumulativeRaw ? numList(cumulativeRaw.normal) : null;
  const last = cumulativeRaw ? numList(cumulativeRaw.last) : null;
  const cumulative = current && normal && cumulativeRaw
    ? {
        stepDays: stepDaysOf(cumulativeRaw.stepDays),
        currentLastDay: dayIndexOf(cumulativeRaw.currentLastDay),
        current,
        normal,
        last,
      }
    : null;
  if (!monthly && !cumulative) return { monthly: null, cumulative: null };
  return { monthly: monthly && monthly.length > 0 ? monthly : null, cumulative };
}

export function withSeries(summary: StationSummary | null, seriesValue: unknown): StationSummary | null {
  if (!summary) return null;
  const series = parseSeries(seriesValue);
  return {
    ...summary,
    monthly: series?.monthly ?? null,
    cumulative: series?.cumulative ?? null,
  };
}

export function parseForecast(value: unknown): ForecastView | null {
  const row = record(value);
  if (!row) return null;
  const daily = Array.isArray(row.daily)
    ? row.daily.flatMap(item => {
        const day = record(item);
        const date = day ? str(day.date) : null;
        if (!day || !date) return [];
        return [{ date, code: num(day.code), mm: num(day.mm), prob: num(day.prob) }];
      })
    : null;
  const hourly = Array.isArray(row.hourly)
    ? row.hourly.flatMap(item => {
        const hour = record(item);
        const t = hour ? str(hour.t) : null;
        if (!hour || !t) return [];
        return [{ t, code: num(hour.code), mm: num(hour.mm), prob: num(hour.prob) }];
      })
    : null;
  return {
    fetchedAt: str(row.fetchedAt),
    status: str(row.status),
    daily: daily && daily.length > 0 ? daily : null,
    hourly: hourly && hourly.length > 0 ? hourly : null,
    total7dMm: num(row.total7dMm),
  };
}

/** A station block has something to show. Nulls alone are not a measurement. */
export function hasUsableSummary(station: StationSummary | null): boolean {
  if (!station) return false;
  const scalars = [
    station.seasonToDateMm,
    station.normalToDateMm,
    station.percentOfNormal,
    station.seasonNormalMm,
    station.lastSeasonToDateMm,
    station.remainingToNormalMm,
    station.aboveNormalMm,
    station.rainDays,
    station.last24hMm,
    station.last7dMm,
  ];
  if (scalars.some(value => value !== null)) return true;
  if (station.monthly && station.monthly.length > 0) return true;
  if (station.cumulative && station.cumulative.current.some(value => value !== null)) return true;
  return false;
}

export function forecastFailed(forecast: ForecastView | null): boolean {
  if (!forecast) return true;
  if (forecast.status === 'error') return true;
  const daily = forecast.daily && forecast.daily.length > 0;
  const hourly = forecast.hourly && forecast.hourly.length > 0;
  return !daily && !hourly;
}
