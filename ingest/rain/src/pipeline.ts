import {
  countRainDays,
  CUMULATIVE_STEP_DAYS,
  cumulativeFromSeasonStart,
  denseSeasonMm,
  fullSeasonNormalDaily,
  last7PublishedMm,
  last24hCoverageRatio,
  last24hFrom,
  latestPoint,
  mergeRaw10Samples,
  RAW10_KEEP_MS,
  monthlyActual,
  remainingAndAbove,
  roundMm,
  sumRolling24h,
  tomorrowFromForecast,
  weeklyCumulative,
  type DailyPoint,
} from "./calc.ts";
import type { DailyParse, StationMeta } from "./ims-site.ts";
import type { XmlParse, XmlReading } from "./ims-xml.ts";
import type { ForecastData } from "./open-meteo.ts";
import type { StationNormals } from "./normals.ts";
import { distanceKm, stationByApiId, STATIONS, YAD_BINYAMIN } from "./stations.ts";
import {
  addDays,
  dayCutoffLocal,
  isRainySeasonMonth,
  jerusalemDate,
  partialRainDayLabel,
  seasonIdForDate,
} from "./time.ts";
import {
  buildForecastWrite,
  buildSeriesWrite,
  buildStationWrite,
  type ForecastSnapshot,
  type JsonValue,
  type SeriesWrite,
  type SummaryField,
  type SummarySnapshot,
} from "./write-plan.ts";

export interface IngestSources {
  daily: () => Promise<DailyParse>;
  recent: () => Promise<XmlParse>;
  stations: () => Promise<StationMeta[]>;
  forecast: () => Promise<ForecastData>;
}

export interface PreviousState {
  summary: Record<number, SummarySnapshot | null>;
  raw10: Record<number, Record<string, number>>;
  forecast: ForecastSnapshot | null;
  lastSeasonRa: Record<number, Record<string, number> | null>;
}

export interface StationPlan {
  set: Partial<Record<SummaryField, JsonValue>>;
  series: SeriesWrite | null;
  daily: Record<string, { rd: number | null; ra: number | null; ap: number | null; rpp: number | null; rps: number | null }>;
  raw10: Record<string, number>;
  deleteRaw10: string[];
  season: string | null;
  problems: string[];
}

export interface IngestPlan {
  stations: Record<number, StationPlan>;
  stationMeta: Record<string, JsonValue>;
  normals: Record<number, Record<string, number>>;
  forecast: { set: ForecastSnapshot };
  computedAt: string | null;
  failJob: boolean;
  problems: string[];
  sample: string;
}

