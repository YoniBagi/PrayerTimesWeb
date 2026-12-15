import assert from "node:assert/strict";
import { test } from "node:test";
import { expandCompleteSeason } from "../src/calc.ts";
import { parseDaily } from "../src/ims-site.ts";
import { parseXml } from "../src/ims-xml.ts";
import { mergeRainRules } from "../src/rules.ts";
import { shouldOpenIssue } from "../src/alert.ts";

const now = new Date("2026-12-15T22:00:00+02:00");

function accum(rows: Record<string, unknown>): string {
  return JSON.stringify({
    data: {
      season_start: "2026-08-01",
      rain_accumulated_map: rows,
      rain_accumulated_charts: {
        "69": { AP: { times: { "2026-12-13": "1000", "2026-12-14": "1100" } } },
        "96": { AP: { times: { "2026-12-13": "900", "2026-12-14": "900" } } },
      },
    },
  });
}

function day(rd: string, ra: string, rpp: number | string = 100): Record<string, unknown> {
  return { RD: rd, RA: ra, RPP: rpp, RPS: "10" };
}

test("rain_accum converts tenths, keeps percent, and rejects a decrease or a future day", () => {
  const parsed = parseDaily(
    accum({
      "2026-12-13": { "69": day("10", "100"), "96": day("0", "50") },
      "2026-12-14": { "69": day("D", "100", -999), "96": day("20", "70", "80") },
    }),
    now,
  );
  assert.equal(parsed.stations[121].points.at(-1)?.rd, 0);
  assert.equal(parsed.stations[121].points.at(-1)?.ra, 10);
  assert.equal(parsed.stations[121].points.at(-1)?.ap, 110);
  assert.equal(parsed.stations[121].points.at(-1)?.rpp, null);
  assert.equal(parsed.stations[74].points.at(-1)?.rd, 2);
  assert.equal(parsed.stations[74].points.at(-1)?.rpp, 80);

  const decreased = parseDaily(
    accum({
      "2026-12-13": { "69": day("10", "200"), "96": day("0", "50") },
      "2026-12-14": { "69": day("0", "100"), "96": day("0", "50") },
    }),
    now,
  );
  assert.match(decreased.stations[121].error ?? "", /RA decreased/);
  assert.equal(decreased.stations[74].error, undefined);
  assert.equal(decreased.stations[74].points.at(-1)?.ra, 5);

  assert.throws(
    () =>
      parseDaily(
        accum({
          "2026-12-16": { "69": day("0", "1"), "96": day("0", "1") },
        }),
        now,
      ),
    /future/,
  );
});

test("xml keeps both stations and treats winter time as UTC+2", () => {
  const xml = `<?xml version="1.0"?>
<RealTimeData>
  <Observation><stn_num>121</stn_num><time_obs>2026-12-15T22:00:00</time_obs><Rain>1.5</Rain></Observation>
  <Observation><stn_num>74</stn_num><time_obs>2026-12-15T22:00:00</time_obs><Rain>0</Rain></Observation>
  <Observation><stn_num>54</stn_num><time_obs>2026-12-15T22:00:00</time_obs><Rain>9</Rain></Observation>
</RealTimeData>`;
  const parsed = parseXml(xml);
  assert.equal(parsed.stations[121][0].mm, 1.5);
  assert.equal(parsed.stations[121][0].at, "2026-12-15T20:00:00Z");
  assert.equal(parsed.stations[74][0].mm, 0);
  assert.equal(parsed.stations[54], undefined);
});

test("CKAN season seed refuses an archive that ends early and fills dry days with zero", () => {
  assert.throws(
    () => expandCompleteSeason([{ date: "2026-04-08", mm: 1 }], "2026-04-08", "2025-08-01", "2026-07-31"),
    /before 2026-07-31/,
  );
  const days = expandCompleteSeason(
    [
      { date: "2025-08-02", mm: 1.2 },
      { date: "2026-10-29", mm: 4 },
    ],
    "2026-10-29",
    "2025-08-01",
    "2026-07-31",
  );
  assert.equal(days[0].date, "2025-08-01");
  assert.equal(days[0].rd, 0);
  assert.equal(days[1].rd, 1.2);
  assert.equal(days[1].ra, 1.2);
  assert.equal(days.at(-1)?.date, "2026-07-31");
  assert.equal(days.at(-1)?.ra, 1.2);
  assert.equal(days.some((day) => day.date > "2026-07-31"), false);
});

test("rules merge keeps other keys and reports an open parent write", () => {
  const merged = mergeRainRules({
    rules: {
      ".read": true,
      business: { ".read": true, ".write": false },
    },
  });
  const rules = merged.next.rules as Record<string, unknown>;
  assert.deepEqual(rules.business, { ".read": true, ".write": false });
  assert.deepEqual(rules.rain, { ".read": true, ".write": false });
  assert.equal(rules[".read"], true);
  assert.equal(merged.warning, null);

  const open = mergeRainRules({ rules: { ".write": true, lessons: { ".read": true } } });
  assert.match(open.warning ?? "", /Parent \.write is true/);
  assert.deepEqual((open.next.rules as Record<string, unknown>).lessons, { ".read": true });
});

test("an issue opens only after three failures", () => {
  assert.equal(shouldOpenIssue([]), false);
  assert.equal(shouldOpenIssue(["failure"]), false);
  assert.equal(shouldOpenIssue(["success", "failure"]), false);
  assert.equal(shouldOpenIssue(["failure", "failure"]), true);
  assert.equal(shouldOpenIssue(["cancelled", "failure", "failure"]), true);
});
