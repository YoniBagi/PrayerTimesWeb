import assert from "node:assert/strict";
import { test } from "node:test";
import type { DailyPoint } from "../src/calc.ts";
import { buildIngestPlan, type PreviousState } from "../src/pipeline.ts";
import { planToUpdate } from "../src/rtdb.ts";
import { distanceKm, YAD_BINYAMIN } from "../src/stations.ts";
import { addDays } from "../src/time.ts";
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
      121: { seasonToDateMm: 100, lastRainDayMm: 1, lastRainDayDate: "2026-12-14", status: "ok", source: "ims-site" },
      74: { seasonToDateMm: 80, lastRainDayMm: 0.4, lastRainDayDate: "2026-12-14", status: "ok", source: "ims-site" },
    },
    forecast: { fetchedAt: "2026-12-15T20:00:00Z", status: "ok", total7dMm: 4 },
    dailySeasons: { 121: null, 74: null },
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

test("a timed-out daily source keeps previous totals and still writes the forecast", async () => {
  const plan = await buildIngestPlan({
    now,
    previous: previous(),
    normals,
    sourceName: "ims-site",
    sources: {
      daily: () => Promise.reject(new Error("rain_accum timed out")),
      stations: async () => [],
      forecast: async () => forecast(),
    },
  });

  for (const id of [121, 74]) {
    const set = plan.stations[id].set;
    assert.equal(set.status, "error");
    assert.equal("seasonToDateMm" in set, false);
    assert.equal("lastRainDayMm" in set, false);
    assert.notEqual(set.seasonToDateMm, 0);
    assert.notEqual(set.seasonToDateMm, null);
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
      forecast: null,
      dailySeasons: { 121: null, 74: null },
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
      stations: async () => [],
      forecast: async () => forecast(),
    },
  });

  assert.equal(plan.stations[121].set.status === "error", false);
  assert.equal(plan.stations[121].set.seasonToDateMm, 40);
  assert.equal(plan.stations[121].set.last7dMm, 1.2);
  assert.equal(plan.stations[121].set.lastRainDayMm, 1.2);
  assert.equal(plan.stations[121].set.lastRainDayDate, "2026-12-15");
  assert.equal("monthly" in plan.stations[121].set, false);
  assert.equal("cumulative" in plan.stations[121].set, false);
  assert.ok(Array.isArray(plan.stations[121].series?.monthly));
  assert.equal(plan.stations[74].set.status, "error");
  assert.equal(plan.stations[74].set.seasonToDateMm, null);
  assert.notEqual(plan.stations[74].set.seasonToDateMm, 0);
  assert.equal(plan.stations[74].daily["2026-27/2026-12-14"], undefined);
});

test("fresh daily data stays ok and writes the last closed rain day", async () => {
  const plan = await buildIngestPlan({
    now,
    previous: {
      summary: { 121: null, 74: null },
      forecast: null,
      dailySeasons: { 121: null, 74: null },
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
      stations: async () => [],
      forecast: async () => forecast(),
    },
  });
  assert.equal(plan.stations[121].set.status, "ok");
  assert.equal(plan.stations[74].set.status, "ok");
  assert.equal(plan.stations[121].set.lastRainDayMm, 1);
  assert.equal(plan.stations[121].set.lastRainDayDate, "2026-12-15");
  assert.equal(plan.stations[74].set.lastRainDayMm, 0);
  assert.equal(plan.failJob, false);
});