export async function buildIngestPlan(input: {
  now: Date;
  previous: PreviousState;
  sources: IngestSources;
  normals: Record<number, StationNormals>;
  sourceName: string;
}): Promise<IngestPlan> {
  const [daily, recent, stations, forecast] = await Promise.allSettled([
    input.sources.daily(),
    input.sources.recent(),
    input.sources.stations(),
    input.sources.forecast(),
  ]);

  const problems: string[] = [];
  const dailyParse = settled(daily, "rain_accum", problems);
  const recentParse = settled(recent, "imslasthour.xml", problems);
  const stationMeta = settled(stations, "rain_stations_data", problems);
  const forecastData = settled(forecast, "open-meteo", problems);

  const distances = distanceByApiId(stationMeta);
  const tomorrowDate = addDays(jerusalemDate(input.now), 1);
  const tomorrow = tomorrowFromForecast(
    forecastData ? forecastData.daily : forecastDays(input.previous.forecast),
    tomorrowDate,
  );
  const plans: Record<number, StationPlan> = {};
  let anyMeasurement = false;
  for (const station of STATIONS) {
    const plan = planStation({
      apiId: station.apiId,
      now: input.now,
      previous: input.previous,
      normals: input.normals[station.apiId] ?? null,
      daily: dailyParse?.stations[station.apiId] ?? null,
      dailySourceOk: dailyParse !== null,
      recent: recentParse?.stations[station.apiId] ?? null,
      recentSourceOk: recentParse !== null,
      sourceName: input.sourceName,
      distanceKm: distances[station.apiId] ?? null,
      tomorrow,
    });
    plans[station.apiId] = plan;
    problems.push(...plan.problems.map((problem) => `station ${station.apiId}: ${problem}`));
    if (plan.set.computedAt) anyMeasurement = true;
  }

  const forecastWrite = buildForecastWrite({
    previous: input.previous.forecast,
    ok: forecastData !== null,
    next: forecastData
      ? {
          fetchedAt: forecastData.fetchedAt,
          status: "ok",
          daily: forecastData.daily as unknown as JsonValue,
          hourly: forecastData.hourly as unknown as JsonValue,
          total7dMm: forecastData.total7dMm,
        }
      : {},
  });
  const freshnessProblem = Object.values(plans).some((plan) =>
    plan.problems.some((problem) => problem.startsWith("stale")),
  );
  const stationError = Object.values(plans).some((plan) => plan.set.status === "error");
  const failJob = stationError || forecastData === null || freshnessProblem;

  return {
    stations: plans,
    stationMeta: stationMeta ? metaUpdate(stationMeta) : {},
    normals: normalsUpdate(input.normals),
    forecast: forecastWrite,
    computedAt: anyMeasurement ? input.now.toISOString() : null,
    failJob,
    problems,
    sample: formatSample(plans, forecastWrite.set, input.now, problems),
  };
}

function settled<T>(result: PromiseSettledResult<T>, name: string, problems: string[]): T | null {
  if (result.status === "fulfilled") return result.value;
  const message = result.reason instanceof Error ? result.reason.message : "request failed";
  problems.push(`${name} failed: ${message.slice(0, 200)}`);
  return null;
}

