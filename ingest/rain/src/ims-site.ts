import type { DailyPoint } from "./calc.ts";
import { getWithPolicy, IMS_JSON_HEADERS, type Transport } from "./http.ts";
import { parseNumber, rainAccumEnvelopeSchema, shortError, stationMetaSchema, stationsEnvelopeSchema } from "./schema.ts";
import { stationBySiteSid, type Station } from "./stations.ts";
import { jerusalemDate, seasonIdForDate } from "./time.ts";

export const RAIN_ACCUM_URL = "https://ims.gov.il/he/rain_accum";
export const RAIN_STATIONS_URL = "https://ims.gov.il/he/rain_stations_data";

export interface DailyStationResult {
  points: DailyPoint[];
  error?: string;
}

export interface DailyParse {
  stations: Record<number, DailyStationResult>;
}

export interface StationMeta {
  apiId: number;
  key: string;
  lat: number;
  lon: number;
  name?: string;
}

export async function fetchDaily(transport?: Transport): Promise<DailyParse> {
  const response = await getWithPolicy(RAIN_ACCUM_URL, IMS_JSON_HEADERS, { transport });
  return parseDaily(response.body, new Date());
}

export function parseDaily(body: string, now: Date): DailyParse {
  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    throw new Error("rain_accum response is not JSON");
  }
  const envelope = rainAccumEnvelopeSchema.safeParse(payload);
  if (!envelope.success) throw new Error("rain_accum response failed schema validation");
  const today = jerusalemDate(now);
  const map = envelope.data.data.rain_accumulated_map;
  const charts = envelope.data.data.rain_accumulated_charts ?? {};
  const dates = Object.keys(map).sort();
  if (dates.length === 0) throw new Error("rain_accum map is empty");
  const latest = dates[dates.length - 1];
  if (latest > today) throw new Error("rain_accum latest date is in the future");
  const season = seasonIdForDate(latest);
  const seasonStart = `${season.slice(0, 4)}-08-01`;

  const stations: Record<number, DailyStationResult> = {};
  for (const station of [stationBySiteSid(69), stationBySiteSid(96)]) {
    if (!station) continue;
    stations[station.apiId] = parseStation(station, dates, map, charts, seasonStart, today);
  }
  return { stations };
}

function parseStation(
  station: Station,
  dates: string[],
  map: Record<string, Record<string, unknown>>,
  charts: Record<string, unknown>,
  seasonStart: string,
  today: string,
): DailyStationResult {
  const sid = String(station.siteSid);
  const apTimes = readApTimes(charts[sid]);
  const points: DailyPoint[] = [];
  let previousRa: number | null = null;
  for (const date of dates) {
    if (date < seasonStart || date > today) continue;
    const row = map[date]?.[sid];
    if (!row || typeof row !== "object") continue;
    const record = row as Record<string, unknown>;
    const point = toPoint(date, record, apTimes[date]);
    if (!point) return { points: [], error: `invalid daily row on ${date}` };
    if (point.ra !== null && previousRa !== null && point.ra + 1e-9 < previousRa) {
      return { points: [], error: `RA decreased on ${date}` };
    }
    if (point.ra !== null) previousRa = point.ra;
    points.push(point);
  }
  if (points.length === 0) return { points: [], error: "station missing from rain_accum" };
  return { points };
}

function readApTimes(chart: unknown): Record<string, unknown> {
  if (!chart || typeof chart !== "object") return {};
  const ap = (chart as { AP?: { times?: unknown } }).AP;
  if (!ap || typeof ap.times !== "object" || !ap.times) return {};
  return ap.times as Record<string, unknown>;
}

function toPoint(date: string, row: Record<string, unknown>, apRaw: unknown): DailyPoint | null {
  const rd = parseRd(row.RD);
  const ra = parseTenths(row.RA);
  const ap = apRaw === undefined ? null : parseTenths(apRaw);
  const rpp = parsePercent(row.RPP);
  const rps = parsePercent(row.RPS);
  if (rd === "invalid" || ra === "invalid" || ap === "invalid" || rpp === "invalid" || rps === "invalid") {
    return null;
  }
  return { date, rd, ra, ap, rpp, rps };
}

function parseRd(raw: unknown): number | null | "invalid" {
  if (raw === "D") return 0;
  return parseTenths(raw);
}

function parseTenths(raw: unknown): number | null | "invalid" {
  if (raw === undefined || raw === null || raw === "") return null;
  const value = parseNumber(raw);
  if (value === null) return "invalid";
  if (value === -999) return null;
  if (value < 0 || value > 50000) return "invalid";
  return value / 10;
}

function parsePercent(raw: unknown): number | null | "invalid" {
  if (raw === undefined || raw === null || raw === "") return null;
  const value = parseNumber(raw);
  if (value === null) return "invalid";
  if (value === -999) return null;
  if (value < 0 || value > 2000) return "invalid";
  return value;
}

export async function fetchStationMeta(transport?: Transport): Promise<StationMeta[]> {
  const response = await getWithPolicy(RAIN_STATIONS_URL, IMS_JSON_HEADERS, { transport });
  return parseStationMeta(response.body);
}

export function parseStationMeta(body: string): StationMeta[] {
  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    throw new Error("rain_stations_data response is not JSON");
  }
  const envelope = stationsEnvelopeSchema.safeParse(payload);
  if (!envelope.success) throw new Error("rain_stations_data response failed schema validation");
  const found: StationMeta[] = [];
  for (const value of Object.values(envelope.data.data)) {
    const parsed = stationMetaSchema.safeParse(value);
    if (!parsed.success) continue;
    const sid = Number(parsed.data.sid);
    const station = stationBySiteSid(sid);
    if (!station) continue;
    const lat = Number(parsed.data.lat);
    const lon = Number(parsed.data.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    if (lat < 29 || lat > 34 || lon < 34 || lon > 36) continue;
    found.push({
      apiId: station.apiId,
      key: station.key,
      lat,
      lon,
      ...(parsed.data.name ? { name: parsed.data.name } : {}),
    });
  }
  if (found.length === 0) throw new Error("rain_stations_data has neither station");
  return found;
}

export function dailyFailureMessage(error: unknown): string {
  return shortError(error);
}
