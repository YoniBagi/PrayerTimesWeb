/**
 * Shared minyan-reminder rules. Pure: no React, no DOM, no Firebase.
 * Keep this file aligned with the Android app and minyan-reminder-vectors.json.
 */

import type { Minyan, PrayerKind, PrayerPlace, PrayerSlot } from '../data/models.ts';
import { strings } from '../strings/he.ts';
import {
  addDays,
  dayOfWeekForDate,
  formatJerusalemIso,
  jerusalemDate,
  jerusalemDayOfWeek,
  jerusalemInstant,
  parseIsoInstant,
} from './jerusalemClock.ts';

const KIND_DISPLAY: Record<PrayerKind, string> = {
  sahrit: 'שחרית',
  mincha: 'מנחה',
  arvit: 'ערבית',
};

function toTimeString(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}:${String(m).padStart(2, '0')}`;
}

function applyTorahReadingRule(minyan: Minyan, dayOfWeek: number): Minyan {
  if (dayOfWeek !== 1 && dayOfWeek !== 4) return minyan;
  if (minyan.kind !== 'sahrit') return minyan;
  if (minyan.timeMinutes !== 360) return minyan;
  if (minyan.place !== 'שערי ציון' && minyan.place !== 'מרכזי') return minyan;
  return { ...minyan, timeMinutes: 350 };
}

function groupIntoSlots(minyanim: Minyan[]): PrayerSlot[] {
  const map = new Map<string, { kind: PrayerKind; timeMinutes: number; places: PrayerPlace[] }>();
  for (const minyan of minyanim) {
    const key = `${minyan.kind}:${minyan.timeMinutes}`;
    if (!map.has(key)) {
      map.set(key, { kind: minyan.kind, timeMinutes: minyan.timeMinutes, places: [] });
    }
    map.get(key)!.places.push({
      name: minyan.place,
      navUri: minyan.navUri ?? '',
    });
  }
  const kindOrder: PrayerKind[] = ['sahrit', 'mincha', 'arvit'];
  return Array.from(map.values()).sort((a, b) => {
    if (a.timeMinutes !== b.timeMinutes) return a.timeMinutes - b.timeMinutes;
    return kindOrder.indexOf(a.kind) - kindOrder.indexOf(b.kind);
  });
}

export const DEFAULT_LEAD_MINUTES = 5;
export const MIN_LEAD_MINUTES = 1;
export const MAX_LEAD_MINUTES = 60;
export const REMINDERS_STORAGE_KEY = 'sorek.minyanReminders';
export const LEAD_MINUTES_STORAGE_KEY = 'sorek.minyanReminderLeadMinutes';
export const SITE_OPEN_STORAGE_KEY = 'sorek.siteStayedOpen';

export interface MinyanReminder {
  date: string;
  kind: PrayerKind;
  time: string;
  places: string[];
  notifyAt: string;
}

export interface ReminderTarget {
  date: string;
  kind: PrayerKind;
  timeMinutes: number;
  places: string[];
}

export function clampLeadMinutes(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_LEAD_MINUTES;
  return Math.min(MAX_LEAD_MINUTES, Math.max(MIN_LEAD_MINUTES, Math.round(value)));
}

export function slotsForDate(minyanim: Minyan[], isoDate: string): PrayerSlot[] {
  const dayOfWeek = dayOfWeekForDate(isoDate);
  const adjusted = minyanim.map(minyan => applyTorahReadingRule(minyan, dayOfWeek));
  return groupIntoSlots(adjusted);
}

export function firstSlotForDate(minyanim: Minyan[], isoDate: string): PrayerSlot | null {
  return slotsForDate(minyanim, isoDate)[0] ?? null;
}

export function reminderKey(date: string, kind: PrayerKind, time: string): string {
  return `${date}|${kind}|${time}`;
}

export function reminderKeyOf(reminder: Pick<MinyanReminder, 'date' | 'kind' | 'time'>): string {
  return reminderKey(reminder.date, reminder.kind, reminder.time);
}

export function targetKey(target: ReminderTarget): string {
  return reminderKey(target.date, target.kind, toTimeString(target.timeMinutes));
}

export function minyanInstant(date: string, timeMinutes: number): Date {
  return jerusalemInstant(date, timeMinutes);
}

export function hasMinyanStarted(date: string, timeMinutes: number, now: Date): boolean {
  return now.getTime() >= minyanInstant(date, timeMinutes).getTime();
}

/**
 * Notification instant for a minyan.
 * Default: lead minutes before. If fewer minutes remain than the lead time
 * but at least one minute remains, fire one minute before. If less than one
 * minute remains, fire immediately. A started minyan cannot be scheduled.
 */
export function computeNotifyAt(
  minyanAt: Date,
  now: Date,
  leadMinutes: number,
): Date | null {
  const remainingMs = minyanAt.getTime() - now.getTime();
  if (remainingMs <= 0) return null;
  const lead = clampLeadMinutes(leadMinutes);
  if (remainingMs < 60_000) return new Date(now.getTime());
  if (remainingMs < lead * 60_000) return new Date(minyanAt.getTime() - 60_000);
  return new Date(minyanAt.getTime() - lead * 60_000);
}

export function canShowReminderBell(input: {
  todayDayOfWeek: number;
  isTomorrowCard: boolean;
  minyanStarted: boolean;
}): boolean {
  if (input.todayDayOfWeek === 6) return false;
  if (input.isTomorrowCard && input.todayDayOfWeek === 5) return false;
  if (!input.isTomorrowCard && input.minyanStarted) return false;
  return true;
}

export function reminderTargetForSlot(
  slot: PrayerSlot,
  date: string,
): ReminderTarget {
  return {
    date,
    kind: slot.kind,
    timeMinutes: slot.timeMinutes,
    places: slot.places.map(place => place.name),
  };
}

export function scheduledNotifyAt(minyanAt: Date, leadMinutes: number): Date {
  return new Date(minyanAt.getTime() - clampLeadMinutes(leadMinutes) * 60_000);
}

export function buildReminder(
  target: ReminderTarget,
  now: Date,
  leadMinutes: number,
  mode: 'activate' | 'reschedule' = 'activate',
): MinyanReminder | null {
  const minyanAt = minyanInstant(target.date, target.timeMinutes);
  if (now.getTime() >= minyanAt.getTime()) return null;
  const notifyAt = mode === 'activate'
    ? computeNotifyAt(minyanAt, now, leadMinutes)
    : scheduledNotifyAt(minyanAt, leadMinutes);
  if (!notifyAt) return null;
  return {
    date: target.date,
    kind: target.kind,
    time: toTimeString(target.timeMinutes),
    places: [...target.places],
    notifyAt: formatJerusalemIso(notifyAt),
  };
}

export function notificationTitle(kind: PrayerKind, time: string): string {
  return `${KIND_DISPLAY[kind]} ב-${time}`;
}

export function notificationBody(minutesUntil: number, places: string[]): string {
  const synagogueList = places.join(', ');
  if (minutesUntil <= 0) {
    return `${strings.reminder_notification_now} · ${synagogueList}`;
  }
  if (minutesUntil === 1) {
    return `${strings.reminder_notification_one_minute} · ${synagogueList}`;
  }
  return `${strings.reminder_notification_minutes_prefix} ${minutesUntil} ${strings.reminder_notification_minutes_suffix} · ${synagogueList}`;
}

export function minutesUntilMinyan(date: string, time: string, now: Date): number {
  const timeMinutes = parseTime(time);
  if (timeMinutes === null) return 0;
  const remainingMs = minyanInstant(date, timeMinutes).getTime() - now.getTime();
  if (remainingMs < 60_000) return 0;
  return Math.ceil(remainingMs / 60_000);
}

function parseTime(time: string): number | null {
  const parts = time.trim().split(':');
  if (parts.length !== 2) return null;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

function placesOverlap(a: string[], b: string[]): number {
  const set = new Set(b);
  return a.filter(place => set.has(place)).length;
}

export function findSlotForReminder(reminder: MinyanReminder, slots: PrayerSlot[]): PrayerSlot | null {
  const sameKind = slots.filter(slot => slot.kind === reminder.kind);
  const timeMinutes = parseTime(reminder.time);
  if (timeMinutes !== null) {
    const exactTime = sameKind.find(slot => slot.timeMinutes === timeMinutes);
    if (exactTime) {
      const overlap = placesOverlap(reminder.places, exactTime.places.map(place => place.name));
      if (reminder.places.length === 0 || overlap > 0) return exactTime;
    }
  }
  let best: PrayerSlot | null = null;
  let bestOverlap = 0;
  for (const slot of sameKind) {
    const overlap = placesOverlap(reminder.places, slot.places.map(p => p.name));
    if (overlap > bestOverlap) {
      best = slot;
      bestOverlap = overlap;
    }
  }
  return bestOverlap > 0 ? best : null;
}

export function applyLeadMinutesToReminders(
  reminders: MinyanReminder[],
  leadMinutes: number,
  now: Date,
): MinyanReminder[] {
  return reminders.flatMap(reminder => {
    const timeMinutes = parseTime(reminder.time);
    if (timeMinutes === null) return [];
    if (hasMinyanStarted(reminder.date, timeMinutes, now)) return [];
    const rebuilt = buildReminder(
      {
        date: reminder.date,
        kind: reminder.kind,
        timeMinutes,
        places: reminder.places,
      },
      now,
      leadMinutes,
      'reschedule',
    );
    return rebuilt ? [rebuilt] : [];
  });
}

function reminderFromSlot(
  reminder: MinyanReminder,
  slot: PrayerSlot,
): MinyanReminder | null {
  const timeMinutes = parseTime(reminder.time);
  if (timeMinutes === null) return null;
  const oldMinyanAt = minyanInstant(reminder.date, timeMinutes);
  const newMinyanAt = minyanInstant(reminder.date, slot.timeMinutes);
  const oldNotifyAt = parseIsoInstant(reminder.notifyAt);
  if (!oldNotifyAt) return null;

  const notifyAt = new Date(oldNotifyAt.getTime() + (newMinyanAt.getTime() - oldMinyanAt.getTime()));

  return {
    date: reminder.date,
    kind: slot.kind,
    time: toTimeString(slot.timeMinutes),
    places: slot.places.map(place => place.name),
    notifyAt: formatJerusalemIso(notifyAt),
  };
}

export interface ReconcileResult {
  reminders: MinyanReminder[];
  due: MinyanReminder[];
}

/**
 * Move reminders with changed minyan times, drop removed or passed minyanim,
 * and collect reminders whose notification time has arrived.
 * `allowLate` is false when the page loaded after the site was closed.
 */
export function reconcileReminders(
  reminders: MinyanReminder[],
  minyanim: Minyan[],
  now: Date,
  allowLate: boolean,
): ReconcileResult {
  const next: MinyanReminder[] = [];
  const due: MinyanReminder[] = [];

  for (const reminder of reminders) {
    const slots = slotsForDate(minyanim, reminder.date);
    const slot = findSlotForReminder(reminder, slots);
    if (!slot) continue;
    if (hasMinyanStarted(reminder.date, slot.timeMinutes, now)) continue;

    const updated = reminderFromSlot(reminder, slot);
    if (!updated) continue;

    const notifyAt = parseIsoInstant(updated.notifyAt);
    if (!notifyAt) continue;

    if (now.getTime() >= notifyAt.getTime()) {
      if (allowLate) due.push(updated);
      continue;
    }
    next.push(updated);
  }

  return { reminders: next, due };
}

export function dropMissedAfterClose(
  reminders: MinyanReminder[],
  now: Date,
): MinyanReminder[] {
  return reminders.filter(reminder => {
    const notifyAt = parseIsoInstant(reminder.notifyAt);
    if (!notifyAt) return false;
    return now.getTime() < notifyAt.getTime();
  });
}

export function parseReminders(raw: string | null): MinyanReminder[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap(item => {
      if (!item || typeof item !== 'object') return [];
      const row = item as Record<string, unknown>;
      if (typeof row.date !== 'string' || typeof row.kind !== 'string' || typeof row.time !== 'string') return [];
      if (row.kind !== 'sahrit' && row.kind !== 'mincha' && row.kind !== 'arvit') return [];
      if (typeof row.notifyAt !== 'string') return [];
      const places = Array.isArray(row.places)
        ? row.places.filter((place): place is string => typeof place === 'string')
        : [];
      return [{
        date: row.date,
        kind: row.kind,
        time: row.time,
        places,
        notifyAt: row.notifyAt,
      }];
    });
  } catch {
    return [];
  }
}

export function parseLeadMinutes(raw: string | null): number {
  if (raw === null || raw.trim() === '') return DEFAULT_LEAD_MINUTES;
  return clampLeadMinutes(Number(raw));
}

export function tomorrowDate(now: Date = new Date()): string {
  return addDays(jerusalemDate(now), 1);
}

export function todayDate(now: Date = new Date()): string {
  return jerusalemDate(now);
}

export function todayDayOfWeek(now: Date = new Date()): number {
  return jerusalemDayOfWeek(now);
}
