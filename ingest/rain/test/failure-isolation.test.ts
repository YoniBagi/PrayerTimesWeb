import assert from "node:assert/strict";
import { test } from "node:test";
import type { DailyPoint } from "../src/calc.ts";
import { buildIngestPlan, type PreviousState } from "../src/pipeline.ts";
import { buildStationWrite } from "../src/write-plan.ts";

const now = new Date("2026-12-15T22:00:00+02:00");
const months = Object.fromEntries(Array.from({ length: 12 }, (_, index) => [index + 1, 1]));
const normals = {
  121: { annualMm: 533.81, months, sheetStationId: 138947 },
  74: { annualMm: 525.65, months, sheetStationId: 140201 },
};

function previous(): PreviousState {
  return {
    summary: {
      121: { seasonToDateMm: 100, last24hMm: 1, status: "ok", source: "ims-site" },
      74: { seasonToDateMm: 80, last24hMm: 0.4, status: "ok", source: "ims-site" },
    },
    raw10: { 121: {}, 74: {} },
    forecast: { fetchedAt: "2026-12-15T20:00:00Z", status: "ok", total7dMm: 4 },
    lastSeasonRa: { 121: null, 74: null },
  };
}

function forecast() {
  return {
    fetchedAt: now.toISOString(),
    daily: Array.from({ length: 7 }, (_, index) => ({ date: `2026-12-${16 + index}`, code: 0, mm: 1, prob: 20 })),
    hourly: Array.from({ length: 48 }, (_, index) => ({
      t: new Date(now.getTime() + index * 3600_000).toISOString(),
      code: 0,
      mm: 0,
      prob: 10,
    })),
    total7dMm: 7,
  };
}

test("a timed-out daily source keeps previous totals and still stores the other source", async () => {
  const plan = await buildIngestPlan({
    now,
    previous: previous(),
    normals,
    sourceName: "ims-site",
    sources: {
      daily: () => Promise.reject(new Error("rain_accum timed out")),
      recent: async () => ({
        stations: {
          121: [{ at: "2026-12-15T21:50:00+02:00", mm: 1.2 }],
          74: [{ at: "2026-12-15T21:50:00+02:00", mm: 0.8 }],
        },
      }),
      stations: async () => [],
      forecast: async () => forecast(),
    },
  });

  for (const id of [121, 74]) {
    const set = plan.stations[id].set;
    assert.equal(set.status, "error");
    assert.equal("seasonToDateMm" in set, false);
    assert.notEqual(set.seasonToDateMm, 0);
    assert.notEqual(set.seasonToDateMm, null);
    assert.equal(set.last24hMm, id === 121 ? 1.2 : 0.8);
    assert.equal(Object.values(plan.stations[id].daily).length, 0);
  }
  assert.equal(plan.forecast.set.status, "ok");
  assert.equal(plan.forecast.set.total7dMm, 7);
  assert.equal(plan.failJob, true);
});

test("one station's rejected daily values do not clear the other station", async () => {
  const point: DailyPoint = {
    date: "2026-12-14",
    rd: 1.2,
    ra: 40,
    ap: 30,
    rpp: 133,
    rps: 8,
  };
  const plan = await buildIngestPlan({
    now,
    previous: {
      summary: { 121: null, 74: null },
      raw10: { 121: {}, 74: {} },
      forecast: null,
      lastSeasonRa: { 121: null, 74: null },
    },
    normals,
    sourceName: "ims-site",
    sources: {
      daily: async () => ({
        stations: {
          121: { points: [point] },
          74: { points: [], error: "RA decreased on 2026-12-14" },
        },
      }),
      recent: async () => ({
        stations: {
          121: [{ at: "2026-12-15T21:50:00+02:00", mm: 0.2 }],
          74: [{ at: "2026-12-15T21:50:00+02:00", mm: 0.3 }],
        },
      }),
      stations: async () => [],
      forecast: async () => forecast(),
    },
  });

  assert.equal(plan.stations[121].set.status === "error", false);
  assert.equal(plan.stations[121].set.seasonToDateMm, 40);
  assert.equal(plan.stations[74].set.status, "error");
  assert.equal(plan.stations[74].set.seasonToDateMm, null);
  assert.notEqual(plan.stations[74].set.seasonToDateMm, 0);
  assert.equal(plan.stations[74].set.last24hMm, 0.3);
  assert.equal(plan.stations[74].daily["2026-27/2026-12-14"], undefined);
});

test("fresh data with partial coverage stays ok", async () => {
  const plan = await buildIngestPlan({
    now,
    previous: {
      summary: { 121: null, 74: null },
      raw10: { 121: {}, 74: {} },
      forecast: null,
      lastSeasonRa: { 121: null, 74: null },
    },
    normals,
    sourceName: "ims-site",
    sources: {
      daily: async () => ({
        stations: {
          121: { points: [{ date: "2026-12-14", rd: 1, ra: 10, ap: 8, rpp: 80, rps: 2 }] },
          74: { points: [{ date: "2026-12-14", rd: 0, ra: 9, ap: 8, rpp: 70, rps: 2 }] },
        },
      }),
      recent: async () => ({
        stations: {
          121: [{ at: "2026-12-15T21:50:00+02:00", mm: 0.2 }],
          74: [{ at: "2026-12-15T21:50:00+02:00", mm: 0.1 }],
        },
      }),
      stations: async () => [],
      forecast: async () => forecast(),
    },
  });
  assert.equal(plan.stations[121].set.status, "ok");
  assert.equal(plan.stations[74].set.status, "ok");
  assert.ok(Number(plan.stations[121].set.last24hCoverage) < 0.9);
  assert.equal(typeof plan.stations[121].set.recentCollectionStartedAt, "string");
  assert.equal(plan.failJob, false);
});

test("a failed source never replaces a stored total with zero", () => {
  const write = buildStationWrite({
    previous: { seasonToDateMm: 120.5, last24hMm: 4 },
    dailyOk: false,
    recentOk: false,
    status: "error",
    next: { seasonToDateMm: 0, last24hMm: 0 },
  });
  assert.equal("seasonToDateMm" in write.set, false);
  assert.equal("last24hMm" in write.set, false);
  assert.equal(write.set.status, "error");
});
