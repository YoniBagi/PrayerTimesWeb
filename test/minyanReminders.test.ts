import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import type { Minyan, PrayerKind } from '../src/data/models.ts';
import {
  applyLeadMinutesToReminders,
  canShowReminderBell,
  computeNotifyAt,
  dropMissedAfterClose,
  firstSlotForDate,
  minutesUntilMinyan,
  notificationBody,
  notificationTitle,
  parseLeadMinutes,
  parseReminders,
  reconcileReminders,
  type MinyanReminder,
} from '../src/logic/minyanReminders.ts';
import { formatJerusalemIso } from '../src/logic/jerusalemClock.ts';

function toTimeString(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}:${String(m).padStart(2, '0')}`;
}

const vectorsPath = fileURLToPath(
  new URL('../shared/test-data/minyan-reminder-vectors.json', import.meta.url),
);

interface Vectors {
  computeNotifyAt: {
    cases: {
      id: string;
      now: string;
      minyanAt: string;
      leadMinutes: number;
      notifyAt: string | null;
    }[];
  };
  canShowBell: {
    cases: {
      id: string;
      todayDayOfWeek: number;
      isTomorrowCard: boolean;
      minyanStarted: boolean;
      show: boolean;
    }[];
  };
  notificationCopy: {
    cases: {
      kind: PrayerKind;
      time: string;
      minutesUntil: number;
      places: string[];
      title: string;
      body: string;
    }[];
  };
  tomorrowFirstMinyan: {
    minyanim: Minyan[];
    cases: {
      id: string;
      tomorrow: string;
      firstKind: PrayerKind;
      firstTime: string;
      firstPlaces: string[];
    }[];
  };
  reconcile: {
    minyanim: Minyan[];
    cases: {
      id: string;
      now: string;
      allowLate: boolean;
      minyanim?: Minyan[];
      reminders: MinyanReminder[];
      remaining: MinyanReminder[];
      due: MinyanReminder[];
    }[];
  };
  leadMinutesChange: {
    cases: {
      id: string;
      now: string;
      leadMinutes: number;
      reminders: MinyanReminder[];
      updated: MinyanReminder[];
    }[];
  };
  dropMissedAfterClose: {
    now: string;
    reminders: MinyanReminder[];
    remaining: MinyanReminder[];
  };
}

const vectors = JSON.parse(readFileSync(vectorsPath, 'utf8')) as Vectors;

test('shared minyan-reminder-vectors.json timing rules', () => {
  for (const row of vectors.computeNotifyAt.cases) {
    const notifyAt = computeNotifyAt(new Date(row.minyanAt), new Date(row.now), row.leadMinutes);
    const actual = notifyAt ? formatJerusalemIso(notifyAt) : null;
    assert.equal(actual, row.notifyAt, row.id);
  }
});

test('shared minyan-reminder-vectors.json bell visibility', () => {
  for (const row of vectors.canShowBell.cases) {
    assert.equal(
      canShowReminderBell({
        todayDayOfWeek: row.todayDayOfWeek,
        isTomorrowCard: row.isTomorrowCard,
        minyanStarted: row.minyanStarted,
      }),
      row.show,
      row.id,
    );
  }
});

test('shared minyan-reminder-vectors.json notification wording', () => {
  for (const row of vectors.notificationCopy.cases) {
    assert.equal(notificationTitle(row.kind, row.time), row.title);
    assert.equal(notificationBody(row.minutesUntil, row.places), row.body);
  }
});

test('less than one minute remaining is the immediate notification case', () => {
  assert.equal(
    minutesUntilMinyan('2026-12-27', '10:30', new Date('2026-12-27T10:29:30+02:00')),
    0,
  );
  assert.equal(
    minutesUntilMinyan('2026-12-27', '10:30', new Date('2026-12-27T10:29:00+02:00')),
    1,
  );
});

test('shared minyan-reminder-vectors.json tomorrow card and 5:50 rule', () => {
  for (const row of vectors.tomorrowFirstMinyan.cases) {
    const slot = firstSlotForDate(vectors.tomorrowFirstMinyan.minyanim, row.tomorrow);
    assert.ok(slot, row.id);
    assert.equal(slot.kind, row.firstKind, row.id);
    assert.equal(toTimeString(slot.timeMinutes), row.firstTime, row.id);
    assert.deepEqual(slot.places.map(place => place.name), row.firstPlaces, row.id);
  }
});

test('shared minyan-reminder-vectors.json reconcile time changes, deletion, and lateness', () => {
  for (const row of vectors.reconcile.cases) {
    const result = reconcileReminders(
      row.reminders,
      row.minyanim ?? vectors.reconcile.minyanim,
      new Date(row.now),
      row.allowLate,
    );
    assert.deepEqual(result.reminders, row.remaining, `${row.id} remaining`);
    assert.deepEqual(result.due, row.due, `${row.id} due`);
  }
});

test('shared minyan-reminder-vectors.json lead-minute changes', () => {
  for (const row of vectors.leadMinutesChange.cases) {
    const updated = applyLeadMinutesToReminders(
      row.reminders,
      row.leadMinutes,
      new Date(row.now),
    );
    assert.deepEqual(updated, row.updated, row.id);
  }
});

test('shared minyan-reminder-vectors.json closed-site missed reminders', () => {
  const remaining = dropMissedAfterClose(
    vectors.dropMissedAfterClose.reminders,
    new Date(vectors.dropMissedAfterClose.now),
  );
  assert.deepEqual(remaining, vectors.dropMissedAfterClose.remaining);
});

test('stored reminder JSON keeps the shared shape', () => {
  const stored = vectors.leadMinutesChange.cases[0].reminders;
  const raw = JSON.stringify(stored);
  assert.deepEqual(parseReminders(raw), stored);
  assert.equal(parseLeadMinutes(null), 5);
  assert.equal(parseLeadMinutes('0'), 1);
  assert.equal(parseLeadMinutes('90'), 60);
});
