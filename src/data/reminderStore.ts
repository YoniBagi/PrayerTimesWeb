import {
  LEAD_MINUTES_STORAGE_KEY,
  REMINDERS_STORAGE_KEY,
  SITE_OPEN_STORAGE_KEY,
  parseLeadMinutes,
  parseReminders,
  type MinyanReminder,
} from '../logic/minyanReminders';

export function readReminders(storage: Pick<Storage, 'getItem'> = localStorage): MinyanReminder[] {
  return parseReminders(storage.getItem(REMINDERS_STORAGE_KEY));
}

export function writeReminders(
  reminders: MinyanReminder[],
  storage: Pick<Storage, 'setItem'> = localStorage,
): void {
  storage.setItem(REMINDERS_STORAGE_KEY, JSON.stringify(reminders));
}

export function readLeadMinutes(storage: Pick<Storage, 'getItem'> = localStorage): number {
  return parseLeadMinutes(storage.getItem(LEAD_MINUTES_STORAGE_KEY));
}

export function writeLeadMinutes(
  minutes: number,
  storage: Pick<Storage, 'setItem'> = localStorage,
): void {
  storage.setItem(LEAD_MINUTES_STORAGE_KEY, String(minutes));
}

export function siteStayedOpen(storage: Pick<Storage, 'getItem'> = sessionStorage): boolean {
  return storage.getItem(SITE_OPEN_STORAGE_KEY) === '1';
}

export function markSiteOpen(storage: Pick<Storage, 'setItem'> = sessionStorage): void {
  storage.setItem(SITE_OPEN_STORAGE_KEY, '1');
}