function planStation(input: {
  apiId: number;
  now: Date;
  previous: PreviousState;
  normals: StationNormals | null;
  daily: { points: DailyPoint[]; error?: string } | null;
  dailySourceOk: boolean;
  recent: XmlReading[] | null;
  recentSourceOk: boolean;
  sourceName: string;
  distanceKm: number | null;
  tomorrow: { mm: number; probPct: number } | null;
}): StationPlan {
  const problems: string[] = [];
  const previous = input.previous.summary[input.apiId] ?? null;
  const points = input.daily?.points ?? [];
  const dailyOk = input.dailySourceOk && input.daily !== null && !input.daily.error && points.length > 0;
  if (input.daily?.error) problems.push(input.daily.error);
  else if (!input.dailySourceOk) problems.push("daily source failed");

  const readings = input.recent ?? [];
  const recentOk = input.recentSourceOk && readings.length > 0;
  if (!input.recentSourceOk) problems.push("recent source failed");
  else if (readings.length === 0) problems.push("recent source has no observations");

  const latest = dailyOk ? latestPoint(points) : null;
  const lastReading = recentOk
    ? readings.reduce((max, reading) => (reading.at > max.at ? reading : max))
    : null;
  const storedRaw = input.previous.raw10[input.apiId] ?? {};
  const merged = recentOk
    ? mergeRaw10Samples({ stored: storedRaw, current: readings, nowMs: input.now.getTime(), keepMs: RAW10_KEEP_MS })
    : { samples: [], prunedEpochs: [] as string[], currentWrite: {} as Record<string, number> };
  const readingPairs = merged.samples.map((sample) => [sample.at, sample.mm] as [string, number]);
  const last24hMm = lastReading ? sumRolling24h(readingPairs, lastReading.at) : null;
  const last24hCoverage = lastReading ? last24hCoverageRatio(readingPairs, lastReading.at) : null;
  const from = lastReading ? last24hFrom(readingPairs, lastReading.at) : null;

  const seasonStart = latest ? `${seasonIdForDate(latest.date).slice(0, 4)}-08-01` : null;
  const lastSeason = input.previous.lastSeasonRa[input.apiId] ?? null;
  const compareDate = latest ? lastSeasonDate(latest.date) : null;
  const lastSeasonToDateMm =
    compareDate && lastSeason ? (lastSeason[compareDate] ?? null) : null;

  const seasonToDateMm = latest?.ra ?? null;
  const normalToDateMm = latest?.ap ?? null;
  const percentOfNormal = latest?.rpp ?? null;
  const seasonNormalMm = input.normals?.annualMm ?? null;
  const remaining =
    seasonToDateMm !== null && seasonNormalMm !== null
      ? remainingAndAbove(seasonNormalMm, seasonToDateMm)
      : null;
  const partialLabel = partialRainDayLabel(input.now);
  const last7dMm = dailyOk ? last7PublishedMm(points, partialLabel) : null;
  const rainDays = dailyOk ? countRainDays(points) : null;
  const monthly = dailyOk && input.normals ? withNormals(monthlyActual(points), input.normals) : null;
  const cumulative =
    dailyOk && seasonStart ? cumulativeFromSeasonStart(points, seasonStart, lastSeason) : null;

  let status: "ok" | "stale" | "error" = "ok";
  if (!dailyOk || !recentOk) status = "error";
  else {
    const dailyStale = latest ? dailyDataIsStale(latest.date, input.now) : false;
    const recentStale = lastReading ? recentDataIsStale(lastReading.at, input.now) : false;
    if (dailyStale) problems.push("stale daily data");
    if (recentStale) problems.push("stale recent data");
    if (dailyStale || recentStale) status = "stale";
  }

  const previousStarted = previous?.recentCollectionStartedAt;
  const recentCollectionStartedAt =
    typeof previousStarted === "string"
      ? previousStarted
      : recentOk
        ? input.now.toISOString()
        : null;

  const next: Partial<Record<SummaryField, JsonValue>> = {};
  if (dailyOk) {
    next.source = input.sourceName;
    next.seasonToDateMm = seasonToDateMm;
    next.normalToDateMm = normalToDateMm;
    next.percentOfNormal = percentOfNormal;
    next.lastSeasonToDateMm = lastSeason && compareDate ? lastSeasonToDateMm : null;
    next.remainingToNormalMm = remaining?.remainingToNormalMm ?? null;
    next.aboveNormalMm = remaining?.aboveNormalMm ?? null;
    next.rainDays = rainDays;
    next.last7dMm = last7dMm;
  }
  if (recentOk && lastReading) {
    next.lastMeasurementAt = lastReading.at;
    next.last24hMm = last24hMm;
    next.last24hCoverage = last24hCoverage;
    next.last24hFrom = from;
    next.recentCollectionStartedAt = recentCollectionStartedAt;
  }
  if (input.normals) next.seasonNormalMm = input.normals.annualMm;
  next.dayCutoffLocal = dayCutoffLocal(jerusalemDate(input.now));
  const previousDistance = previous?.distanceKm;
  next.distanceKm =
    input.distanceKm ?? (typeof previousDistance === "number" ? previousDistance : null);
  next.tomorrow = input.tomorrow;
  if (dailyOk || recentOk) next.computedAt = input.now.toISOString();

  const write = buildStationWrite({
    previous,
    dailyOk,
    recentOk,
    status,
    next,
  });
  const series = buildSeriesWrite({
    dailyOk,
    monthly: dailyOk && monthly ? (monthly as JsonValue) : undefined,
    cumulative: dailyOk && cumulative && seasonStart
      ? weeklyChart({
          currentDaily: cumulative.current,
          seasonStart,
          normals: input.normals,
          lastByDate: input.previous.lastSeasonRa[input.apiId] ?? null,
        })
      : undefined,
    previous,
  });

  const raw = raw10Plan(recentOk, merged.currentWrite, merged.prunedEpochs);
  const dailyRecords: StationPlan["daily"] = {};
  if (dailyOk && seasonStart) {
    const season = seasonIdForDate(latest!.date);
    for (const point of points) {
      if (point.date < seasonStart) continue;
      dailyRecords[`${season}/${point.date}`] = {
        rd: point.rd,
        ra: point.ra,
        ap: point.ap,
        rpp: point.rpp,
        rps: point.rps,
      };
    }
  }

  return {
    set: write.set,
    series,
    daily: dailyRecords,
    raw10: raw.set,
    deleteRaw10: raw.deleteKeys,
    season: latest ? seasonIdForDate(latest.date) : null,
    problems,
  };
}

