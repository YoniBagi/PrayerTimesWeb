import { addDays, lastSeasonCompareDate } from "./time.ts";

export function tenthsToMm(tenths: number): number {
  return tenths / 10;
}

export function isRainDayTenths(rdTenths: number): boolean {
  return rdTenths >= 10;
}

export function countRainDaysTenths(values: readonly number[]): number {
  return values.filter((value) => isRainDayTenths(value)).length;
}

export function fromSiteTenths(input: { rd: number; RA: number }): {
  dayMm: number;
  seasonToDateMm: number;
} {
  return {
    dayMm: tenthsToMm(input.rd),
    seasonToDateMm: tenthsToMm(input.RA),
  };
}

/** RA, AP and RPP are stored as IMS published them, after unit conversion only. */
export function passthroughIms(input: { RA: number; AP: number; RPP: number }): {
  seasonToDateMm: number;
  normalToDateMm: number;
  pctOfNormalToDate: number;
} {
  return {
    seasonToDateMm: input.RA,
    normalToDateMm: input.AP,
    pctOfNormalToDate: input.RPP,
  };
}

export function remainingAndAbove(
  seasonNormalMm: number,
  seasonToDateMm: number,
): { remainingToNormalMm: number; aboveNormalMm: number } {
  const deltaTenths = Math.round(seasonToDateMm * 10) - Math.round(seasonNormalMm * 10);
  return {
    remainingToNormalMm: deltaTenths < 0 ? -deltaTenths / 10 : 0,
    aboveNormalMm: deltaTenths > 0 ? deltaTenths / 10 : 0,
  };
}

/**
 * Sum of the seven calendar days before `today`.
 * A missing day is null, never zero.
 */
export function sumLast7dMm(
  rdTenthsByDate: Record<string, number>,
  today: string,
): number | null {
  let sum = 0;
  for (let offset = 1; offset <= 7; offset += 1) {
    const date = addDays(today, -offset);
    if (!(date in rdTenthsByDate)) return null;
    sum += rdTenthsByDate[date];
  }
  return sum / 10;
}

/** Rolling window (last-24h, last]. The opening instant is excluded. */
export function sumRolling24h(
  readings: readonly (readonly [string, number])[],
  lastMeasurementAt: string,
): number | null {
  if (readings.length === 0) return null;
  const end = Date.parse(lastMeasurementAt);
  const start = end - 24 * 60 * 60 * 1000;
  let sum = 0;
  let included = false;
  for (const [at, mm] of readings) {
    const time = Date.parse(at);
    if (time > start && time <= end) {
      sum += mm;
      included = true;
    }
  }
  if (!included) return null;
  return Math.round(sum * 10) / 10;
}

/** Samples older than this are dropped from raw10 and from the 24h window. */
export const RAW10_KEEP_MS = 26 * 60 * 60 * 1000;

const MINUTE_MS = 60 * 1000;

export interface MergedRawSample {
  epochMinute: number;
  at: string;
  mm: number;
}

/**
 * One sample per epoch minute. A current sample replaces a stored sample on
 * the same minute. Samples whose minute starts more than 26h before now are
 * listed for deletion and left out of the merged window.
 */
export function mergeRaw10Samples(input: {
  stored: Readonly<Record<string, number>>;
  current: readonly { at: string; mm: number }[];
  nowMs: number;
  keepMs?: number;
}): { samples: MergedRawSample[]; prunedEpochs: string[]; currentWrite: Record<string, number> } {
  const keepMs = input.keepMs ?? RAW10_KEEP_MS;
  const cutoffEpoch = Math.floor((input.nowMs - keepMs) / MINUTE_MS);
  const byEpoch = new Map<number, MergedRawSample>();
  const prunedEpochs: string[] = [];

  for (const [key, mm] of Object.entries(input.stored)) {
    const epoch = Number(key);
    if (!Number.isFinite(epoch) || typeof mm !== "number" || !Number.isFinite(mm)) continue;
    if (epoch < cutoffEpoch) {
      prunedEpochs.push(key);
      continue;
    }
    byEpoch.set(epoch, {
      epochMinute: epoch,
      at: new Date(epoch * MINUTE_MS).toISOString(),
      mm,
    });
  }

  const currentWrite: Record<string, number> = {};
  for (const reading of input.current) {
    const atMs = Date.parse(reading.at);
    if (!Number.isFinite(atMs) || !Number.isFinite(reading.mm)) continue;
    const epoch = Math.floor(atMs / MINUTE_MS);
    if (epoch < cutoffEpoch) continue;
    byEpoch.set(epoch, { epochMinute: epoch, at: reading.at, mm: reading.mm });
    currentWrite[String(epoch)] = reading.mm;
  }

  const samples = [...byEpoch.values()].sort((a, b) => a.epochMinute - b.epochMinute);
  return { samples, prunedEpochs, currentWrite };
}