test("summary stores station distance and tomorrow, and tomorrow is null without a valid forecast", async () => {
  const hafetz = { apiId: 121, key: "hafetz_haim", lat: 31.81, lon: 34.83 };
  const yavne = { apiId: 74, key: "yavne", lat: 31.9, lon: 34.74 };
  const withForecast = await buildIngestPlan({
    now,
    previous: previous(),
    normals,
    sourceName: "ims-site",
    sources: {
      daily: () => Promise.reject(new Error("rain_accum timed out")),
      stations: async () => [hafetz, yavne],
      forecast: async () => ({
        ...forecast(),
        daily: [
          { date: "2026-12-15", code: 0, mm: 9, prob: 80 },
          { date: "2026-12-17", code: 1, mm: 8, prob: 70 },
          { date: "2026-12-16", code: 1, mm: 2.5, prob: 40 },
        ],
      }),
    },
  });
  assert.equal(withForecast.stations[121].set.distanceKm, distanceKm(YAD_BINYAMIN, hafetz));
  assert.equal(withForecast.stations[74].set.distanceKm, distanceKm(YAD_BINYAMIN, yavne));
  assert.deepEqual(withForecast.stations[121].set.tomorrow, { mm: 2.5, probPct: 40 });
  assert.deepEqual(withForecast.stations[74].set.tomorrow, { mm: 2.5, probPct: 40 });
  assert.notEqual(withForecast.stations[121].set.tomorrow, 0);

  const missingForecast = await buildIngestPlan({
    now,
    previous: previous(),
    normals,
    sourceName: "ims-site",
    sources: {
      daily: () => Promise.reject(new Error("rain_accum timed out")),
      stations: async () => [],
      forecast: () => Promise.reject(new Error("open-meteo timed out")),
    },
  });
  assert.equal(missingForecast.stations[121].set.tomorrow, null);
  assert.notEqual(missingForecast.stations[121].set.tomorrow, 0);
  assert.equal(missingForecast.stations[121].set.distanceKm, null);
  assert.notEqual(missingForecast.stations[121].set.distanceKm, 0);

  const partialDay = await buildIngestPlan({
    now,
    previous: {
      ...previous(),
      summary: {
        121: { distanceKm: 3.2, seasonToDateMm: 100 },
        74: { distanceKm: 12.4, seasonToDateMm: 80 },
      },
    },
    normals,
    sourceName: "ims-site",
    sources: {
      daily: () => Promise.reject(new Error("rain_accum timed out")),
      stations: async () => [],
      forecast: async () => ({
        ...forecast(),
        daily: [
          { date: "2026-12-15", code: 0, mm: 1, prob: 10 },
          { date: "2026-12-16", code: 0, mm: null, prob: 30 },
          ...forecast().daily.slice(2),
        ],
      }),
    },
  });
  assert.equal(partialDay.stations[121].set.tomorrow, null);
  assert.notEqual(partialDay.stations[121].set.tomorrow, 0);
  assert.equal(partialDay.stations[121].set.distanceKm, 3.2);
  assert.equal(partialDay.stations[74].set.distanceKm, 12.4);
});

test("a failed forecast keeps tomorrow only when the stored forecast still has tomorrow's date", async () => {
  const sources = {
    daily: () => Promise.reject(new Error("rain_accum timed out")),
    stations: async () => [],
    forecast: () => Promise.reject(new Error("open-meteo timed out")),
  };
  const matched = await buildIngestPlan({
    now,
    previous: {
      ...previous(),
      summary: {
        121: { tomorrow: { mm: 1, probPct: 5 }, seasonToDateMm: 100 },
        74: { tomorrow: { mm: 1, probPct: 5 }, seasonToDateMm: 80 },
      },
      forecast: {
        fetchedAt: "2026-12-15T18:00:00Z",
        status: "ok",
        daily: [
          { date: "2026-12-15", mm: 1, prob: 10 },
          { date: "2026-12-17", mm: 9, prob: 90 },
          { date: "2026-12-16", mm: 3, prob: 55 },
        ],
      },
    },
    normals,
    sourceName: "ims-site",
    sources,
  });
  assert.deepEqual(matched.stations[121].set.tomorrow, { mm: 3, probPct: 55 });
  assert.deepEqual(matched.stations[74].set.tomorrow, { mm: 3, probPct: 55 });

  const unmatched = await buildIngestPlan({
    now,
    previous: {
      ...previous(),
      summary: {
        121: { tomorrow: { mm: 4, probPct: 10 }, seasonToDateMm: 100 },
        74: { tomorrow: { mm: 4, probPct: 10 }, seasonToDateMm: 80 },
      },
      forecast: {
        fetchedAt: "2026-12-14T18:00:00Z",
        status: "ok",
        daily: [
          { date: "2026-12-14", mm: 1, prob: 10 },
          { date: "2026-12-15", mm: 2, prob: 20 },
        ],
      },
    },
    normals,
    sourceName: "ims-site",
    sources,
  });
  assert.equal(unmatched.stations[121].set.tomorrow, null);
  assert.notEqual(unmatched.stations[121].set.tomorrow, 0);
  assert.equal(unmatched.stations[74].set.tomorrow, null);
});

