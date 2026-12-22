import { CUMULATIVE_STEP_DAYS, fullSeasonNormalDaily, roundMm, weeklyCumulative } from "./calc.ts";
import type { ServiceAccount } from "./secrets.ts";
import type { IngestPlan } from "./pipeline.ts";
import type { JsonValue } from "./write-plan.ts";

export const DATABASE_URL = "https://timesprayersdb.firebaseio.com";

type Database = {
  ref: (path: string) => {
    get: () => Promise<{ val: () => unknown }>;
    update: (value: Record<string, unknown>) => Promise<void>;
  };
};

export async function openDatabase(account: ServiceAccount): Promise<Database> {
  try {
    const { cert, getApps, initializeApp } = await import("firebase-admin/app");
    const { getDatabase } = await import("firebase-admin/database");
    const existing = getApps().find((app) => app.name === "rain-ingest");
    const app =
      existing ??
      initializeApp(
        {
          credential: cert({
            projectId: account.projectId,
            clientEmail: account.clientEmail,
            privateKey: account.privateKey,
          }),
          databaseURL: DATABASE_URL,
        },
        "rain-ingest",
      );
    return getDatabase(app) as unknown as Database;
  } catch {
    throw new Error("Firebase admin failed to initialize. Check FIREBASE_SERVICE_ACCOUNT.");
  }
}

/** Drop every Admin app so the Realtime Database socket cannot keep Node alive. */
export async function closeDatabase(): Promise<void> {
  const { getApps } = await import("firebase-admin/app");
  // firebase-admin 13's App type omits delete(); the instance method still closes the RTDB socket.
  const apps = getApps() as unknown as ReadonlyArray<{ delete: () => Promise<void> }>;
  await Promise.all(apps.map((app) => app.delete()));
}

/** RA maps for every stored daily season. The pipeline chooses the season before the latest IMS date. */
export function dailySeasonRa(
  dailyBySeason: Record<string, Record<string, { ra?: number }>> | undefined,
): Record<string, Record<string, number>> | null {
  if (!dailyBySeason) return null;
  const result: Record<string, Record<string, number>> = {};
  for (const [season, days] of Object.entries(dailyBySeason)) {
    const ra = readSeasonRa(days);
    if (ra) result[season] = ra;
  }
  return Object.keys(result).length ? result : null;
}

export async function readPrevious(db: Database): Promise<{
  summary: Record<number, Record<string, JsonValue> | null>;
  forecast: Record<string, JsonValue> | null;
  dailySeasons: Record<number, Record<string, Record<string, number>> | null>;
  computedAt: string | null;
}> {
  const snapshot = await db.ref("/rain").get();
  const value = snapshot.val() as Record<string, unknown> | null;
  const summaryRoot = (value?.summary ?? {}) as Record<string, Record<string, JsonValue>>;
  const dailyRoot = (value?.daily ?? {}) as Record<string, Record<string, Record<string, { ra?: number }>>>;
  const forecast = (value?.forecast ?? null) as Record<string, JsonValue> | null;
  const summary: Record<number, Record<string, JsonValue> | null> = {};
  const dailySeasons: Record<number, Record<string, Record<string, number>> | null> = {};
  for (const id of [121, 74]) {
    summary[id] = summaryRoot[String(id)] ?? null;
    dailySeasons[id] = dailySeasonRa(dailyRoot[String(id)]);
  }
  const computedAt = typeof value?.computedAt === "string" ? value.computedAt : null;
  return { summary, forecast, dailySeasons, computedAt };
}

function readSeasonRa(
  days: Record<string, { ra?: number }> | undefined,
): Record<string, number> | null {
  if (!days) return null;
  const result: Record<string, number> = {};
  for (const [date, row] of Object.entries(days)) {
    if (typeof row?.ra === "number") result[date] = row.ra;
  }
  return Object.keys(result).length ? result : null;
}

const OBSOLETE_SUMMARY_FIELDS = [
  "last24hMm",
  "last24hCoverage",
  "last24hFrom",
  "recentCollectionStartedAt",
  "lastMeasurementAt",
] as const;

