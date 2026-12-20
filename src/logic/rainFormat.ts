/**
 * Display formatting for the rain dashboard. Pure: no React, no Firebase.
 * Rounding matches the shared rain-format-vectors.json contract
 * (half-up, one decimal under 100 only after rounding to a tenth).
 * Clocks, calendar dates, and staleness use Asia/Jerusalem.
 */

const MISSING = 'missing';
const DAY_MS = 24 * 60 * 60 * 1000;
const TWELVE_HOURS_MS = 12 * 60 * 60 * 1000;
const TZ = 'Asia/Jerusalem';

/** Half-up to a tenth, then an integer once the rounded tenth is at least 100. */
export function formatMm(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return MISSING;
  const tenth = Math.floor(value * 10 + 0.5 + 1e-9) / 10;
  if (tenth >= 100) return String(Math.floor(tenth + 0.5));
  const scaled = Math.floor(tenth * 10 + 0.5 + 1e-9);
  const whole = Math.trunc(scaled / 10);
  const fraction = Math.abs(scaled % 10);
  return `${whole}.${fraction}`;
}

/** Integer half-up. */
export function formatPercent(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return MISSING;
  return String(Math.floor(value + 0.5 + 1e-9));
}

/** Stale means strictly more than 12 hours. */
export function isStale(lastMeasurementAt: string, now: string): boolean {
  return Date.parse(now) - Date.parse(lastMeasurementAt) > TWELVE_HOURS_MS;
}

/** Estimate tag only for backup sources. ims-site and ims-api are measurements. */
export function showsEstimateTag(source: string | null | undefined): boolean {
  return source === 'mock' || source === 'openmeteo-estimate';
}

export interface LastRainDayDisplayInput {
  lastRainDayMm: number | null;
  lastRainDayDate: string | null;
  dayCutoffLocal: string | null;
}

export interface LastRainDayDisplay {
  mm: number | null;
  dateLabel: string | null;
  cutoff: string | null;
  subtitle: 'until' | 'date' | null;
}

/**
 * Last closed IMS rain day. A true 0 is a full value. A missing millimetre
 * amount hides the subtitle even when a date is present. The cutoff clock is
 * used only when it is a non-empty string.
 */
export function lastRainDayDisplay(input: LastRainDayDisplayInput): LastRainDayDisplay {
  const mm = typeof input.lastRainDayMm === 'number' && Number.isFinite(input.lastRainDayMm)
    ? input.lastRainDayMm
    : null;
  const dateLabel = mm === null ? null : formatRainDayDate(input.lastRainDayDate);
  if (mm === null || dateLabel === null) {
    return { mm, dateLabel: null, cutoff: null, subtitle: null };
  }
  const cutoff = typeof input.dayCutoffLocal === 'string' && input.dayCutoffLocal.trim() !== ''
    ? input.dayCutoffLocal.trim()
    : null;
  return {
    mm,
    dateLabel,
    cutoff,
    subtitle: cutoff ? 'until' : 'date',
  };
}

/** Rain-day label YYYY-MM-DD as D.M with no leading zeros. */
export function formatRainDayDate(isoDate: string | null): string | null {
  if (!isoDate) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (utc.getUTCFullYear() !== year || utc.getUTCMonth() !== month - 1 || utc.getUTCDate() !== day) {
    return null;
  }
  return `${day}.${month}`;
}

export function clockInJerusalem(instant: string): string | null {
  const date = new Date(instant);
  if (Number.isNaN(date.getTime())) return null;
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const parts = Object.fromEntries(
    fmt
      .formatToParts(date)
      .filter(part => part.type !== 'literal')
      .map(part => [part.type, part.value]),
  );
  const hour = parts.hour === '24' ? '00' : parts.hour;
  return `${hour}:${parts.minute}`;
}

/** Calendar date YYYY-MM-DD in Asia/Jerusalem. */
export function jerusalemDate(instant: string | Date): string | null {
  const date = instant instanceof Date ? instant : new Date(instant);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function addDays(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

export function diffDays(start: string, end: string): number {
  const [ys, ms, ds] = start.split('-').map(Number);
  const [ye, me, de] = end.split('-').map(Number);
  return Math.round((Date.UTC(ye, me - 1, de) - Date.UTC(ys, ms - 1, ds)) / DAY_MS);
}

/** Rain season containing this calendar date. Axis runs 1 Aug through 31 Jul. */
export function seasonAxis(anchorDate: string): { start: string; days: number } {
  const [year, month] = anchorDate.split('-').map(Number);
  const startYear = month >= 8 ? year : year - 1;
  const start = `${startYear}-08-01`;
  const end = `${startYear + 1}-07-31`;
  return { start, days: diffDays(start, end) + 1 };
}

export type RelativeUpdate =
  | { kind: 'minutes'; count: number }
  | { kind: 'hours'; count: number }
  | { kind: 'yesterday'; time: string }
  | { kind: 'clock'; time: string }
  | { kind: 'date'; date: string; time: string };

/**
 * Age phrases use absolute elapsed time.
 * "Yesterday" and calendar dates use the Asia/Jerusalem civil date.
 */
export function relativeUpdate(at: string, now: string): RelativeUpdate | null {
  const atMs = Date.parse(at);
  const nowMs = Date.parse(now);
  if (!Number.isFinite(atMs) || !Number.isFinite(nowMs)) return null;
  const time = clockInJerusalem(at);
  const atDate = jerusalemDate(at);
  const nowDate = jerusalemDate(now);
  if (!time || !atDate || !nowDate) return null;
  const delta = nowMs - atMs;
  if (delta < 0) return { kind: 'clock', time };
  if (atDate === nowDate) {
    const minutes = Math.floor(delta / 60000);
    if (minutes < 60) return { kind: 'minutes', count: Math.max(1, minutes) };
    return { kind: 'hours', count: Math.max(1, Math.floor(minutes / 60)) };
  }
  if (atDate === addDays(nowDate, -1)) return { kind: 'yesterday', time };
  const [year, month, day] = atDate.split('-');
  return { kind: 'date', date: `${Number(day)}.${Number(month)}.${year}`, time };
}

/** Clock-like stamp for templates that already say "from {time}" (no "ago"). */
export function clockStamp(at: string, now: string): RelativeUpdate | null {
  const rel = relativeUpdate(at, now);
  if (!rel) return null;
  const time = clockInJerusalem(at);
  const atDate = jerusalemDate(at);
  const nowDate = jerusalemDate(now);
  if (!time || !atDate || !nowDate) return null;
  if (atDate === nowDate) return { kind: 'clock', time };
  if (atDate === addDays(nowDate, -1)) return { kind: 'yesterday', time };
  if (rel.kind === 'date') return rel;
  const [year, month, day] = atDate.split('-');
  return { kind: 'date', date: `${Number(day)}.${Number(month)}.${year}`, time };
}

export type WeatherKind =
  | 'clear'
  | 'mainlyClear'
  | 'partly'
  | 'cloudy'
  | 'fog'
  | 'drizzle'
  | 'steadyRain'
  | 'showers'
  | 'snow'
  | 'storm'
  | 'unknown';

export function weatherKind(code: number | null): WeatherKind {
  if (code === null || !Number.isFinite(code)) return 'unknown';
  if (code === 0) return 'clear';
  if (code === 1) return 'mainlyClear';
  if (code === 2) return 'partly';
  if (code === 3) return 'cloudy';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 51 && code <= 57) return 'drizzle';
  if (code >= 61 && code <= 67) return 'steadyRain';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 80 && code <= 82) return 'showers';
  if (code >= 95) return 'storm';
  return 'unknown';
}

