import { log } from "./log.mjs";

export async function fetchLastSeason() {
  log("ckan-mock");
  return [
    {
      apiId: 121,
      season: "2025-26",
      archiveMax: "2026-10-29",
      days: [{ date: "2025-08-01", rd: 0, ra: 0 }],
      seasonTotalMm: 0,
    },
    {
      apiId: 74,
      season: "2025-26",
      archiveMax: "2026-10-29",
      days: [{ date: "2025-08-01", rd: 0, ra: 0 }],
      seasonTotalMm: 0,
    },
  ];
}