export function planToUpdate(plan: IngestPlan): Record<string, unknown> {
  const update: Record<string, unknown> = {};
  // Idempotent cleanup of the retired 10-minute sample tree.
  update.raw10 = null;
  if (plan.computedAt) update.computedAt = plan.computedAt;
  for (const [id, months] of Object.entries(plan.normals)) {
    for (const [month, mm] of Object.entries(months)) {
      update[`normals/${id}/${month}`] = mm;
    }
  }
  for (const [key, value] of Object.entries(plan.stationMeta)) {
    update[`stations/${key}`] = stripNulls(value);
  }
  for (const [field, value] of Object.entries(plan.forecast.set)) {
    update[`forecast/${field}`] = value === null ? null : stripNulls(value);
  }
  for (const [id, station] of Object.entries(plan.stations)) {
    for (const [field, value] of Object.entries(station.set)) {
      if (value === undefined) continue;
      update[`summary/${id}/${field}`] = value === null ? null : stripNulls(value);
    }
    if (station.series?.monthly !== undefined) {
      update[`series/${id}/monthly`] = station.series.monthly === null ? null : stripNulls(station.series.monthly);
    }
    const cumulative = station.series?.cumulative;
    if (cumulative && typeof cumulative === "object" && !Array.isArray(cumulative)) {
      for (const [field, value] of Object.entries(cumulative)) {
        if (value === undefined) continue;
        update[`series/${id}/cumulative/${field}`] = value === null ? null : stripNulls(value);
      }
    }
    // The home card reads the whole summary node. Drop chart arrays left by older writes.
    update[`summary/${id}/monthly`] = null;
    update[`summary/${id}/cumulative`] = null;
    for (const field of OBSOLETE_SUMMARY_FIELDS) {
      update[`summary/${id}/${field}`] = null;
    }
    for (const [path, row] of Object.entries(station.daily)) {
      update[`daily/${id}/${path}`] = stripNulls(row);
    }
  }
  return update;
}

export async function applyPlan(db: Database, plan: IngestPlan): Promise<void> {
  await db.ref("/rain").update(planToUpdate(plan));
}

export function seasonUpdate(
  apiId: number,
  season: string,
  days: { date: string; rd: number; ra: number }[],
  normals: Record<string, number>,
  previousSummary: Record<string, unknown> | null = null,
): Record<string, unknown> {
  const update: Record<string, unknown> = {};
  for (const [month, mm] of Object.entries(normals)) update[`normals/${apiId}/${month}`] = mm;
  for (const day of days) {
    update[`daily/${apiId}/${season}/${day.date}`] = { rd: day.rd, ra: day.ra };
  }
  // Index i is day i*7 since 1 August. Child paths only, so a current series already stored is left in place.
  // Older summary cumulative values are daily, so they are deleted and not copied onto the weekly node.
  update[`series/${apiId}/cumulative/stepDays`] = CUMULATIVE_STEP_DAYS;
  const lastWeekly = weeklyCumulative(
    days.map((day) => day.ra),
    true,
  );
  if (lastWeekly) update[`series/${apiId}/cumulative/last`] = lastWeekly.points;
  const monthNormals: Record<number, number> = {};
  let normalsComplete = true;
  for (let month = 1; month <= 12; month += 1) {
    const value = normals[String(month)];
    if (typeof value !== "number") {
      normalsComplete = false;
      break;
    }
    monthNormals[month] = value;
  }
  if (normalsComplete && /^\d{4}-/.test(season)) {
    const sampled = weeklyCumulative(fullSeasonNormalDaily(`${season.slice(0, 4)}-08-01`, monthNormals), true);
    if (sampled) {
      update[`series/${apiId}/cumulative/normal`] = sampled.points.map((mm) => roundMm(mm));
    }
  }
  if (previousSummary && "monthly" in previousSummary && previousSummary.monthly != null) {
    update[`series/${apiId}/monthly`] = previousSummary.monthly;
  }
  update[`summary/${apiId}/monthly`] = null;
  update[`summary/${apiId}/cumulative`] = null;
  return update;
}

export async function applySeason(
  db: Database,
  apiId: number,
  season: string,
  days: { date: string; rd: number; ra: number }[],
  normals: Record<string, number>,
): Promise<void> {
  const snapshot = await db.ref(`/rain/summary/${apiId}`).get();
  const value = snapshot.val();
  const previous =
    value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  await db.ref("/rain").update(seasonUpdate(apiId, season, days, normals, previous));
}

export async function readComputedAt(db: Database): Promise<string | null> {
  const snapshot = await db.ref("/rain/computedAt").get();
  const value = snapshot.val();
  return typeof value === "string" ? value : null;
}

function stripNulls(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => stripNulls(item));
  if (!value || typeof value !== "object") return value;
  const result: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    if (item === null || item === undefined) continue;
    result[key] = stripNulls(item);
  }
  return result;
}
