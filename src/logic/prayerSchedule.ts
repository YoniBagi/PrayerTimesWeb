/**
 * Pure business-logic for prayer-time computation.
 * Ported from PrayerSchedule.kt — no React dependencies.
 */

import type { Minyan, PrayerKind, PrayerPlace, PrayerSlot, PrayersUiState } from '../data/models';
import { navigationUri } from './navigation';

// ---------------------------------------------------------------------------
// Time helpers
// ---------------------------------------------------------------------------

export function parseTimeMinutes(time: string): number | null {
  const parts = time.trim().split(':');
  if (parts.length !== 2) return null;
  const h = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  if (isNaN(h) || isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

export function toTimeString(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}:${String(m).padStart(2, '0')}`;
}

/**
 * Human-readable countdown label.
 * < -60 → "מחר", 0 → "עכשיו", < 60 → "בעוד N דקות", else hours + minutes.
 */
export function countdownLabel(minutesUntil: number): string {
  if (minutesUntil < -60) return 'מחר';
  if (minutesUntil <= 0) return 'עכשיו';
  if (minutesUntil < 60) return `בעוד ${minutesUntil} דקות`;
  const h = Math.floor(minutesUntil / 60);
  const m = minutesUntil % 60;
  if (m === 0) return `בעוד ${h} שעות`;
  return `בעוד ${h}שע' ו${m}ד'`;
}

// ---------------------------------------------------------------------------
// Torah-reading rule (Monday & Thursday)
// ---------------------------------------------------------------------------

/**
 * On Mon/Thu, the 6:00 Shacharit minyan at שערי ציון and מרכזי starts at 5:50.
 * dayOfWeek: 0=Sunday … 6=Saturday
 */
export function applyTorahReadingRule(minyan: Minyan, dayOfWeek: number): Minyan {
  if (dayOfWeek !== 1 && dayOfWeek !== 4) return minyan; // 1=Mon, 4=Thu
  if (minyan.kind !== 'sahrit') return minyan;
  if (minyan.timeMinutes !== 360) return minyan; // only the 6:00 minyanim
  if (minyan.place !== 'שערי ציון' && minyan.place !== 'מרכזי') return minyan;
  return { ...minyan, timeMinutes: 350 }; // → 5:50
}

// ---------------------------------------------------------------------------
// Grouping
// ---------------------------------------------------------------------------

/**
 * Groups a flat list of Minyan objects into PrayerSlot objects
 * keyed by (kind, timeMinutes), sorted by time.
 */
export function groupIntoSlots(minyanim: Minyan[]): PrayerSlot[] {
  const map = new Map<string, { kind: PrayerKind; timeMinutes: number; places: PrayerPlace[] }>();

  for (const m of minyanim) {
    const key = `${m.kind}:${m.timeMinutes}`;
    if (!map.has(key)) {
      map.set(key, { kind: m.kind, timeMinutes: m.timeMinutes, places: [] });
    }
    map.get(key)!.places.push({
      name: m.place,
      navUri: navigationUri(m.place, m.navUri),
    });
  }

  const kindOrder: PrayerKind[] = ['sahrit', 'mincha', 'arvit'];
  return Array.from(map.values()).sort((a, b) => {
    if (a.timeMinutes !== b.timeMinutes) return a.timeMinutes - b.timeMinutes;
    return kindOrder.indexOf(a.kind) - kindOrder.indexOf(b.kind);
  });
}

// ---------------------------------------------------------------------------
// Next-slot index
// ---------------------------------------------------------------------------

/**
 * Returns the index of the first slot with timeMinutes >= nowMinutes.
 * Returns 0 if all slots are in the past (wraps to show first prayer, labelled "מחר").
 */
export function nextSlotIndex(slots: PrayerSlot[], nowMinutes: number): number {
  const idx = slots.findIndex(s => s.timeMinutes >= nowMinutes);
  return idx < 0 ? 0 : idx;
}

// ---------------------------------------------------------------------------
// Composite builder
// ---------------------------------------------------------------------------

/** Applies the weekday Torah-reading rule and groups minyanim into slots. */
export function buildSlotsForDay(minyanim: Minyan[], dayOfWeek: number): PrayerSlot[] {
  return groupIntoSlots(minyanim.map(minyan => applyTorahReadingRule(minyan, dayOfWeek)));
}

/** Applies rules, groups into slots, and builds the full PrayersUiState. */
export function buildPrayersUiState(
  minyanim: Minyan[],
  nowMinutes: number,
  dayOfWeek: number
): PrayersUiState {
  const slots = buildSlotsForDay(minyanim, dayOfWeek);
  const nextIdx = nextSlotIndex(slots, nowMinutes);
  const defaultKind = slots[nextIdx]?.kind ?? 'sahrit';
  return {
    slots,
    nextSlotIndex: nextIdx,
    defaultKind,
    isShabbat: dayOfWeek === 6, // 6 = Saturday
    nowMinutes,
  };
}

// ---------------------------------------------------------------------------
// Lesson sorting
// ---------------------------------------------------------------------------

function lessonSortKey(time: string): number {
  return parseTimeMinutes(time.split('-')[0].trim()) ?? Number.MAX_SAFE_INTEGER;
}

export function sortLessons(lessons: import('../data/models').Lesson[]): import('../data/models').Lesson[] {
  return [...lessons].sort((a, b) => {
    const sa = lessonSortKey(a.time);
    const sb = lessonSortKey(b.time);
    if (sa === Number.MAX_SAFE_INTEGER && sb === Number.MAX_SAFE_INTEGER) return 0;
    if (sa === Number.MAX_SAFE_INTEGER) return 1;
    if (sb === Number.MAX_SAFE_INTEGER) return -1;
    return sa - sb;
  });
}
