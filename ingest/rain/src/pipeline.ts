import {
  countRainDays,
  CUMULATIVE_STEP_DAYS,
  cumulativeFromSeasonStart,
  denseSeasonMm,
  fullSeasonNormalDaily,
  last7PublishedMm,
  lastPublishedRainDay,
  latestPoint,
  monthlyActual,
  remainingAndAbove,
  roundMm,
  tomorrowFromForecast,
  weeklyCumulative,
  type DailyPoint,
} from "./calc.ts";
import type { DailyParse, StationMeta } from "./ims-site.ts";
import type { ForecastData } from "./open-meteo.ts";
import type { StationNormals } from "./normals.ts";
import { distanceKm, stationByApiId, STATIONS, YAD_BINYAMIN } from "./stations.ts";
import {
  addDays,
  dayCutoffLocal,
  isRainySeasonMonth,
  jerusalemDate,
  partialRainDayLabel,
  previousSeasonIdFromSeason,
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
  stations: () => Promise<StationMeta[]>;
  forecast: () => Promise<ForecastData>;
}

export interface PreviousState {
  summary: Record<number, SummarySnapshot | null>;
  forecast: ForecastSnapshot | null;
  /** RA by date, keyed by station then season id. The pipeline picks the season before `latest.date`. */
  dailySeasons: Record<number, Record<string, Record<string, number>> | null>;
}

export interface StationPlan {
  set: Partial<Record<SummaryField, JsonValue>>;
  series: SeriesWrite | null;
  daily: Record<string, { rd: number | null; ra: number | null; ap: number | null; rpp: number | null; rps: number | null }>;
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
  const [daily, stations, forecast] = await Promise.allSettled([
    input.sources.daily(),
    input.sources.stations(),
    input.sources.forecast(),
  ]);

  const problems: string[] = [];
  const dailyParse = settled(daily, "rain_accum", problems);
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

  const latest = dailyOk ? latestPoint(points) : null;
  const currentSeason = latest ? seasonIdForDate(latest.date) : null;
  const seasonStart = currentSeason ? `${currentSeason.slice(0, 4)}-08-01` : null;
  const lastSeasonId = currentSeason ? previousSeasonIdFromSeason(currentSeason) : null;
  const storedSeasons = input.previous.dailySeasons[input.apiId] ?? null;
  const lastSeason = lastSeasonId && storedSeasons ? (storedSeasons[lastSeasonId] ?? null) : null;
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
  const lastRain = dailyOk ? lastPublishedRainDay(points, partialLabel) : { mm: null, date: null };
  const rainDays = dailyOk ? countRainDays(points) : null;
  const monthly = dailyOk && input.normals ? withNormals(monthlyActual(points), input.normals) : null;
  const cumulative =
    dailyOk && seasonStart ? cumulativeFromSeasonStart(points, seasonStart, lastSeason) : null;

  let status: "ok" | "stale" | "error" = "ok";
  if (!dailyOk) status = "error";
  else {
    const dailyStale = latest ? dailyDataIsStale(latest.date, input.now) : false;
    if (dailyStale) problems.push("stale daily data");
    if (dailyStale) status = "stale";
  }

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
    next.lastRainDayMm = lastRain.mm;
    next.lastRainDayDate = lastRain.date;
  }
  if (input.normals) next.seasonNormalMm = input.normals.annualMm;
  const previousRainDayDate =
    typeof previous?.lastRainDayDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(previous.lastRainDayDate)
      ? previous.lastRainDayDate
      : null;
  const cutoffDate = (dailyOk ? lastRain.date : previousRainDayDate) ?? jerusalemDate(input.now);
  next.dayCutoffLocal = dayCutoffLocal(cutoffDate);
  const previousDistance = previous?.distanceKm;
  next.distanceKm =
    input.distanceKm ?? (typeof previousDistance === "number" ? previousDistance : null);
  next.tomorrow = input.tomorrow;
  if (dailyOk) next.computedAt = input.now.toISOString();

  const write = buildStationWrite({
    previous,
    dailyOk,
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
          lastByDate: lastSeason,
        })
      : undefined,
    previous,
  });

  const dailyRecords: StationPlan["daily"] = {};
  if (dailyOk && seasonStart && currentSeason) {
    for (const point of points) {
      if (point.date < seasonStart) continue;
      dailyRecords[`${currentSeason}/${point.date}`] = {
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
    season: currentSeason,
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
        `lastRainDayMm=${show(set.lastRainDayMm)}`,
        `lastRainDayDate=${show(set.lastRainDayDate)}`,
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
