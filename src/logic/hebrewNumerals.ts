/**
 * Converts a number (1–999) to Hebrew letter numerals with geresh/gershayim.
 * Ported from HebrewNumerals.kt.
 *
 * Examples: 5 → "ה׳", 15 → "ט״ו", 26 → "כ״ו", 787 → "תשפ״ז"
 */

const hundreds: [number, string][] = [
  [400, 'ת'],
  [300, 'ש'],
  [200, 'ר'],
  [100, 'ק'],
];
const tens = ['', 'י', 'כ', 'ל', 'מ', 'נ', 'ס', 'ע', 'פ', 'צ'];
const units = ['', 'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט'];

export function formatHebrewNumeral(n: number): string {
  if (n < 1 || n > 999) return String(n);

  let letters = '';
  let rest = n;

  for (const [value, letter] of hundreds) {
    while (rest >= value) {
      letters += letter;
      rest -= value;
    }
  }

  if (rest === 15) {
    letters += 'טו';
  } else if (rest === 16) {
    letters += 'טז';
  } else {
    letters += tens[Math.floor(rest / 10)];
    letters += units[rest % 10];
  }

  if (letters.length === 1) {
    return letters + '׳';
  }
  return letters.slice(0, -1) + '״' + letters.slice(-1);
}

/** Hebrew leap years: 7 of every 19 years. */
export function isHebrewLeapYear(year: number): boolean {
  return (7 * year + 1) % 19 < 7;
}

/**
 * Month name for a Hebrew calendar month index.
 * Uses the Intl Hebrew calendar month indices (Tishri=0 … Elul=12).
 * Note: Intl numbers months from 1; adjust if needed at call site.
 */
export function hebrewMonthName(monthIndex: number, hebrewYear: number): string {
  const names: Record<number, string> = {
    0: 'תשרי',
    1: 'חשוון',
    2: 'כסלו',
    3: 'טבת',
    4: 'שבט',
    5: 'אדר א׳',
    6: isHebrewLeapYear(hebrewYear) ? "אדר ב׳" : 'אדר',
    7: 'ניסן',
    8: 'אייר',
    9: 'סיוון',
    10: 'תמוז',
    11: 'אב',
    12: 'אלול',
  };
  return names[monthIndex] ?? '';
}
