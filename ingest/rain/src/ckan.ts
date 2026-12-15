import { expandCompleteSeason } from "./calc.ts";
import { getWithPolicy, JSON_HEADERS, type Transport } from "./http.ts";
import { ckanSearchSchema } from "./schema.ts";
import { STATIONS } from "./stations.ts";
import { LAST_COMPLETE_SEASON } from "./time.ts";

export const CKAN_DATASET_ID = "a63133ab-a03a-49b6-8c1b-a5de10197a5b";
const PACKAGE_SHOW = `https://data.gov.il/api/3/action/package_show?id=${CKAN_DATASET_ID}`;
const DATASTORE_SEARCH = "https://data.gov.il/api/3/action/datastore_search";

export interface SeasonDay {
  date: string;
  rd: number;
  ra: number;
}

export interface SeasonSeed {
  apiId: number;
  season: string;
  archiveMax: string;
  days: SeasonDay[];
  seasonTotalMm: number;
}

export async function fetchLastSeason(transport?: Transport): Promise<SeasonSeed[]> {
  const resourceId = await resolveDailyResource(transport);
  const seeds: SeasonSeed[] = [];
  for (const station of STATIONS) {
    const rows = await fetchStationRows(resourceId, station.govDataId, transport);
    const archiveMax = rows.reduce((max, row) => (row.date > max ? row.date : max), "");
    const days = expandCompleteSeason(
      rows,
      archiveMax,
      LAST_COMPLETE_SEASON.start,
      LAST_COMPLETE_SEASON.end,
    );
    const seasonTotalMm = days.length ? days[days.length - 1].ra : 0;
    seeds.push({
      apiId: station.apiId,
      season: LAST_COMPLETE_SEASON.id,
      archiveMax,
      days,
      seasonTotalMm,
    });
  }
  return seeds;
}

async function resolveDailyResource(transport?: Transport): Promise<string> {
  const response = await getWithPolicy(PACKAGE_SHOW, JSON_HEADERS, { transport });
  let payload: unknown;
  try {
    payload = JSON.parse(response.body);
  } catch {
    throw new Error("CKAN package_show response is not JSON");
  }
  const resources = (payload as { result?: { resources?: unknown[] } }).result?.resources;
  if (!Array.isArray(resources)) throw new Error("CKAN package_show has no resources");
  const match = resources.find((resource) => {
    if (!resource || typeof resource !== "object") return false;
    const row = resource as { datastore_active?: boolean; url?: string; id?: string };
    return row.datastore_active === true && typeof row.url === "string" && row.url.includes("new_isr_rain_daily");
  }) as { id?: string } | undefined;
  if (!match?.id) throw new Error("CKAN daily rain resource was not found");
  return match.id;
}

async function fetchStationRows(
  resourceId: string,
  govDataId: number,
  transport?: Transport,
): Promise<{ date: string; mm: number }[]> {
  const rows: { date: string; mm: number }[] = [];
  let offset = 0;
  let total = Infinity;
  while (offset < total && offset < 20000) {
    const params = new URLSearchParams({
      resource_id: resourceId,
      filters: JSON.stringify({ stn_num: govDataId }),
      fields: "stn_num,time_obs,rain_06_next",
      sort: "time_obs asc",
      limit: "1000",
      offset: String(offset),
    });
    const response = await getWithPolicy(`${DATASTORE_SEARCH}?${params.toString()}`, JSON_HEADERS, { transport });
    let payload: unknown;
    try {
      payload = JSON.parse(response.body);
    } catch {
      throw new Error("CKAN datastore response is not JSON");
    }
    const parsed = ckanSearchSchema.safeParse(payload);
    if (!parsed.success) throw new Error("CKAN datastore response failed schema validation");
    total = parsed.data.result.total ?? offset + parsed.data.result.records.length;
    for (const record of parsed.data.result.records) {
      if (Number(record.stn_num) !== govDataId) {
        throw new Error(`CKAN returned station ${String(record.stn_num)} instead of ${govDataId}`);
      }
      if (record.rain_06_next === null || record.rain_06_next === undefined || record.rain_06_next === "") {
        continue;
      }
      const mm = Number(record.rain_06_next);
      if (!Number.isFinite(mm)) throw new Error(`CKAN rain value is invalid on ${record.time_obs}`);
      rows.push({ date: record.time_obs, mm });
    }
    if (parsed.data.result.records.length < 1000) break;
    offset += parsed.data.result.records.length;
  }
  if (rows.length === 0) throw new Error(`CKAN returned no rows for station ${govDataId}`);
  return rows;
}
