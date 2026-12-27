/**
 * Asia/Jerusalem clock helpers for reminder scheduling.
 * Day and time calculations use this zone, including DST.
 */

export const JERUSALEM_TZ = 'Asia/Jerusalem';

export interface JerusalemParts {
  date: string;
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  /** 0 = Sunday … 6 = Saturday */
  dayOfWeek: number;
}

const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

function partMap(date: Date, options: Intl.DateTimeFormatOptions): Record<string, string> {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: JERUSALEM_TZ, ...options }).formatToParts(date);
  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') map[part.type] = part.value;
  }
  return map;
}

export function jerusalemParts(instant: Date = new Date()): JerusalemParts {
  const map = partMap(instant, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'short',
    hourCycle: 'h23',
  });
  const hour = map.hour === '24' ? 0 : Number(map.hour);
  const year = Number(map.year);
  const month = Number(map.month);
  const day = Number(map.day);
  return {
    date: `${map.year}-${map.month}-${map.day}`,
    year,
    month,
    day,
    hour,
    minute: Number(map.minute),
    second: Number(map.second),
    dayOfWeek: WEEKDAY_INDEX[map.weekday] ?? 0,
  };
}

export function jerusalemDate(instant: Date = new Date()): string {
  return jerusalemParts(instant).date;
}

export function jerusalemDayOfWeek(instant: Date = new Date()): number {
  return jerusalemParts(instant).dayOfWeek;
}

export function jerusalemNowMinutes(instant: Date = new Date()): number {
  const parts = jerusalemParts(instant);
  return parts.hour * 60 + parts.minute;
}

export function addDays(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day + days));
  return utc.toISOString().slice(0, 10);
}

export function dayOfWeekForDate(isoDate: string): number {
  return jerusalemParts(jerusalemInstant(isoDate, 12 * 60)).dayOfWeek;
}

/** Instant of a Jerusalem local civil time on YYYY-MM-DD. */
export function jerusalemInstant(isoDate: string, timeMinutes: number, seconds = 0): Date {
  const [year, month, day] = isoDate.split('-').map(Number);
  const hour = Math.floor(timeMinutes / 60);
  const minute = timeMinutes % 60;
  let utc = Date.UTC(year, month - 1, day, hour, minute, seconds);
  for (let i = 0; i < 4; i += 1) {
    const parts = jerusalemParts(new Date(utc));
    const wanted = Date.UTC(year, month - 1, day, hour, minute, seconds);
    const got = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
    const delta = wanted - got;
    if (delta === 0) break;
    utc += delta;
  }
  return new Date(utc);
}

export function formatJerusalemIso(instant: Date): string {
  const parts = jerusalemParts(instant);
  const offsetMinutes = jerusalemOffsetMinutes(instant);
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMinutes);
  const offH = String(Math.floor(abs / 60)).padStart(2, '0');
  const offM = String(abs % 60).padStart(2, '0');
  const hh = String(parts.hour).padStart(2, '0');
  const mm = String(parts.minute).padStart(2, '0');
  const ss = String(parts.second).padStart(2, '0');
  return `${parts.date}T${hh}:${mm}:${ss}${sign}${offH}:${offM}`;
}

function jerusalemOffsetMinutes(instant: Date): number {
  const parts = jerusalemParts(instant);
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return Math.round((asUtc - instant.getTime()) / 60000);
}

export function parseIsoInstant(value: string): Date | null {
  const ms = Date.parse(value);
  if (Number.isNaN(ms)) return null;
  return new Date(ms);
}
