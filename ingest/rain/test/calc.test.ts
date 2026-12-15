import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  countRainDaysTenths,
  coverageLabel,
  cumulativeFromSeasonStart,
  emptyStationSummary,
  fromSiteTenths,
  last24hCoverageRatio,
  passthroughIms,
  remainingAndAbove,
  sumLast7dMm,
  sumRolling24h,
} from "../src/calc.ts";
import { last24hNote } from "../src/format.ts";
import { vectorStationMap } from "../src/stations.ts";
import { dayCutoffLocal, lastSeasonCompareDate, seasonIdForDate, xmlWinterTimeToInstant } from "../src/time.ts";
import { buildStationWrite } from "../src/write-plan.ts";

const vectors = JSON.parse(
  readFileSync(fileURLToPath(new URL("./rain-calc-vectors.json", import.meta.url)), "utf8"),
) as { cases: Record<string, unknown>[] };

test("calculation vectors", () => {
  for (const item of vectors.cases) {
    const id = String(item.id);
    const expect = (item.expect ?? {}) as Record<string, unknown>;
    if (id === "feb29") {
      assert.equal(lastSeasonCompareDate(String(item.date)), expect.lastSeasonCompareDate);
    } else if (id === "rolling-24h") {
      const sum = sumRolling24h(item.readings as [string, number][], String(item.lastMeasurementAt));
      assert.equal(sum, expect.last24hMm);
    } else if (id === "above-normal") {
      const result = remainingAndAbove(Number(item.seasonNormalMm), Number(item.seasonToDateMm));
      assert.deepEqual(result, {
        remainingToNormalMm: expect.remainingToNormalMm,
        aboveNormalMm: expect.aboveNormalMm,
      });
    } else if (id === "missing-station") {
      assert.deepEqual(emptyStationSummary(), expect);
    } else if (id === "one-station-fails" || id === "one-station-fails-keeps-last") {
      const stations = item.stations as Record<string, string>;
      const previousFields = (item.previous ?? {}) as Record<string, number | null>;
      for (const stationId of ["121", "74"]) {
        const previousKey = `${stationId}.seasonToDateMm`;
        const stored = previousFields[previousKey];
        const previous = stored === undefined ? null : { seasonToDateMm: stored };
        const succeeded = stations[stationId] === "ok";
        const write = buildStationWrite({
          previous,
          dailyOk: succeeded,
          recentOk: succeeded,
          status: succeeded ? "ok" : "error",
          next: { seasonToDateMm: succeeded ? 12.3 : 0 },
        });
        assert.equal(write.set.status, expect[`${stationId}.status`]);
        if (`${stationId}.seasonToDateMm` in expect) {
          const resolved =
            "seasonToDateMm" in write.set ? write.set.seasonToDateMm : (previous?.seasonToDateMm ?? null);
          assert.equal(resolved, expect[previousKey]);
          assert.notEqual(resolved, 0);
          if (typeof stored === "number") {
            assert.equal("seasonToDateMm" in write.set, false);
            assert.deepEqual(Object.keys(write.set), ["status"]);
          }
        }
      }
    } else if (id === "ims-passthrough") {
      assert.deepEqual(passthroughIms(item.input as { RA: number; AP: number; RPP: number }), expect);
    } else if (id === "last24h-coverage") {
      const hourly = item.hourly as [string, number][];
      const last = String(item.lastMeasurementAt);
      assert.equal(sumRolling24h(hourly, last), expect.last24hMm);
      assert.equal(coverageLabel(last24hCoverageRatio(hourly, last)), expect.last24hCoverage);
      assert.equal(typeof expect.uiNote, "string");
      assert.equal(
        last24hNote(
          {
            recentCollectionStartedAt: String(item.recentCollectionStartedAt),
            last24hCoverage: last24hCoverageRatio(hourly, last),
          },
          last,
        ),
        "rain_collected_since",
      );
    } else if (id === "tenths-to-mm") {
      assert.deepEqual(fromSiteTenths(item.input as { rd: number; RA: number }), expect);
    } else if (id === "rainday-threshold-tenths") {
      const input = item.input as { rd: number[] };
      assert.equal(countRainDaysTenths(input.rd), expect.rainDays);
    } else if (id === "last7d-sum-rd") {
      assert.equal(sumLast7dMm(item.rdTenths as Record<string, number>, String(item.today)), expect.last7dMm);
    } else if (id === "xml-winter-time-summer" || id === "xml-winter-time-winter") {
      assert.equal(xmlWinterTimeToInstant(String(item.xmlTime)), expect.instant);
    } else if (id === "station-mapping") {
      assert.deepEqual(vectorStationMap(), expect);
    } else if (id === "day-cutoff-local") {
      for (const [date, cutoff] of item.cases as [string, string][]) {
        assert.equal(dayCutoffLocal(date), cutoff, date);
      }
    } else {
      throw new Error(`Unhandled vector ${id}`);
    }
  }
});

test("a missing AP repeats the previous normal and does not become zero", () => {
  const points = [
    { date: "2026-08-01", rd: 0, ra: 0, ap: 0, rpp: null, rps: 0 },
    { date: "2026-08-02", rd: 0, ra: 0, ap: null, rpp: null, rps: 0 },
    { date: "2026-08-03", rd: 1, ra: 1, ap: 0.2, rpp: null, rps: 0 },
  ];
  const series = cumulativeFromSeasonStart(points, "2026-08-01", null);
  assert.deepEqual(series?.current, [0, 0, 1]);
  assert.deepEqual(series?.normal, [0, 0, 0.2]);
});

test("season starts on 1 August", () => {
  assert.equal(seasonIdForDate("2026-08-01"), "2026-27");
  assert.equal(seasonIdForDate("2026-07-31"), "2025-26");
  assert.equal(seasonIdForDate("2026-12-15"), "2026-27");
  assert.equal(seasonIdForDate("2027-07-31"), "2026-27");
});