test("cumulative written to series is weekly, with a partial tail on the latest day", async () => {
  const points: DailyPoint[] = [];
  let cursor = "2026-08-01";
  for (let day = 0; day < 11; day += 1) {
    points.push({ date: cursor, rd: 0, ra: day, ap: day, rpp: 0, rps: 0 });
    cursor = addDays(cursor, 1);
  }
  const plan = await buildIngestPlan({
    now: new Date("2026-08-12T12:00:00+03:00"),
    previous: previous(),
    normals,
    sourceName: "ims-site",
    sources: {
      daily: async () => ({
        stations: {
          121: { points },
          74: { points: [], error: "no rows" },
        },
      }),
      stations: async () => [],
      forecast: async () => forecast(),
    },
  });
  const update = planToUpdate(plan);
  assert.equal(update["series/121/cumulative"], undefined);
  assert.equal(update["series/121/cumulative/stepDays"], 7);
  assert.deepEqual(update["series/121/cumulative/current"], [0, 7, 10]);
  assert.equal(update["series/121/cumulative/currentLastDay"], 10);
  assert.equal((update["series/121/cumulative/normal"] as number[]).length, 53);
  assert.equal(update["series/121/cumulative/last"], undefined);
  assert.equal(update["summary/121/monthly"], null);
  assert.equal(update["summary/121/cumulative"], null);
  assert.equal("monthly" in plan.stations[121].set, false);
  assert.equal("cumulative" in plan.stations[121].set, false);
  assert.equal(update["summary/121/last7dMm"] !== undefined, true);
});

test("missing last or normal is left untouched on the series node", async () => {
  const points: DailyPoint[] = [];
  let cursor = "2026-08-01";
  for (let day = 0; day < 11; day += 1) {
    points.push({ date: cursor, rd: 0, ra: day, ap: day, rpp: 0, rps: 0 });
    cursor = addDays(cursor, 1);
  }
  const plan = await buildIngestPlan({
    now: new Date("2026-08-12T12:00:00+03:00"),
    previous: previous(),
    normals: {},
    sourceName: "ims-site",
    sources: {
      daily: async () => ({
        stations: {
          121: { points },
          74: { points },
        },
      }),
      stations: async () => [],
      forecast: async () => forecast(),
    },
  });
  const update = planToUpdate(plan);
  assert.deepEqual(update["series/121/cumulative/current"], [0, 7, 10]);
  assert.equal(update["series/121/cumulative/stepDays"], 7);
  assert.equal(update["series/121/cumulative/currentLastDay"], 10);
  assert.equal(update["series/121/cumulative/last"], undefined);
  assert.equal(update["series/121/cumulative/normal"], undefined);
  assert.notEqual(update["series/121/cumulative/last"], null);
  assert.notEqual(update["series/121/cumulative/normal"], null);
  assert.equal(update["series/121/cumulative"], undefined);
});

test("a failed source never replaces a stored total with zero", () => {
  const write = buildStationWrite({
    previous: { seasonToDateMm: 120.5, lastRainDayMm: 4 },
    dailyOk: false,
    status: "error",
    next: { seasonToDateMm: 0, lastRainDayMm: 0 },
  });
  assert.equal("seasonToDateMm" in write.set, false);
  assert.equal("lastRainDayMm" in write.set, false);
  assert.equal(write.set.status, "error");
});