export function formatMonthShort(month: number): string {
  const date = new Date(Date.UTC(2026, month - 1, 15, 12));
  return new Intl.DateTimeFormat('he-IL', { month: 'short', timeZone: 'UTC' }).format(date);
}

/** Weekday chip from the Hebrew locale. Drops a leading day-word when the locale includes one. */
export function formatWeekdayChip(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day, 12));
  const short = new Intl.DateTimeFormat('he-IL', { weekday: 'short', timeZone: 'UTC' }).format(date);
  const parts = short.split(' ').filter(Boolean);
  return parts.length > 1 ? parts[parts.length - 1] : short;
}

export function formatChartDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day, 12));
  return new Intl.DateTimeFormat('he-IL', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(date);
}

export function formatHourLabel(instant: string): string | null {
  return clockInJerusalem(instant);
}

/** First of the next days with at least 1 mm, for the hero line. */
export function nextRainyForecastDay(
  daily: { date: string; mm: number | null }[] | null,
): { date: string; mm: number } | null {
  if (!daily) return null;
  for (const day of daily) {
    if (day.mm !== null && Number.isFinite(day.mm) && day.mm >= 1) {
      return { date: day.date, mm: day.mm };
    }
  }
  return null;
}

export function niceCeil(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 1;
  const exp = Math.pow(10, Math.floor(Math.log10(value)));
  const fraction = value / exp;
  const steps = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
  const step = steps.find(candidate => candidate + 1e-9 >= fraction) ?? 10;
  return step * exp;
}

export type CumulativeSeriesKind = 'current' | 'last' | 'normal';

/**
 * Day index since 1 August for one cumulative sample.
 * last and normal, and every current point except the final one, sit at
 * min(index * stepDays, seasonDays - 1). The final current point uses
 * currentLastDay when that value is an integer inside the season; otherwise
 * it uses the same formula. A missing or invalid stepDays falls back to 1.
 */
export function cumulativeDayIndex(input: {
  series?: CumulativeSeriesKind;
  index: number;
  length?: number;
  stepDays: number;
  seasonDays: number;
  currentLastDay?: number | null;
}): number {
  const step = Number.isFinite(input.stepDays) && input.stepDays >= 1 ? input.stepDays : 1;
  const lastDay = Number.isFinite(input.seasonDays) && input.seasonDays >= 1 ? input.seasonDays - 1 : 0;
  const grid = Math.min(input.index * step, lastDay);
  const pinned = input.currentLastDay;
  const isFinalCurrent = input.series === 'current'
    && input.length !== undefined
    && input.length > 0
    && input.index === input.length - 1;
  if (
    isFinalCurrent
    && pinned !== null
    && pinned !== undefined
    && Number.isInteger(pinned)
    && pinned >= 0
    && pinned <= lastDay
  ) {
    return pinned;
  }
  return grid;
}

/** Home card teaser. Hidden unless tomorrow is present and its amount is at least 1 mm. */
export function showsTomorrowLine(tomorrow: { mm: number | null } | null): boolean {
  return tomorrow !== null && tomorrow.mm !== null && Number.isFinite(tomorrow.mm) && tomorrow.mm >= 1;
}

export function formatKm(value: number | null): string | null {
  if (value === null || !Number.isFinite(value)) return null;
  const tenth = Math.floor(value * 10 + 0.5 + 1e-9) / 10;
  if (Math.abs(tenth - Math.round(tenth)) < 1e-9) return String(Math.round(tenth));
  const scaled = Math.floor(tenth * 10 + 0.5 + 1e-9);
  return `${Math.trunc(scaled / 10)}.${Math.abs(scaled % 10)}`;
}

export function formatCount(value: number | null): string | null {
  if (value === null || !Number.isFinite(value)) return null;
  return String(Math.floor(value + 0.5 + 1e-9));
}
