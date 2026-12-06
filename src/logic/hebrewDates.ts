/**
 * Hebrew date and greeting utilities.
 * Uses Intl with the Hebrew calendar ('he-u-ca-hebrew') — no external library needed.
 * All dates are computed in Asia/Jerusalem timezone.
 */

import { formatHebrewNumeral } from './hebrewNumerals';

const TZ = 'Asia/Jerusalem';

/** "יום שלישי, 17 בנובמבר" */
export function civilDate(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('he-IL', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: TZ,
  }).format(date);
}

/**
 * "כ״ו בחשוון תשפ״ז" — Hebrew calendar date.
 * Uses Intl Hebrew calendar directly; falls back to empty string on error.
 */
export function hebrewDate(date: Date = new Date()): string {
  try {
    // Intl Hebrew calendar gives us the parts we need.
    const parts = new Intl.DateTimeFormat('he-u-ca-hebrew', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: TZ,
    }).formatToParts(date);

    const rawDay = parts.find(p => p.type === 'day')?.value ?? '';
    const rawMonth = parts.find(p => p.type === 'month')?.value ?? '';
    const rawYear = parts.find(p => p.type === 'year')?.value ?? '';

    // Extract numeric day (may be "כ״ו" already from Intl, or a plain number)
    const dayNum = parseInt(rawDay.replace(/[^\d]/g, ''), 10);
    const dayGematria = !isNaN(dayNum) && dayNum >= 1 && dayNum <= 30
      ? formatHebrewNumeral(dayNum)
      : rawDay;

    // Extract numeric year (Intl may return "תשפ״ז" or a 4-digit number like 5787)
    const yearNum = parseInt(rawYear.replace(/[^\d]/g, ''), 10);
    const yearMod = yearNum > 1000 ? yearNum % 1000 : yearNum;
    const yearGematria = !isNaN(yearMod) && yearMod >= 1 && yearMod <= 999
      ? formatHebrewNumeral(yearMod)
      : rawYear;

    return `${dayGematria} ב${rawMonth} ${yearGematria}`;
  } catch {
    return '';
  }
}

/**
 * Greeting based on the current Jerusalem hour.
 * Returns { greeting, icon } where icon is a Material Symbol name.
 */
export function timeGreeting(nowMinutes?: number): { greeting: string; icon: string } {
  const hour = nowMinutes !== undefined
    ? Math.floor(nowMinutes / 60)
    : new Date(new Date().toLocaleString('en', { timeZone: TZ })).getHours();

  if (hour >= 5 && hour < 12) return { greeting: 'בוקר טוב', icon: 'wb_twilight' };
  if (hour >= 12 && hour < 17) return { greeting: 'צהריים טובים', icon: 'wb_sunny' };
  if (hour >= 17 && hour < 21) return { greeting: 'ערב טוב', icon: 'wb_twilight' };
  return { greeting: 'לילה טוב', icon: 'nights_stay' };
}

/** Current minutes since midnight in Jerusalem timezone. */
export function jerusalemNowMinutes(): number {
  const now = new Date();
  const jNow = new Date(now.toLocaleString('en', { timeZone: TZ }));
  return jNow.getHours() * 60 + jNow.getMinutes();
}

/** Current day of week in Jerusalem (0 = Sunday, 6 = Saturday). */
export function jerusalemDayOfWeek(): number {
  const now = new Date();
  return new Date(now.toLocaleString('en', { timeZone: TZ })).getDay();
}

/**
 * Returns the LessonDayKey for today (Jerusalem time).
 * Returns 'sunday' on Saturday (show coming week).
 */
export function todayLessonDay(): import('../data/models').LessonDayKey {
  const dow = jerusalemDayOfWeek();
  const map: import('../data/models').LessonDayKey[] = [
    'sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday',
  ];
  return map[dow] ?? 'sunday'; // Saturday (6) → 'sunday' (index 6 is undefined → default)
}

/**
 * Returns the Date objects for each day of the current lesson week
 * (Sunday–Friday; on Saturday, the coming week is shown).
 */
export function lessonWeekDates(): Record<import('../data/models').LessonDayKey, Date> {
  const days: import('../data/models').LessonDayKey[] = [
    'sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday',
  ];
  const now = new Date();
  const jNow = new Date(now.toLocaleString('en', { timeZone: TZ }));
  const dow = jNow.getDay(); // 0=Sun..6=Sat

  // Sunday offset for the current week (or next week on Saturday)
  const daysFromSunday = dow === 6 ? -6 : dow; // Saturday: use next week's Sunday
  const sunday = new Date(jNow);
  sunday.setDate(jNow.getDate() - daysFromSunday + (dow === 6 ? 7 : 0));
  sunday.setHours(0, 0, 0, 0);

  const result = {} as Record<import('../data/models').LessonDayKey, Date>;
  days.forEach((day, i) => {
    const d = new Date(sunday);
    d.setDate(sunday.getDate() + i);
    result[day] = d;
  });
  return result;
}
