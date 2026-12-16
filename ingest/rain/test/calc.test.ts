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
  fullSeasonNormalDaily,
  last24hCoverageRatio,
  roundMm,
  passthroughIms,
  remainingAndAbove,
  sumLast7dMm,
  sumRolling24h,
  tomorrowFromForecast,
  weeklyCumulative,
} from "../src/calc.ts";
import { last24hNote } from "../src/format.ts";
import type { IngestPlan } from "../src/pipeline.ts";
import { planToUpdate, previousSeasonRa, seasonUpdate } from "../src/rtdb.ts";
import { vectorStationMap } from "../src/stations.ts";
import { addDays, dayCutoffLocal, lastSeasonCompareDate, previousSeasonId, seasonIdForDate, xmlWinterTimeToInstant } from "../src/time.ts";
import { buildSeriesWrite, buildStationWrite, type JsonValue, type SeriesWrite } from "../src/write-plan.ts";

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
    } else if (id === "series-node") {
      const stationId = Number(item.stationId);
      const summary = item.summary as Record<string, JsonValue>;
      const series = item.series as SeriesWrite;
      const expectPaths = expect as {
        summaryPaths: string[];
        deletedSummaryPaths: string[];
        seriesPaths: string[];
      };
      const update = planToUpdate(planForStation(stationId, summary, series));
      for (const path of expectPaths.summaryPaths) {
        assert.equal(update[path], summary[path.slice(path.lastIndexOf("/") + 1)], path);
      }
      for (const path of expectPaths.deletedSummaryPaths) {
        assert.equal(update[path], null, path);
      }
      for (const path of expectPaths.seriesPaths) {
        const relative = path.slice(`series/${stationId}/`.length);
        if (relative.startsWith("cumulative/")) {
          const field = relative.slice("cumulative/".length);
          const cumulative = series.cumulative as Record<string, JsonValue>;
          assert.deepEqual(update[path], cumulative[field], path);
        } else {
          assert.deepEqual(update[path], series[relative as keyof SeriesWrite], path);
        }
      }
      assert.equal(update[`series/${stationId}/cumulative`], undefined);
      assert.equal(update[`summary/${stationId}/monthly`], null);
      assert.equal(update[`summary/${stationId}/cumulative`], null);
      assert.equal("summary" in update, false);
      assert.ok(update[`summary/${stationId}/last7dMm`] !== undefined);
    } else if (id === "series-stale-summary") {
      const previous = item.previous as Record<string, JsonValue>;
      const series = buildSeriesWrite({
        dailyOk: false,
        monthly: undefined,
        cumulative: undefined,
        previous,
      });
      const update = planToUpdate(planForStation(121, { status: "error" }, series));
      assert.deepEqual(update["series/121/monthly"], expect.monthly);
      assert.equal(update["series/121/cumulative"], undefined);
      for (const path of expect.deletedSummaryPaths as string[]) assert.equal(update[path], null, path);
      assert.equal(update["summary/121/seasonToDateMm"], undefined);
    } else if (id === "series-seed") {
      const stationId = Number(item.stationId);
      const days = item.days as { date: string; rd: number; ra: number }[];
      const update = seasonUpdate(
        stationId,
        String(item.season),
        days,
        item.normals as Record<string, number>,
        item.previousSummary as Record<string, unknown>,
      );
      assert.deepEqual(update[`series/${stationId}/cumulative/last`], expect.seriesLast);
      assert.equal(update[`series/${stationId}/cumulative/stepDays`], expect.stepDays);
      assert.equal(days[0].date, `${String(item.season).slice(0, 4)}-08-01`);
      assert.deepEqual(update[`series/${stationId}/monthly`], expect.seriesMonthly);
      assert.equal(update[`series/${stationId}/cumulative/current`], undefined);
      assert.equal(update[`series/${stationId}/cumulative/normal`], undefined);
      assert.equal(update[`series/${stationId}/cumulative`], undefined);
      assert.equal(update[`summary/${stationId}/monthly`], null);
      assert.equal(update[`summary/${stationId}/cumulative`], null);
      assert.equal(update[`summary/${stationId}/seasonToDateMm`], undefined);
      assert.equal(update[`daily/${stationId}/${String(item.season)}/${days[1].date}`] != null, true);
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

function planForStation(
  stationId: number,
  set: Record<string, JsonValue>,
  series: SeriesWrite | null,
): IngestPlan {
  return {
    stations: {
      [stationId]: {
        set,
        series,
        daily: {},
        raw10: {},
        deleteRaw10: [],
        season: null,
        problems: [],
      },
    },
    stationMeta: {},
    normals: {},
    forecast: { set: {} },
    computedAt: null,
    failJob: false,
    problems: [],
    sample: "",
  };
}

test("weekly cumulative keeps 7-day boundaries and appends the latest partial day", () => {
  const partial = weeklyCumulative([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], true);
  assert.deepEqual(partial?.points, [0, 7, 10]);
  assert.equal(partial?.lastDay, 10);

  const boundary = weeklyCumulative([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14], true);
  assert.deepEqual(boundary?.points, [0, 7, 14]);
  assert.equal(boundary?.lastDay, 14);

  const season = Array.from({ length: 365 }, (_, day) => day);
  const full = weeklyCumulative(season, false);
  assert.equal(full?.points.length, 53);
  assert.equal(full?.points[0], 0);
  assert.equal(full?.points[52], 364);
  assert.equal(full?.points.includes(10), false);
});

test("full-season normal and last sample about 53 weekly points", () => {
  const months: Record<number, number> = {};
  const monthStrings: Record<string, number> = {};
  for (let month = 1; month <= 12; month += 1) {
    months[month] = 31;
    monthStrings[String(month)] = 31;
  }
  const normal = weeklyCumulative(fullSeasonNormalDaily("2026-08-01", months), false);
  assert.equal(normal?.points.length, 53);
  assert.equal(normal?.points[0], 1);
  assert.equal(normal?.points[1], 8);

  const days: { date: string; rd: number; ra: number }[] = [];
  let cursor = "2025-08-01";
  for (let day = 0; day < 365; day += 1) {
    days.push({ date: cursor, rd: 0, ra: day });
    cursor = addDays(cursor, 1);
  }
  assert.equal(cursor, "2026-08-01");
  const update = seasonUpdate(121, "2025-26", days, monthStrings, null);
  const last = update["series/121/cumulative/last"] as number[];
  const sampledNormal = update["series/121/cumulative/normal"] as number[];
  assert.equal(update["series/121/cumulative/stepDays"], 7);
  assert.equal(last.length, 53);
  assert.equal(last[0], 0);
  assert.equal(last[52], 364);
  assert.equal(sampledNormal.length, 53);
  assert.equal(update["summary/121/monthly"], null);
  assert.equal(update["summary/121/cumulative"], null);
  assert.equal(update["series/121/cumulative/current"], undefined);
});

test("tomorrow is the forecast day dated tomorrow, not a fixed index", () => {
  const days = [
    { date: "2026-12-16", mm: 9, prob: 80 },
    { date: "2026-12-17", mm: 4, prob: 10 },
    { date: "2026-12-15", mm: 0, prob: 20 },
  ];
  assert.deepEqual(tomorrowFromForecast(days, "2026-12-15"), { mm: 0, probPct: 20 });
  assert.equal(tomorrowFromForecast([{ date: "2026-12-16", mm: null, prob: 20 }], "2026-12-16"), null);
  assert.equal(tomorrowFromForecast([{ date: "2026-12-16", mm: 3, prob: null }], "2026-12-16"), null);
  assert.equal(tomorrowFromForecast([{ date: "2026-12-16", mm: 3, prob: 10 }], "2026-12-17"), null);
  assert.equal(tomorrowFromForecast(null, "2026-12-16"), null);
  assert.notEqual(tomorrowFromForecast(null, "2026-12-16"), 0);
});

test("previous season after 1 August 2027 is 2026-27, not the hardcoded 2025-26", () => {
  const afterAugust = new Date("2027-08-02T12:00:00+03:00");
  assert.equal(previousSeasonId(afterAugust), "2026-27");
  const daily = {
    "2025-26": { "2025-12-01": { ra: 1 } },
    "2026-27": { "2026-12-01": { ra: 9 } },
  };
  assert.deepEqual(previousSeasonRa(daily, afterAugust), { "2026-12-01": 9 });
  assert.equal(previousSeasonId(new Date("2027-07-31T12:00:00+03:00")), "2025-26");
});

test("a 366-day season keeps the final day on last and normal", () => {
  const months: Record<number, number> = {};
  const monthStrings: Record<string, number> = {};
  for (let month = 1; month <= 12; month += 1) {
    months[month] = 31;
    monthStrings[String(month)] = 31;
  }
  const daily = fullSeasonNormalDaily("2027-08-01", months);
  assert.equal(daily.length, 366);
  const weekly = weeklyCumulative(daily, true);
  assert.equal(weekly?.lastDay, 365);
  assert.equal(weekly?.points.length, 54);
  assert.equal(weekly?.points[53], daily[365]);
  assert.notEqual(weekly?.points[53], weekly?.points[52]);

  const days: { date: string; rd: number; ra: number }[] = [];
  let cursor = "2027-08-01";
  for (let day = 0; day < 366; day += 1) {
    days.push({ date: cursor, rd: 0, ra: day });
    cursor = addDays(cursor, 1);
  }
  assert.equal(cursor, "2028-08-01");
  const update = seasonUpdate(121, "2027-28", days, monthStrings, null);
  const last = update["series/121/cumulative/last"] as number[];
  const normal = update["series/121/cumulative/normal"] as number[];
  assert.equal(last.length, 54);
  assert.equal(last[52], 364);
  assert.equal(last[53], 365);
  assert.equal(normal.length, 54);
  assert.equal(normal[53], roundMm(daily[365]));
});

test("season starts on 1 August", () => {
  assert.equal(seasonIdForDate("2026-08-01"), "2026-27");
  assert.equal(seasonIdForDate("2026-07-31"), "2025-26");
  assert.equal(seasonIdForDate("2026-12-15"), "2026-27");
  assert.equal(seasonIdForDate("2027-07-31"), "2026-27");
});