function lastSeasonDate(latest: string): string {
  const [year, month, day] = latest.split("-").map(Number);
  const previousYear = year - 1;
  const days = new Date(Date.UTC(previousYear, month, 0)).getUTCDate();
  const clamped = Math.min(day, days);
  return `${previousYear}-${String(month).padStart(2, "0")}-${String(clamped).padStart(2, "0")}`;
}

function dailyDataIsStale(latestDate: string, now: Date): boolean {
  if (!isRainySeasonMonth(now)) return false;
  const ended = Date.parse(`${latestDate}T06:00:00Z`);
  return now.getTime() - ended > 48 * 60 * 60 * 1000;
}

function recentDataIsStale(lastInstant: string, now: Date): boolean {
  if (!isRainySeasonMonth(now)) return false;
  return now.getTime() - Date.parse(lastInstant) > 3 * 60 * 60 * 1000;
}

function weeklyChart(input: {
  currentDaily: number[];
  seasonStart: string;
  normals: StationNormals | null;
  lastByDate: Record<string, number> | null;
}): JsonValue {
  const current = weeklyCumulative(input.currentDaily, true);
  const chart: { [key: string]: JsonValue } = {
    stepDays: CUMULATIVE_STEP_DAYS,
    current: current?.points ?? [],
    currentLastDay: current?.lastDay ?? null,
  };
  if (input.normals) {
    const sampled = weeklyCumulative(fullSeasonNormalDaily(input.seasonStart, input.normals.months), true);
    if (sampled) chart.normal = sampled.points.map((mm) => roundMm(mm));
  }
  if (input.lastByDate) {
    const year = Number(input.seasonStart.slice(0, 4));
    const lastDaily = denseSeasonMm(`${year - 1}-08-01`, `${year}-07-31`, input.lastByDate);
    const sampled = lastDaily ? weeklyCumulative(lastDaily, true) : null;
    if (sampled) chart.last = sampled.points;
  }
  return chart;
}

function forecastDays(
  forecast: ForecastSnapshot | null,
): { date: string; mm: number | null; prob: number | null }[] | null {
  if (!forecast || !Array.isArray(forecast.daily)) return null;
  const days: { date: string; mm: number | null; prob: number | null }[] = [];
  for (const item of forecast.daily) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const row = item as { date?: JsonValue; mm?: JsonValue; prob?: JsonValue };
    if (typeof row.date !== "string") continue;
    days.push({
      date: row.date,
      mm: typeof row.mm === "number" ? row.mm : null,
      prob: typeof row.prob === "number" ? row.prob : null,
    });
  }
  return days;
}

function distanceByApiId(rows: StationMeta[] | null): Record<number, number> {
  const distances: Record<number, number> = {};
  if (!rows) return distances;
  for (const row of rows) {
    if (!stationByApiId(row.apiId)) continue;
    distances[row.apiId] = distanceKm(YAD_BINYAMIN, row);
  }
  return distances;
}

function withNormals(
  months: { month: number; actualMm: number }[],
  normals: StationNormals,
): { month: number; actualMm: number; normalMm: number }[] {
  return months.map((month) => ({
    ...month,
    normalMm: normals.months[month.month] ?? 0,
  }));
}