/**
 * ISO time of the earliest sample inside (windowEnd-24h, windowEnd].
 * Null when the window has no sample.
 */
export function last24hFrom(
  readings: readonly (readonly [string, number])[],
  windowEnd: string,
): string | null {
  const end = Date.parse(windowEnd);
  if (!Number.isFinite(end)) return null;
  const start = end - 24 * 60 * 60 * 1000;
  let earliestMs = Number.POSITIVE_INFINITY;
  let earliestAt: string | null = null;
  for (const [at] of readings) {
    const time = Date.parse(at);
    if (!Number.isFinite(time) || time <= start || time > end) continue;
    if (time < earliestMs) {
      earliestMs = time;
      earliestAt = at;
    }
  }
  return earliestAt;
}

/** Share of the 144 ten-minute slots in the 24h window that have a sample. */
export function last24hCoverageRatio(
  readings: readonly (readonly [string, number])[],
  lastMeasurementAt: string,
): number {
  const end = Date.parse(lastMeasurementAt);
  const start = end - 24 * 60 * 60 * 1000;
  const slotMs = 10 * 60 * 1000;
  const present = new Set<number>();
  for (const [at] of readings) {
    const time = Date.parse(at);
    if (time > start && time <= end) present.add(Math.floor(time / slotMs));
  }
  return Math.round((present.size / 144) * 1000) / 1000;
}

export function coverageLabel(ratio: number | null): "partial" | "full" | null {
  if (ratio === null) return null;
  return ratio < 0.9 ? "partial" : "full";
}

export function emptyStationSummary(): {
  seasonToDateMm: null;
  pctOfNormalToDate: null;
  rainDays: null;
} {
  return { seasonToDateMm: null, pctOfNormalToDate: null, rainDays: null };
}

export interface DailyPoint {
  date: string;
  rd: number | null;
  ra: number | null;
  ap: number | null;
  rpp: number | null;
  rps: number | null;
}

export function countRainDays(points: readonly DailyPoint[]): number | null {
  const values = points.filter((point) => point.rd !== null).map((point) => point.rd as number);
  if (points.length === 0) return null;
  return values.filter((mm) => mm >= 1).length;
}

export function last7PublishedMm(points: readonly DailyPoint[], partialLabel: string): number | null {
  const dates = points
    .filter((point) => point.date < partialLabel && point.rd !== null)
    .map((point) => point.date)
    .sort();
  const last = dates.slice(-7);
  if (last.length === 0) return null;
  for (let index = 1; index < last.length; index += 1) {
    if (addDays(last[index - 1], 1) !== last[index]) return null;
  }
  const byDate = new Map(points.map((point) => [point.date, point.rd]));
  let sum = 0;
  for (const date of last) {
    const rd = byDate.get(date);
    if (rd === null || rd === undefined) return null;
    sum += rd;
  }
  return Math.round(sum * 10) / 10;
}

export function latestPoint(points: readonly DailyPoint[]): DailyPoint | null {
  if (points.length === 0) return null;
  return [...points].sort((a, b) => (a.date < b.date ? 1 : -1))[0];
}

export function monthlyActual(
  points: readonly DailyPoint[],
): { month: number; actualMm: number }[] {
  const totals = new Map<number, number>();
  for (const point of points) {
    if (point.rd === null) continue;
    const month = Number(point.date.slice(5, 7));
    totals.set(month, (totals.get(month) ?? 0) + point.rd);
  }
  const seasonOrder = [8, 9, 10, 11, 12, 1, 2, 3, 4, 5, 6, 7];
  const present = new Set(points.map((point) => Number(point.date.slice(5, 7))));
  const started = seasonOrder.filter((month) => present.has(month));
  return started.map((month) => ({
    month,
    actualMm: Math.round((totals.get(month) ?? 0) * 10) / 10,
  }));
}

export const CUMULATIVE_STEP_DAYS = 7;

/**
 * Sample a daily cumulative series at day 0, 7, 14, ... since 1 August.
 * `includePartialTail` appends the latest day when it is not already on a boundary.
 * `lastDay` is that latest day index.
 */
export function weeklyCumulative(
  daily: readonly number[],
  includePartialTail: boolean,
): { points: number[]; lastDay: number } | null {
  if (daily.length === 0) return null;
  const lastDay = daily.length - 1;
  const points: number[] = [];
  for (let day = 0; day <= lastDay; day += CUMULATIVE_STEP_DAYS) points.push(daily[day]);
  if (includePartialTail && lastDay % CUMULATIVE_STEP_DAYS !== 0) points.push(daily[lastDay]);
  return { points, lastDay };
}

