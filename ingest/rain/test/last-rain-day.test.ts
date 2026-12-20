import assert from "node:assert/strict";
import { test } from "node:test";
import { lastPublishedRainDay, type DailyPoint } from "../src/calc.ts";
import { buildIngestPlan, type PreviousState } from "../src/pipeline.ts";
import { planToUpdate } from "../src/rtdb.ts";
import { dayCutoffLocal, partialRainDayLabel } from "../src/time.ts";

const months = Object.fromEntries(Array.from({ length: 12 }, (_, index) => [index + 1, 1]));
const normals = {
  121: { annualMm: 533.81, months, sheetStationId: 138947 },
  74: { annualMm: 525.65, months, sheetStationId: 140201 },
};

function point(date: string, rd: number | null, ra = 10): DailyPoint {
  return { date, rd, ra, ap: 8, rpp: 80, rps: 2 };
}

function previous(): PreviousState {
  return {
    summary: {
      121: {
        seasonToDateMm: 100,
        last24hMm: 1,
        last24hCoverage: 1,
        last24hFrom: "2026-12-15T16:00:00+02:00",
        recentCollectionStartedAt: "2026-12-01T00:00:00Z",
        lastMeasurementAt: "2026-12-15T21:50:00+02:00",
        lastRainDayMm: 1,
        lastRainDayDate: "2026-12-14",
        status: "ok",
      },
      74: { seasonToDateMm: 80, status: "ok" },
    },
    forecast: null,
    lastSeasonRa: { 121: null, 74: null },
  };
}

function forecast(now: Date) {
  return {
    fetchedAt: now.toISOString(),
    daily: [],
    hourly: [],
    total7dMm: 0,
  };
}

test("lastPublishedRainDay excludes the still-open IMS opening date and returns the closing date", () => {
  const points = [
    point("2026-12-13", 1.2),
    point("2026-12-14", 4.25),
    point("2026-12-15", 9),
    point("2026-12-16", 8),
  ];
  assert.deepEqual(lastPublishedRainDay(points, "2026-12-16"), { mm: 4.3, date: "2026-12-15" });
  assert.deepEqual(lastPublishedRainDay(points, "2026-12-15"), { mm: 1.2, date: "2026-12-14" });
});

test("lastPublishedRainDay skips a closed day whose RD is null and returns nulls when none remain", () => {
  const points = [point("2026-12-13", 2.2), point("2026-12-14", null), point("2026-12-15", 9)];
  assert.deepEqual(lastPublishedRainDay(points, "2026-12-16"), { mm: 2.2, date: "2026-12-14" });
  assert.deepEqual(lastPublishedRainDay([point("2026-12-15", 3)], "2026-12-16"), { mm: null, date: null });
  assert.deepEqual(lastPublishedRainDay([], "2026-12-16"), { mm: null, date: null });
});

test("an in-progress rain day is never written as lastRainDay", async () => {
  const afterCutoff = new Date("2026-12-15T22:00:00+02:00");
  assert.equal(partialRainDayLabel(afterCutoff), "2026-12-16");
  const beforeCutoff = new Date("2026-12-16T07:00:00+02:00");
  assert.equal(partialRainDayLabel(beforeCutoff), "2026-12-16");

  const points = [
    point("2026-12-14", 1.1),
    point("2026-12-15", 6.4),
    point("2026-12-16", 8),
  ];
  const closed = await buildIngestPlan({
    now: afterCutoff,
    previous: previous(),
    normals,
    sourceName: "ims-site",
    sources: {
      daily: async () => ({ stations: { 121: { points }, 74: { points } } }),
      stations: async () => [],
      forecast: async () => forecast(afterCutoff),
    },
  });
  assert.equal(closed.stations[121].set.lastRainDayMm, 1.1);
  assert.equal(closed.stations[121].set.lastRainDayDate, "2026-12-15");

  const stillOpen = await buildIngestPlan({
    now: beforeCutoff,
    previous: previous(),
    normals,
    sourceName: "ims-site",
    sources: {
      daily: async () => ({ stations: { 121: { points }, 74: { points } } }),
      stations: async () => [],
      forecast: async () => forecast(beforeCutoff),
    },
  });
  assert.equal(stillOpen.stations[121].set.lastRainDayMm, 1.1);
  assert.equal(stillOpen.stations[121].set.lastRainDayDate, "2026-12-15");
});

test("dayCutoffLocal follows lastRainDayDate across a DST change", async () => {
  const winterNow = new Date("2026-12-15T22:00:00+02:00");
  const winter = await buildIngestPlan({
    now: winterNow,
    previous: previous(),
    normals,
    sourceName: "ims-site",
    sources: {
      daily: async () => ({
        stations: {
          121: { points: [point("2026-12-14", 1)] },
          74: { points: [point("2026-12-14", 0)] },
        },
      }),
      stations: async () => [],
      forecast: async () => forecast(winterNow),
    },
  });
  assert.equal(winter.stations[121].set.lastRainDayDate, "2026-12-15");
  assert.equal(winter.stations[121].set.dayCutoffLocal, "08:00");
  assert.equal(dayCutoffLocal("2026-12-15"), "08:00");

  const afterDstEnd = new Date("2026-10-26T12:00:00+02:00");
  const dst = await buildIngestPlan({
    now: afterDstEnd,
    previous: previous(),
    normals,
    sourceName: "ims-site",
    sources: {
      daily: async () => ({
        stations: {
          121: { points: [point("2026-10-23", 3.2)] },
          74: { points: [point("2026-10-23", 1)] },
        },
      }),
      stations: async () => [],
      forecast: async () => forecast(afterDstEnd),
    },
  });
  assert.equal(dst.stations[121].set.lastRainDayDate, "2026-10-24");
  assert.equal(dst.stations[121].set.dayCutoffLocal, "09:00");
  assert.equal(dayCutoffLocal("2026-10-24"), "09:00");
  assert.equal(dayCutoffLocal("2026-10-26"), "08:00");
});

test("the RTDB update nulls retired 24h summary fields and deletes raw10", async () => {
  const now = new Date("2026-12-15T22:00:00+02:00");
  const plan = await buildIngestPlan({
    now,
    previous: previous(),
    normals,
    sourceName: "ims-site",
    sources: {
      daily: async () => ({
        stations: {
          121: { points: [point("2026-12-14", 1.5)] },
          74: { points: [point("2026-12-14", 0)] },
        },
      }),
      stations: async () => [],
      forecast: async () => forecast(now),
    },
  });
  const update = planToUpdate(plan);
  assert.equal(update.raw10, null);
  for (const id of [121, 74]) {
    assert.equal(update[`summary/${id}/last24hMm`], null);
    assert.equal(update[`summary/${id}/last24hCoverage`], null);
    assert.equal(update[`summary/${id}/last24hFrom`], null);
    assert.equal(update[`summary/${id}/recentCollectionStartedAt`], null);
    assert.equal(update[`summary/${id}/lastMeasurementAt`], null);
  }
  assert.equal(update["summary/121/lastRainDayMm"], 1.5);
  assert.equal(update["summary/121/lastRainDayDate"], "2026-12-15");
  assert.equal(Object.keys(update).some((key) => key.startsWith("raw10/")), false);
});