function raw10Plan(
  recentOk: boolean,
  currentWrite: Record<string, number>,
  prunedEpochs: readonly string[],
): { set: Record<string, number>; deleteKeys: string[] } {
  if (!recentOk) return { set: {}, deleteKeys: [] };
  return { set: currentWrite, deleteKeys: [...prunedEpochs] };
}

function metaUpdate(rows: StationMeta[]): Record<string, JsonValue> {
  const update: Record<string, JsonValue> = {};
  for (const row of rows) {
    const station = stationByApiId(row.apiId);
    if (!station) continue;
    update[station.key] = {
      apiId: station.apiId,
      siteSid: station.siteSid,
      govDataId: station.govDataId,
      lat: row.lat,
      lon: row.lon,
      distanceKm: distanceKm(YAD_BINYAMIN, row),
      ...(row.name ? { name: row.name } : {}),
    };
  }
  return update;
}

function normalsUpdate(normals: Record<number, StationNormals>): Record<number, Record<string, number>> {
  const update: Record<number, Record<string, number>> = {};
  for (const [id, row] of Object.entries(normals)) {
    const months: Record<string, number> = {};
    for (let month = 1; month <= 12; month += 1) months[String(month)] = row.months[month];
    update[Number(id)] = months;
  }
  return update;
}

function formatSample(
  plans: Record<number, StationPlan>,
  forecast: ForecastSnapshot,
  now: Date,
  problems: string[],
): string {
  const lines = [`time ${now.toISOString()}`];
  for (const id of [121, 74]) {
    const set = plans[id]?.set ?? {};
    lines.push(
      [
        `station ${id}`,
        `status=${String(set.status ?? "missing")}`,
        `seasonToDateMm=${show(set.seasonToDateMm)}`,
        `normalToDateMm=${show(set.normalToDateMm)}`,
        `percentOfNormal=${show(set.percentOfNormal)}`,
        `seasonNormalMm=${show(set.seasonNormalMm)}`,
        `last7dMm=${show(set.last7dMm)}`,
        `last24hMm=${show(set.last24hMm)}`,
        `last24hCoverage=${show(set.last24hCoverage)}`,
        `last24hFrom=${show(set.last24hFrom)}`,
        `rainDays=${show(set.rainDays)}`,
        `lastSeasonToDateMm=${show(set.lastSeasonToDateMm)}`,
        `cumulativeDays=${cumulativeDays(plans[id]?.series?.cumulative)}`,
        `dayCutoff=${show(set.dayCutoffLocal)}`,
        `distanceKm=${show(set.distanceKm)}`,
        `tomorrow=${tomorrowLabel(set.tomorrow)}`,
        `source=${show(set.source)}`,
      ].join(" "),
    );
  }
  const daily = Array.isArray(forecast.daily) ? forecast.daily.length : 0;
  const hourly = Array.isArray(forecast.hourly) ? forecast.hourly.length : 0;
  lines.push(
    `forecast status=${String(forecast.status ?? "missing")} total7dMm=${show(forecast.total7dMm)} days=${daily} hours=${hourly}`,
  );
  if (problems.length) lines.push(`notes: ${problems.join("; ")}`);
  return lines.join("\n");
}

function cumulativeDays(value: JsonValue | undefined): string {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "null";
  const current = (value as { current?: unknown }).current;
  return Array.isArray(current) ? String(current.length) : "null";
}

function tomorrowLabel(value: JsonValue | undefined): string {
  if (value === undefined) return "unchanged";
  if (value === null || typeof value !== "object" || Array.isArray(value)) return show(value);
  const row = value as { mm?: JsonValue; probPct?: JsonValue };
  return `${show(row.mm)}mm/${show(row.probPct)}%`;
}

function show(value: unknown): string {
  if (value === undefined) return "unchanged";
  if (value === null) return "null";
  return String(value);
}
