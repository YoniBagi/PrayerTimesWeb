import assert from "node:assert/strict";
import { test } from "node:test";
import type { DailyPoint } from "../src/calc.ts";
import { buildIngestPlan, type PreviousState } from "../src/pipeline.ts";
import { readPrevious } from "../src/rtdb.ts";

const months = Object.fromEntries(Array.from({ length: 12 }, (_, index) => [index + 1, 1]));
const normals = {
  121: { annualMm: 533.81, months, sheetStationId: 138947 },
  74: { annualMm: 525.65, months, sheetStationId: 140201 },
};

function point(date: string, ra: number): DailyPoint {
  return { date, rd: 0, ra, ap: ra, rpp: 100, rps: 1 };
}

function previous(dailySeasons: Record<string, Record<string, number>>): PreviousState {
  return {
    summary: { 121: null, 74: null },
    forecast: null,
    dailySeasons: { 121: dailySeasons, 74: dailySeasons },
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

async function planFor(now: Date, latest: DailyPoint, dailySeasons: Record<string, Record<string, number>>) {
  return buildIngestPlan({
    now,
    previous: previous(dailySeasons),
    normals,
    sourceName: "ims-site",
    sources: {
      daily: async () => ({
        stations: {
          121: { points: [latest] },
          74: { points: [latest] },
        },
      }),
      stations: async () => [],
      forecast: async () => forecast(now),
    },
  });
}

test("on 2027-08-01 with IMS still on 2027-07-31, current is 2026-27 and last is 2025-26", async () => {
  const now = new Date("2027-08-01T12:00:00+03:00");
  const dailySeasons = {
    "2025-26": { "2026-07-31": 111 },
    "2026-27": { "2026-07-31": 222 },
  };
  const plan = await planFor(now, point("2027-07-31", 400), dailySeasons);

  for (const id of [121, 74]) {
    assert.equal(plan.stations[id].season, "2026-27");
    assert.equal(plan.stations[id].daily["2026-27/2027-07-31"]?.ra, 400);
    assert.equal(plan.stations[id].daily["2027-28/2027-07-31"], undefined);
    assert.equal(plan.stations[id].set.lastSeasonToDateMm, 111);
    assert.notEqual(plan.stations[id].set.lastSeasonToDateMm, 222);
    assert.notEqual(plan.stations[id].season, "2027-28");
  }
});

test("after IMS advances to 2027-08-01, current is 2027-28 and last is 2026-27", async () => {
  const now = new Date("2027-08-01T18:00:00+03:00");
  const dailySeasons = {
    "2025-26": { "2026-08-01": 10 },
    "2026-27": { "2026-08-01": 50 },
  };
  const plan = await planFor(now, point("2027-08-01", 0), dailySeasons);

  for (const id of [121, 74]) {
    assert.equal(plan.stations[id].season, "2027-28");
    assert.equal(plan.stations[id].daily["2027-28/2027-08-01"]?.ra, 0);
    assert.equal(plan.stations[id].daily["2026-27/2027-08-01"], undefined);
    assert.equal(plan.stations[id].set.lastSeasonToDateMm, 50);
    assert.notEqual(plan.stations[id].set.lastSeasonToDateMm, 10);
    assert.notEqual(plan.stations[id].season, "2026-27");
  }
});

test("readPrevious returns every stored daily season and does not pick one from now", async () => {
  const tree = {
    daily: {
      121: {
        "2025-26": { "2026-07-31": { ra: 111 } },
        "2026-27": { "2026-07-31": { ra: 222 } },
      },
      74: {
        "2025-26": { "2026-07-31": { ra: 90 } },
        "2026-27": { "2026-07-31": { ra: 180 } },
      },
    },
  };
  const db = {
    ref() {
      return {
        async get() {
          return { val: () => tree };
        },
        async update() {},
      };
    },
  };
  const stored = await readPrevious(db as Parameters<typeof readPrevious>[0]);
  assert.deepEqual(stored.dailySeasons[121], {
    "2025-26": { "2026-07-31": 111 },
    "2026-27": { "2026-07-31": 222 },
  });
  assert.deepEqual(stored.dailySeasons[74], {
    "2025-26": { "2026-07-31": 90 },
    "2026-27": { "2026-07-31": 180 },
  });
});
