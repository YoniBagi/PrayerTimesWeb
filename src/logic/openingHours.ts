/**
 * Best-effort interpretation of the free-form opening_hours map.
 * Ported from OpeningHours.kt.
 *
 * dayOfWeek: 0 = Sunday … 6 = Saturday (JS convention).
 */

export type HoursStatus =
  | { type: 'open'; closesAt: number }
  | { type: 'closed'; opensLaterTodayAt: number | null }
  | { type: 'unknown' };

const dayNames: Record<string, number> = {
  ראשון: 0, שני: 1, שלישי: 2, רביעי: 3, חמישי: 4, שישי: 5, שבת: 6,
  sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6,
  sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6,
};

const dayLetters: Record<string, number> = { א: 0, ב: 1, ג: 2, ד: 3, ה: 4, ו: 5, ש: 6 };

const rangeRegex = /(\d{1,2}):(\d{2})\s*[-–]\s*(\d{1,2}):(\d{2})/g;

function singleDay(text: string): number | null {
  const known = dayNames[text];
  if (known !== undefined) return known;
  if (text.length === 1 && dayLetters[text] !== undefined) return dayLetters[text];
  return null;
}

/** Days covered by a key such as "א", "א'", "יום ראשון", "שבת", or range "א-ה". */
export function daysForKey(key: string): number[] {
  const clean = key
    .replace(/['׳"״]/g, '')
    .replace('יום', '')
    .trim()
    .toLowerCase();

  const sides = clean.split(/[-–]/).map(s => s.trim());
  if (sides.length === 2) {
    const from = singleDay(sides[0]);
    const to = singleDay(sides[1]);
    if (from !== null && to !== null && from <= to) {
      return Array.from({ length: to - from + 1 }, (_, i) => from + i);
    }
  }
  const d = singleDay(clean);
  return d !== null ? [d] : [];
}

export function sortKey(key: string): number {
  const days = daysForKey(key);
  return days.length > 0 ? Math.min(...days) : Number.MAX_SAFE_INTEGER;
}

function minutesToTime(h: string, m: string): number | null {
  const hour = parseInt(h, 10);
  const minute = parseInt(m, 10);
  if (isNaN(hour) || isNaN(minute) || hour < 0 || hour > 24 || minute < 0 || minute > 59) return null;
  return hour * 60 + minute;
}

function isWithin(now: number, start: number, end: number): boolean {
  return end > start ? now >= start && now < end : now >= start || now < end;
}

export function hoursStatus(
  hours: Record<string, string>,
  dayOfWeek: number,
  nowMinutes: number
): HoursStatus {
  if (Object.keys(hours).length === 0) return { type: 'unknown' };

  const byDays = Object.entries(hours).map(([key, value]) => ({ days: daysForKey(key), value }));
  if (byDays.some(e => e.days.length === 0)) return { type: 'unknown' };

  const todays = byDays.filter(e => e.days.includes(dayOfWeek)).map(e => e.value);
  if (todays.length === 0) return { type: 'closed', opensLaterTodayAt: null };

  const ranges: [number, number][] = [];
  for (const value of todays) {
    const found: [number, number][] = [];
    let match: RegExpExecArray | null;
    const re = new RegExp(rangeRegex.source, 'g');
    while ((match = re.exec(value)) !== null) {
      const start = minutesToTime(match[1], match[2]);
      const end = minutesToTime(match[3], match[4]);
      if (start !== null && end !== null) found.push([start, end]);
    }
    if (found.length === 0 && !value.includes('סגור')) return { type: 'unknown' };
    ranges.push(...found);
  }

  for (const [start, end] of ranges) {
    if (isWithin(nowMinutes, start, end)) return { type: 'open', closesAt: end };
  }

  const nextOpening = ranges.map(([start]) => start).filter(t => t > nowMinutes);
  const opensLaterTodayAt = nextOpening.length > 0 ? Math.min(...nextOpening) : null;
  return { type: 'closed', opensLaterTodayAt };
}
