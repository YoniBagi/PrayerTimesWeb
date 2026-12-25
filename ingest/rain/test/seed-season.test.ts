import assert from "node:assert/strict";
import { test } from "node:test";
import { fetchLastSeason } from "../src/ckan.ts";
import type { Transport } from "../src/http.ts";
import { lastCompleteSeason } from "../src/time.ts";

const RESOURCE_ID = "daily-resource";

function ckanTransport(
  rowsByStation: Record<number, { date: string; mm: number }[]>,
): Transport {
  return async (request) => {
    if (request.url.includes("package_show")) {
      return {
        status: 200,
        durationMs: 10,
        body: JSON.stringify({
          result: {
            resources: [
              {
                datastore_active: true,
                url: "https://example.test/new_isr_rain_daily",
                id: RESOURCE_ID,
              },
            ],
          },
        }),
      };
    }
    const url = new URL(request.url);
    const filters = JSON.parse(url.searchParams.get("filters") ?? "{}") as { stn_num?: number };
    const station = Number(filters.stn_num);
    const rows = rowsByStation[station] ?? [];
    return {
      status: 200,
      durationMs: 10,
      body: JSON.stringify({
        success: true,
        result: {
          total: rows.length,
          records: rows.map((row) => ({
            stn_num: station,
            time_obs: row.date,
            rain_06_next: row.mm,
          })),
        },
      }),
    };
  };
}

function archiveRows(seasonRainDate: string, seasonRainMm: number, archiveMax: string) {
  return {
    138946: [
      { date: seasonRainDate, mm: seasonRainMm },
      { date: archiveMax, mm: 0 },
    ],
    140198: [
      { date: seasonRainDate, mm: seasonRainMm },
      { date: archiveMax, mm: 0 },
    ],
  };
}

test("seed in season 2026-27 writes the previous complete season 2025-26", async () => {
  const now = new Date("2026-12-22T12:00:00+02:00");
  assert.deepEqual(lastCompleteSeason(now), {
    id: "2025-26",
    start: "2025-08-01",
    end: "2026-07-31",
  });
  const seeds = await fetchLastSeason(
    ckanTransport(archiveRows("2025-12-01", 1.5, "2026-10-29")),
    now,
  );
  assert.equal(seeds.length, 2);
  for (const seed of seeds) {
    assert.equal(seed.season, "2025-26");
    assert.equal(seed.days[0]?.date, "2025-08-01");
    assert.equal(seed.days[seed.days.length - 1]?.date, "2026-07-31");
    assert.equal(seed.days.length, 365);
    assert.equal(seed.days.find((day) => day.date === "2025-12-01")?.rd, 1.5);
    assert.equal(seed.seasonTotalMm, 1.5);
  }
});

test("seed after 2027-08-01 writes the previous complete season 2026-27", async () => {
  const now = new Date("2027-08-02T12:00:00+03:00");
  assert.deepEqual(lastCompleteSeason(now), {
    id: "2026-27",
    start: "2026-08-01",
    end: "2027-07-31",
  });
  const seeds = await fetchLastSeason(
    ckanTransport(archiveRows("2026-12-01", 2.4, "2027-10-01")),
    now,
  );
  assert.equal(seeds.length, 2);
  for (const seed of seeds) {
    assert.equal(seed.season, "2026-27");
    assert.equal(seed.days[0]?.date, "2026-08-01");
    assert.equal(seed.days[seed.days.length - 1]?.date, "2027-07-31");
    assert.equal(seed.days.length, 365);
    assert.equal(seed.days.find((day) => day.date === "2026-12-01")?.rd, 2.4);
    assert.equal(seed.seasonTotalMm, 2.4);
    assert.equal(seed.days.some((day) => day.date === "2025-08-01"), false);
  }
});
