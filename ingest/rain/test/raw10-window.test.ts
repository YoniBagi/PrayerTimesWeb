import assert from "node:assert/strict";
import { test } from "node:test";
import {
  last24hCoverageRatio,
  last24hFrom,
  mergeRaw10Samples,
  sumRolling24h,
} from "../src/calc.ts";
import { buildIngestPlan, type PreviousState } from "../src/pipeline.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

test("a current sample replaces the stored minute and is counted once", () => {
  const end = "2026-12-15T22:00:00+02:00";
  const endMs = Date.parse(end);
  const epoch = String(Math.floor(endMs / MINUTE));
  const earlier = new Date(endMs - 10 * MINUTE).toISOString();
  const earlierEpoch = String(Math.floor(Date.parse(earlier) / MINUTE));
  const merged = mergeRaw10Samples({
    stored: { [epoch]: 1, [earlierEpoch]: 0.2 },
    current: [{ at: end, mm: 0.4 }],
    nowMs: endMs,
  });
  const sameMinute = merged.samples.filter((sample) => sample.epochMinute === Number(epoch));
  const pairs = merged.samples.map((sample) => [sample.at, sample.mm] as [string, number]);
  assert.equal(sameMinute.length, 1);
  assert.equal(sameMinute[0]?.mm, 0.4);
  assert.equal(sumRolling24h(pairs, end), 0.6);
  assert.equal(last24hFrom(pairs, end), earlier);
});

test("samples older than 26 hours are pruned", () => {
  const nowMs = Date.parse("2026-12-15T22:00:00+02:00");
  const oldEpoch = String(Math.floor((nowMs - 27 * HOUR) / MINUTE));
  const keptEpoch = String(Math.floor((nowMs - 25 * HOUR) / MINUTE));
  const merged = mergeRaw10Samples({
    stored: { [oldEpoch]: 3, [keptEpoch]: 1 },
    current: [],
    nowMs,
  });
  assert.deepEqual(merged.prunedEpochs, [oldEpoch]);
  assert.equal(merged.samples.some((sample) => String(sample.epochMinute) === oldEpoch), false);
  assert.equal(merged.samples.some((sample) => String(sample.epochMinute) === keptEpoch), true);
});

test("coverage increases when the next run merges the stored history", () => {
  const end = Date.parse("2026-12-15T22:00:00+02:00");
  const first = Array.from({ length: 6 }, (_, index) => ({
    at: new Date(end - (5 - index) * 10 * MINUTE).toISOString(),
    mm: 0,
  }));
  const firstMerge = mergeRaw10Samples({ stored: {}, current: first, nowMs: end });
  const firstPairs = firstMerge.samples.map((sample) => [sample.at, sample.mm] as [string, number]);
  const firstCoverage = last24hCoverageRatio(firstPairs, first[5].at);
  const stored: Record<string, number> = {};
  for (const sample of firstMerge.samples) stored[String(sample.epochMinute)] = sample.mm;

  const secondEnd = end + 30 * MINUTE;
  const second = Array.from({ length: 6 }, (_, index) => ({
    at: new Date(secondEnd - (5 - index) * 10 * MINUTE).toISOString(),
    mm: 0.1,
  }));
  const secondMerge = mergeRaw10Samples({ stored, current: second, nowMs: secondEnd });
  const secondPairs = secondMerge.samples.map((sample) => [sample.at, sample.mm] as [string, number]);
  const secondCoverage = last24hCoverageRatio(secondPairs, second[5].at);

  assert.equal(firstCoverage, 0.042);
  assert.ok(secondCoverage > firstCoverage);
  assert.equal(secondMerge.samples.length, 9);
  assert.equal(typeof last24hFrom(secondPairs, second[5].at), "string");
});

test("the station plan sums the merged raw10 window", async () => {
  const now = new Date("2026-12-15T22:00:00+02:00");
  const endMs = now.getTime();
  const stored: Record<string, number> = {};
  for (let index = 1; index <= 6; index += 1) {
    const at = endMs - index * 10 * MINUTE;
    stored[String(Math.floor(at / MINUTE))] = 0.1;
  }
  const oldEpoch = String(Math.floor((endMs - 27 * HOUR) / MINUTE));
  stored[oldEpoch] = 9;
  const months = Object.fromEntries(Array.from({ length: 12 }, (_, index) => [index + 1, 1]));
  const previous: PreviousState = {
    summary: { 121: null, 74: null },
    raw10: { 121: stored, 74: {} },
    forecast: null,
    lastSeasonRa: { 121: null, 74: null },
  };
  const plan = await buildIngestPlan({
    now,
    previous,
    normals: {
      121: { annualMm: 533.81, months, sheetStationId: 138947 },
      74: { annualMm: 525.65, months, sheetStationId: 140201 },
    },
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
          121: [{ at: "2026-12-15T22:00:00+02:00", mm: 0.2 }],
          74: [{ at: "2026-12-15T22:00:00+02:00", mm: 0 }],
        },
      }),
      stations: async () => [],
      forecast: async () => ({
        fetchedAt: now.toISOString(),
        daily: [],
        hourly: [],
        total7dMm: 0,
      }),
    },
  });
  const station = plan.stations[121];
  assert.equal(station.set.last24hMm, 0.8);
  assert.ok(Number(station.set.last24hCoverage) > 0.042);
  assert.equal(typeof station.set.last24hFrom, "string");
  assert.equal(station.deleteRaw10.includes(oldEpoch), true);
  assert.equal(station.raw10[oldEpoch], undefined);
});
