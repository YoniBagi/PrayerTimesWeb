export const DAILY_FIELDS = [
  "source",
  "seasonToDateMm",
  "normalToDateMm",
  "percentOfNormal",
  "lastSeasonToDateMm",
  "remainingToNormalMm",
  "aboveNormalMm",
  "rainDays",
  "last7dMm",
] as const;

export const RECENT_FIELDS = [
  "lastMeasurementAt",
  "last24hMm",
  "last24hCoverage",
  "last24hFrom",
  "recentCollectionStartedAt",
] as const;

export const LOCAL_FIELDS = ["seasonNormalMm", "dayCutoffLocal", "distanceKm", "tomorrow"] as const;

export type DailyField = (typeof DAILY_FIELDS)[number];
export type RecentField = (typeof RECENT_FIELDS)[number];
export type LocalField = (typeof LOCAL_FIELDS)[number];
export type SummaryField = DailyField | RecentField | LocalField | "status" | "computedAt";

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

export interface SummarySnapshot {
  [key: string]: JsonValue | undefined;
}

export interface StationWrite {
  set: Partial<Record<SummaryField, JsonValue>>;
}

export interface SeriesWrite {
  monthly?: JsonValue;
  cumulative?: JsonValue;
}

/**
 * Chart arrays belong on `/rain/series`, not on the summary the home card reads.
 * Monthly bars are unchanged, so a stale summary copy is moved.
 * An older cumulative payload is daily, not weekly, so it is not copied.
 */
export function buildSeriesWrite(input: {
  dailyOk: boolean;
  monthly: JsonValue | undefined;
  cumulative: JsonValue | undefined;
  previous: SummarySnapshot | null;
}): SeriesWrite | null {
  const series: SeriesWrite = {};
  if (input.dailyOk) {
    if (input.monthly !== undefined) series.monthly = input.monthly;
    if (input.cumulative !== undefined) series.cumulative = input.cumulative;
  }
  const previous = input.previous;
  if (previous && series.monthly === undefined && "monthly" in previous) {
    series.monthly = previous.monthly ?? null;
  }
  if (!("monthly" in series) && !("cumulative" in series)) return null;
  return series;
}

export function buildStationWrite(input: {
  previous: SummarySnapshot | null;
  dailyOk: boolean;
  recentOk: boolean;
  status: "ok" | "stale" | "error";
  next: Partial<Record<SummaryField, JsonValue>>;
}): StationWrite {
  const set: Partial<Record<SummaryField, JsonValue>> = { status: input.status };
  copyGroup(set, input.next, input.previous, DAILY_FIELDS, input.dailyOk);
  copyGroup(set, input.next, input.previous, RECENT_FIELDS, input.recentOk);
  copyGroup(set, input.next, input.previous, LOCAL_FIELDS, true);
  if (input.dailyOk || input.recentOk) {
    if ("computedAt" in input.next) set.computedAt = input.next.computedAt ?? null;
  } else if (!input.previous) {
    set.computedAt = null;
  }
  return { set };
}

function copyGroup(
  set: Partial<Record<SummaryField, JsonValue>>,
  next: Partial<Record<SummaryField, JsonValue>>,
  previous: SummarySnapshot | null,
  fields: readonly SummaryField[],
  sourceOk: boolean,
): void {
  for (const field of fields) {
    if (sourceOk) {
      if (field in next) set[field] = next[field] ?? null;
      continue;
    }
    if (previous == null) set[field] = null;
  }
}

export interface ForecastSnapshot {
  fetchedAt?: string | null;
  status?: string | null;
  daily?: JsonValue;
  hourly?: JsonValue;
  total7dMm?: number | null;
}

export function buildForecastWrite(input: {
  previous: ForecastSnapshot | null;
  ok: boolean;
  next: ForecastSnapshot;
}): { set: ForecastSnapshot } {
  if (input.ok) {
    return {
      set: {
        fetchedAt: input.next.fetchedAt ?? null,
        status: "ok",
        daily: input.next.daily ?? null,
        hourly: input.next.hourly ?? null,
        total7dMm: input.next.total7dMm ?? null,
      },
    };
  }
  if (input.previous && input.previous.fetchedAt) {
    return { set: { status: "error" } };
  }
  return {
    set: {
      status: "error",
      fetchedAt: null,
      daily: null,
      hourly: null,
      total7dMm: null,
    },
  };
}
