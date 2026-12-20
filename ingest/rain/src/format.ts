const MISSING = "missing";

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

/** Stale means strictly more than 12 hours. */
export function isStale(lastMeasurementAt: string, now: string): boolean {
  return Date.parse(now) - Date.parse(lastMeasurementAt) > 12 * 60 * 60 * 1000;
}

export function showsEstimateTag(source: string): boolean {
  return source === "mock" || source === "openmeteo-estimate";
}
