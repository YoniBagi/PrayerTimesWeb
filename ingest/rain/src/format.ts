import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { clockInJerusalem } from "./time.ts";

interface UiStrings {
  last24hPartialStart: string;
  last24hGap: string;
}

const uiStrings: UiStrings = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../strings/he.json"), "utf8"),
);

const MISSING = "missing";
const DAY_MS = 24 * 60 * 60 * 1000;

/** Half-up to a tenth, then an integer once the rounded tenth is at least 100. */
export function formatMm(value: number | null): string {
  if (value === null) return MISSING;
  const tenth = Math.floor(value * 10 + 0.5 + 1e-9) / 10;
  if (tenth >= 100) return String(Math.floor(tenth + 0.5));
  const scaled = Math.floor(tenth * 10 + 0.5 + 1e-9);
  const whole = Math.trunc(scaled / 10);
  const fraction = Math.abs(scaled % 10);
  return `${whole}.${fraction}`;
}

/** Integer half-up. */
export function formatPercent(value: number | null): string {
  if (value === null) return MISSING;
  return String(Math.floor(value + 0.5 + 1e-9));
}

/** Stale means strictly more than 6 hours. */
export function isStale(lastMeasurementAt: string, now: string): boolean {
  return Date.parse(now) - Date.parse(lastMeasurementAt) > 6 * 60 * 60 * 1000;
}

export function showsEstimateTag(source: string): boolean {
  return source === "mock" || source === "openmeteo-estimate";
}

export function last24hNote(
  input: { recentCollectionStartedAt: string | null; last24hCoverage: number | null },
  now: string,
): string | null {
  const { recentCollectionStartedAt, last24hCoverage } = input;
  if (recentCollectionStartedAt === null && last24hCoverage === null) return MISSING;
  if (recentCollectionStartedAt === null || last24hCoverage === null) return MISSING;
  if (last24hCoverage === 1) return null;
  const age = Date.parse(now) - Date.parse(recentCollectionStartedAt);
  if (age <= DAY_MS) {
    const time = clockInJerusalem(recentCollectionStartedAt);
    return uiStrings.last24hPartialStart.replace("{time}", time);
  }
  return uiStrings.last24hGap;
}