/** Climatological cumulative for every day from 1 August through 31 July, before weekly sampling. */
export function fullSeasonNormalDaily(seasonStart: string, months: Record<number, number>): number[] {
  const endYear = Number(seasonStart.slice(0, 4)) + 1;
  const end = `${endYear}-07-31`;
  const daily: number[] = [];
  let running = 0;
  let cursor = seasonStart;
  let guard = 0;
  while (cursor <= end && guard < 400) {
    const month = Number(cursor.slice(5, 7));
    const year = Number(cursor.slice(0, 4));
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const monthMm = months[month];
    if (typeof monthMm !== "number") throw new Error(`missing normal for month ${month}`);
    running += monthMm / daysInMonth;
    daily.push(running);
    cursor = addDays(cursor, 1);
    guard += 1;
  }
  return daily;
}

export function denseSeasonMm(
  start: string,
  end: string,
  byDate: Record<string, number>,
): number[] | null {
  const daily: number[] = [];
  let cursor = start;
  let guard = 0;
  while (cursor <= end && guard < 400) {
    const value = byDate[cursor];
    if (typeof value !== "number") return null;
    daily.push(value);
    cursor = addDays(cursor, 1);
    guard += 1;
  }
  return daily.length ? daily : null;
}

export function roundMm(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Tomorrow is the forecast day whose `date` equals `tomorrowDate` (Asia/Jerusalem), not a fixed index.
 * A missing or partial day is null, never a zero placeholder. A forecast of 0 mm is a real value and is kept.
 */
export function tomorrowFromForecast(
  daily: readonly { date?: string; mm: number | null; prob: number | null }[] | null,
  tomorrowDate: string,
): { mm: number; probPct: number } | null {
  const day = daily?.find((entry) => entry.date === tomorrowDate);
  if (!day || day.mm === null || day.prob === null) return null;
  if (!Number.isFinite(day.mm) || day.mm < 0) return null;
  if (!Number.isFinite(day.prob) || day.prob < 0 || day.prob > 100) return null;
  return { mm: day.mm, probPct: day.prob };
}

export function cumulativeFromSeasonStart(
  points: readonly DailyPoint[],
  seasonStart: string,
  lastByDate: Record<string, number> | null,
): { current: number[]; normal: number[]; last: number[] | null } | null {
  const byDate = new Map(points.map((point) => [point.date, point]));
  const latest = latestPoint(points);
  if (!latest) return null;
  const current: number[] = [];
  const normal: number[] = [];
  const last: number[] = [];
  let lastOk = lastByDate !== null;
  let cursor = seasonStart;
  let guard = 0;
  while (cursor <= latest.date && guard < 400) {
    const point = byDate.get(cursor);
    if (!point || point.ra === null) return null;
    current.push(point.ra);
    if (point.ap === null) {
      if (normal.length === 0) return null;
      normal.push(normal[normal.length - 1]);
    } else {
      normal.push(point.ap);
    }
    if (lastByDate && lastOk) {
      const value = lastByDate[lastSeasonCompareDate(cursor)];
      if (value === undefined) lastOk = false;
      else last.push(value);
    }
    cursor = addDays(cursor, 1);
    guard += 1;
  }
  return { current, normal, last: lastOk ? last : null };
}

/**
 * data.gov.il daily rain omits dry days. Once the archive extends past the
 * season end, a missing day inside the season is 0 mm.
 */
export function expandCompleteSeason(
  rows: readonly { date: string; mm: number }[],
  archiveMax: string,
  start: string,
  end: string,
): { date: string; rd: number; ra: number }[] {
  if (archiveMax < end) {
    throw new Error(`CKAN archive ends at ${archiveMax}, before ${end}`);
  }
  const byDate = new Map<string, number>();
  for (const row of rows) {
    if (row.date < start || row.date > end) continue;
    if (row.mm < 0 || row.mm > 500) {
      throw new Error(`CKAN rain value out of range on ${row.date}`);
    }
    byDate.set(row.date, row.mm);
  }
  const days: { date: string; rd: number; ra: number }[] = [];
  let cursor = start;
  let running = 0;
  let guard = 0;
  while (cursor <= end && guard < 400) {
    const rd = byDate.get(cursor) ?? 0;
    running = Math.round((running + rd) * 10) / 10;
    days.push({ date: cursor, rd, ra: running });
    cursor = addDays(cursor, 1);
    guard += 1;
  }
  return days;
}
