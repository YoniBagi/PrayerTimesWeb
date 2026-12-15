import type { ServiceAccount } from "./secrets.ts";
import { mergeRainRules } from "./rules.ts";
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

export async function readPrevious(db: Database): Promise<{
  summary: Record<number, Record<string, JsonValue> | null>;
  raw10: Record<number, Record<string, number>>;
  forecast: Record<string, JsonValue> | null;
  lastSeasonRa: Record<number, Record<string, number> | null>;
  computedAt: string | null;
}> {
  const snapshot = await db.ref("/rain").get();
  const value = snapshot.val() as Record<string, unknown> | null;
  const summaryRoot = (value?.summary ?? {}) as Record<string, Record<string, JsonValue>>;
  const rawRoot = (value?.raw10 ?? {}) as Record<string, Record<string, number>>;
  const dailyRoot = (value?.daily ?? {}) as Record<string, Record<string, Record<string, { ra?: number }>>>;
  const forecast = (value?.forecast ?? null) as Record<string, JsonValue> | null;
  const summary: Record<number, Record<string, JsonValue> | null> = {};
  const raw10: Record<number, Record<string, number>> = {};
  const lastSeasonRa: Record<number, Record<string, number> | null> = {};
  for (const id of [121, 74]) {
    summary[id] = summaryRoot[String(id)] ?? null;
    raw10[id] = rawRoot[String(id)] ?? {};
    lastSeasonRa[id] = readSeasonRa(dailyRoot[String(id)]?.["2025-26"]);
  }
  const computedAt = typeof value?.computedAt === "string" ? value.computedAt : null;
  return { summary, raw10, forecast, lastSeasonRa, computedAt };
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

export function planToUpdate(plan: IngestPlan): Record<string, unknown> {
  const update: Record<string, unknown> = {};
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
    for (const [path, row] of Object.entries(station.daily)) {
      update[`daily/${id}/${path}`] = stripNulls(row);
    }
    for (const [epoch, mm] of Object.entries(station.raw10)) {
      update[`raw10/${id}/${epoch}`] = mm;
    }
    for (const epoch of station.deleteRaw10) {
      update[`raw10/${id}/${epoch}`] = null;
    }
  }
  return update;
}

export async function applyPlan(db: Database, plan: IngestPlan): Promise<void> {
  await db.ref("/rain").update(planToUpdate(plan));
}

export async function applySeason(
  db: Database,
  apiId: number,
  season: string,
  days: { date: string; rd: number; ra: number }[],
  normals: Record<string, number>,
): Promise<void> {
  const update: Record<string, unknown> = {};
  for (const [month, mm] of Object.entries(normals)) update[`normals/${apiId}/${month}`] = mm;
  for (const day of days) {
    update[`daily/${apiId}/${season}/${day.date}`] = { rd: day.rd, ra: day.ra };
  }
  await db.ref("/rain").update(update);
}

export async function mergeRules(account: ServiceAccount): Promise<string> {
  let token: string;
  try {
    const { cert } = await import("firebase-admin/app");
    const credential = cert({
      projectId: account.projectId,
      clientEmail: account.clientEmail,
      privateKey: account.privateKey,
    });
    const access = await credential.getAccessToken();
    token = access.access_token;
  } catch {
    return "Could not authorize a rules update. Data was still written. Other keys were not changed.";
  }
  try {
    const response = await fetch(`${DATABASE_URL}/.settings/rules.json`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) {
      return `Could not read RTDB rules (HTTP ${response.status}). Data was still written. Other keys were not changed.`;
    }
    const current = (await response.json()) as unknown;
    const merged = mergeRainRules(current);
    if (!merged.changed) {
      return merged.warning ?? "Rain rules already allow public read and deny client write.";
    }
    const put = await fetch(`${DATABASE_URL}/.settings/rules.json`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(merged.next),
    });
    if (!put.ok) {
      return `Could not write RTDB rules (HTTP ${put.status}). Data was still written. Other keys were not changed.`;
    }
    return merged.warning ?? "Merged /rain rules. Other top-level keys were left unchanged.";
  } catch {
    return "Could not update RTDB rules. Data was still written. Other keys were not changed.";
  }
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
