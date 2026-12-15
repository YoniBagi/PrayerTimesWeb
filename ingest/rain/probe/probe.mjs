#!/usr/bin/env node
/**
 * Reachability probe for the rain sources used by the upcoming dashboard.
 *
 * Run from a GitHub-hosted runner (see .github/workflows/ims-probe.yml).
 * Prints a summary table and appends the same report to $GITHUB_STEP_SUMMARY.
 * Exits 0 even when a source is blocked or fails its sanity check: the report
 * is the result. Exits non-zero only when the probe itself cannot run.
 *
 * Request shapes, taken from the live site on 2026-12-15:
 *
 * 1. imslasthour.xml
 *    GET https://ims.gov.il/sites/default/files/ims_data/xml_files/imslasthour.xml
 *    Accept: application/xml, text/xml
 *    Referer: https://ims.gov.il/he/CurrentDataXML
 *    The file is a <RealTimeData> document. Each <Observation> has
 *    <stn_num>, <stn_name>, <time_obs>, and <Rain> (millimetres).
 *    Stations: 121 חפץ חיים, 74 קבוצת יבנה. Six observations per station.
 *
 * 2. Daily / accumulated rain, from the AngularJS page
 *    https://ims.gov.il/he/AccumulatedRain
 *    (themes/imst/js/app/pages/rain-accumulated/rain-accumulated.controller.js).
 *    The controller calls $http.get with no query string and no body:
 *      GET /he/rain_accum
 *      GET /he/rain_stations_data
 *    AngularJS on that page sends only its default JSON Accept header
 *    (application/json, text/plain, star/star) and does not set
 *    X-Requested-With or an Authorization header.
 *    A browser also sends Referer: https://ims.gov.il/he/AccumulatedRain.
 *    rain_accum JSON: data.rain_accumulated_map[YYYY-MM-DD][sid] =
 *      { RD, RA, RPP, RPS } as strings in tenths of a millimetre.
 *    Site station ids: 69 חפץ חיים, 96 קבוצת יבנה.
 *    rain_stations_data JSON: data["s-<n>"] = { sid, name, lat, lon, ... }.
 *
 * 3. data.gov.il CKAN, dataset a63133ab-a03a-49b6-8c1b-a5de10197a5b
 *    ("ארכיון נתונים מטאורולוגיים"). The "גשם יומי" resource id is resolved
 *    at runtime via package_show (it changes when the resource is republished).
 *    GET https://data.gov.il/api/3/action/datastore_search
 *      ?resource_id=<id>&filters={"stn_num":<id>}&limit=1
 *      &fields=stn_num,time_obs,rain_06_next
 *    Archive station ids: 138946 חפץ חיים, 140198 קבוצת יבנה.
 *    rain_06_next is millimetres (not tenths). No API key.
 *
 * Each request is sent twice: once with a browser User-Agent, once with the
 * User-Agent header omitted (curl -H "User-Agent:").
 */

import { execFile } from "node:child_process";
import { appendFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const DATASET_ID = "a63133ab-a03a-49b6-8c1b-a5de10197a5b";
const XML_URL =
  "https://ims.gov.il/sites/default/files/ims_data/xml_files/imslasthour.xml";
const RAIN_ACCUM_URL = "https://ims.gov.il/he/rain_accum";
const RAIN_STATIONS_URL = "https://ims.gov.il/he/rain_stations_data";
const PACKAGE_SHOW_URL =
  "https://data.gov.il/api/3/action/package_show?id=" + DATASET_ID;
const DATASTORE_SEARCH = "https://data.gov.il/api/3/action/datastore_search";

const XML_STATIONS = [
  { id: "121", place: "חפץ חיים" },
  { id: "74", place: "קבוצת יבנה" },
];
const SITE_STATIONS = [
  { id: "69", place: "חפץ חיים" },
  { id: "96", place: "קבוצת יבנה" },
];
const GOV_STATIONS = [
  { id: 138946, place: "חפץ חיים" },
  { id: 140198, place: "קבוצת יבנה" },
];

const ACCEPT_LANGUAGE = "he-IL,he;q=0.9,en-US;q=0.8,en;q=0.7";

function imsJsonHeaders() {
  return {
    Accept: "application/json, text/plain, */*",
    "Accept-Language": ACCEPT_LANGUAGE,
    Referer: "https://ims.gov.il/he/AccumulatedRain",
  };
}

function xmlHeaders() {
  return {
    Accept: "application/xml, text/xml, */*;q=0.8",
    "Accept-Language": ACCEPT_LANGUAGE,
    Referer: "https://ims.gov.il/he/CurrentDataXML",
  };
}

function ckanHeaders() {
  return {
    Accept: "application/json",
    "Accept-Language": ACCEPT_LANGUAGE,
  };
}

/**
 * @param {string} url
 * @param {Record<string, string>} headers
 * @param {{ omitUserAgent?: boolean }} [opts]
 */
async function httpGet(url, headers, opts = {}) {
  const headerArgs = [];
  for (const [key, value] of Object.entries(headers)) {
    headerArgs.push("-H", `${key}: ${value}`);
  }
  // An empty User-Agent value tells curl to omit the header entirely,
  // instead of sending its own curl/<version> agent.
  headerArgs.push("-H", opts.omitUserAgent ? "User-Agent:" : `User-Agent: ${BROWSER_UA}`);

  const args = [
    "--silent",
    "--show-error",
    "--location",
    "--max-redirs",
    "5",
    "--max-time",
    "60",
    "--proto",
    "=https",
    "--output",
    "-",
    "--write-out",
    "\n__PROBE__%{http_code}\t%{content_type}\t%{time_total}\t%{size_download}",
    ...headerArgs,
    url,
  ];

  const started = Date.now();
  let stdout = "";
  let stderr = "";
  let transportError = "";
  try {
    const result = await execFileAsync("curl", args, {
      encoding: "buffer",
      timeout: 75_000,
      maxBuffer: 32 * 1024 * 1024,
    });
    stdout = result.stdout;
    stderr = result.stderr?.toString("utf8") ?? "";
  } catch (error) {
    stdout = error.stdout ?? Buffer.alloc(0);
    stderr = error.stderr ? error.stderr.toString("utf8") : "";
    transportError = (stderr || error.message || "curl failed").trim().slice(0, 300);
  }

  const marker = Buffer.from("\n__PROBE__");
  const markerAt = stdout.lastIndexOf(marker);
  let body = stdout;
  let httpCode = 0;
  let contentType = "";
  let seconds = (Date.now() - started) / 1000;
  let wireBytes = body.length;
  if (markerAt >= 0) {
    body = stdout.subarray(0, markerAt);
    const meta = stdout.subarray(markerAt + marker.length).toString("utf8").trim();
    const [code, ctype, time, size] = meta.split("\t");
    httpCode = Number(code) || 0;
    contentType = ctype && ctype !== "null" ? ctype : "";
    if (time && !Number.isNaN(Number(time))) seconds = Number(time);
    if (size && !Number.isNaN(Number(size))) wireBytes = Number(size);
  }

  return {
    url,
    transportOk: !transportError && httpCode !== 0,
    transportError,
    status: httpCode,
    contentType,
    seconds,
    bytes: body.length,
    wireBytes,
    body,
  };
}

function bodyTitle(body) {
  const text = body.subarray(0, 1500).toString("utf8");
  const match = /<title>([\s\S]*?)<\/title>/i.exec(text);
  if (!match) return "";
  return match[1].replace(/\s+/g, " ").trim().slice(0, 100);
}

function isBlocked(res) {
  if (res.status === 403) return true;
  const head = res.body.subarray(0, 4000).toString("utf8").toLowerCase();
  const cloudfront =
    head.includes("cloudfront") &&
    (head.includes("403") ||
      head.includes("request blocked") ||
      head.includes("the request could not be satisfied"));
  return cloudfront;
}

function classify(res, sanityOk) {
  if (!res.transportOk) return "failed";
  if (isBlocked(res)) return "blocked";
  if (res.status !== 200) return "failed";
  if (!sanityOk) return "failed";
  return "ok";
}

function asText(body) {
  return body.toString("utf8");
}

function parseJson(body) {
  return JSON.parse(asText(body));
}

function observations(xml) {
  const found = [];
  const re = /<Observation>([\s\S]*?)<\/Observation>/g;
  let match;
  while ((match = re.exec(xml))) {
    const block = match[1];
    const num = /<stn_num>(\d+)<\/stn_num>/.exec(block)?.[1] ?? "";
    const name = /<stn_name>([^<]*)<\/stn_name>/.exec(block)?.[1]?.trim() ?? "";
    const time = /<time_obs>([^<]*)<\/time_obs>/.exec(block)?.[1]?.trim() ?? "";
    const rainMatch = /<Rain(?:\s*\/>|>([^<]*)<\/Rain>)/.exec(block);
    found.push({
      num,
      name,
      time,
      rain: rainMatch ? (rainMatch[1] ?? "") : null,
    });
  }
  return found;
}

function checkXml(res) {
  if (!res.transportOk) return { ok: false, detail: res.transportError || "no response" };
  const title = bodyTitle(res.body);
  if (isBlocked(res)) {
    return { ok: false, detail: title ? `block page: ${title}` : "HTTP 403" };
  }
  if (res.status !== 200) {
    return { ok: false, detail: title ? `HTTP ${res.status}: ${title}` : `HTTP ${res.status}` };
  }
  const xml = asText(res.body);
  if (!xml.includes("<RealTimeData")) {
    return { ok: false, detail: title ? `not IMS XML (${title})` : "not IMS XML" };
  }
  const obs = observations(xml);
  const parts = [];
  let ok = true;
  for (const station of XML_STATIONS) {
    const rows = obs.filter((row) => row.num === station.id);
    if (rows.length === 0) {
      ok = false;
      parts.push(`missing stn_num ${station.id} (${station.place})`);
      continue;
    }
    const withRain = rows.filter((row) => row.rain !== null);
    if (withRain.length === 0) {
      ok = false;
      parts.push(`${station.id} has no Rain element`);
      continue;
    }
    const latest = rows[rows.length - 1];
    const rainText = latest.rain === "" ? "empty" : latest.rain;
    parts.push(
      `${station.id} ${latest.name || station.place} ×${rows.length} Rain=${rainText} @${latest.time || "?"}`,
    );
  }
  return { ok, detail: parts.join("; ") };
}

function tenthsToMm(raw) {
  if (typeof raw !== "string" && typeof raw !== "number") return null;
  const text = String(raw).trim();
  if (!/^-?\d+(\.\d+)?$/.test(text)) return null;
  return Number(text) / 10;
}

function formatMm(value) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function checkRainAccum(res) {
  if (!res.transportOk) return { ok: false, detail: res.transportError || "no response" };
  const title = bodyTitle(res.body);
  if (isBlocked(res)) return { ok: false, detail: title ? `block page: ${title}` : "HTTP 403" };
  if (res.status !== 200) {
    return { ok: false, detail: title ? `HTTP ${res.status}: ${title}` : `HTTP ${res.status}` };
  }
  let payload;
  try {
    payload = parseJson(res.body);
  } catch {
    return { ok: false, detail: title ? `not JSON (${title})` : "not JSON" };
  }
  const map = payload?.data?.rain_accumulated_map;
  if (!map || typeof map !== "object") {
    return { ok: false, detail: "missing data.rain_accumulated_map" };
  }
  const dates = Object.keys(map);
  if (dates.length === 0) return { ok: false, detail: "rain_accumulated_map is empty" };
  const latest = dates.reduce((max, date) => (date > max ? date : max), dates[0]);
  const day = map[latest];
  const parts = [`${dates.length} days, latest ${latest}`];
  let ok = true;
  for (const station of SITE_STATIONS) {
    const row = day?.[station.id];
    const rd = tenthsToMm(row?.RD);
    const ra = tenthsToMm(row?.RA);
    if (!row || rd === null || ra === null) {
      ok = false;
      parts.push(`missing ${station.id} ${station.place}`);
      continue;
    }
    parts.push(`${station.id} ${station.place} RD=${formatMm(rd)} RA=${formatMm(ra)} mm`);
  }
  return { ok, detail: parts.join("; ") };
}

function checkRainStations(res) {
  if (!res.transportOk) return { ok: false, detail: res.transportError || "no response" };
  const title = bodyTitle(res.body);
  if (isBlocked(res)) return { ok: false, detail: title ? `block page: ${title}` : "HTTP 403" };
  if (res.status !== 200) {
    return { ok: false, detail: title ? `HTTP ${res.status}: ${title}` : `HTTP ${res.status}` };
  }
  let payload;
  try {
    payload = parseJson(res.body);
  } catch {
    return { ok: false, detail: title ? `not JSON (${title})` : "not JSON" };
  }
  const data = payload?.data;
  if (!data || typeof data !== "object") return { ok: false, detail: "missing data object" };
  const stations = Object.values(data).filter((item) => item && typeof item === "object" && item.sid);
  const parts = [`${stations.length} stations`];
  let ok = stations.length >= 20;
  if (!ok) parts[0] = `only ${stations.length} stations`;
  for (const station of SITE_STATIONS) {
    const row = stations.find((item) => String(item.sid) === station.id);
    const name = typeof row?.name === "string" ? row.name.trim() : "";
    if (!row || !name) {
      ok = false;
      parts.push(`missing sid ${station.id} ${station.place}`);
      continue;
    }
    parts.push(`sid ${station.id} ${name}`);
  }
  return { ok, detail: parts.join("; ") };
}

function checkCkan(res, station) {
  if (!res.transportOk) return { ok: false, detail: res.transportError || "no response" };
  const title = bodyTitle(res.body);
  if (isBlocked(res)) return { ok: false, detail: title ? `block page: ${title}` : "HTTP 403" };
  if (res.status !== 200) {
    return { ok: false, detail: title ? `HTTP ${res.status}: ${title}` : `HTTP ${res.status}` };
  }
  let payload;
  try {
    payload = parseJson(res.body);
  } catch {
    return { ok: false, detail: title ? `not JSON (${title})` : "not JSON" };
  }
  if (payload?.success !== true) return { ok: false, detail: "CKAN success is not true" };
  const records = payload?.result?.records;
  const total = payload?.result?.total;
  if (!Array.isArray(records) || records.length === 0) {
    return { ok: false, detail: `no records for stn_num ${station.id}` };
  }
  const row = records[0];
  if (Number(row?.stn_num) !== station.id) {
    return { ok: false, detail: `record stn_num ${row?.stn_num} is not ${station.id}` };
  }
  const rain = row.rain_06_next;
  const when = row.time_obs ?? "?";
  const count = typeof total === "number" ? total : records.length;
  return {
    ok: count > 0,
    detail: `stn ${station.id} ${station.place} records=${count} sample ${when} rain=${rain} mm`,
  };
}

function datastoreUrl(resourceId, stationId) {
  const params = new URLSearchParams({
    resource_id: resourceId,
    filters: JSON.stringify({ stn_num: stationId }),
    limit: "1",
    fields: "stn_num,time_obs,rain_06_next",
    sort: "time_obs desc",
  });
  return `${DATASTORE_SEARCH}?${params.toString()}`;
}

function cell(value) {
  return String(value ?? "").replace(/\|/g, "/").replace(/\r?\n/g, " ");
}

function rank(result) {
  if (result === "blocked") return 2;
  if (result === "failed") return 1;
  return 0;
}

function worse(left, right) {
  return rank(left) >= rank(right) ? left : right;
}

async function probeRequest(url, headers, omitUserAgent, check) {
  const res = await httpGet(url, headers, { omitUserAgent });
  let sanity;
  try {
    sanity = check(res);
  } catch (error) {
    sanity = { ok: false, detail: `check error: ${error.message}` };
  }
  const result = classify(res, sanity.ok);
  return { res, sanity, result };
}

function rowFromProbe(source, uaLabel, probe) {
  const { res, sanity, result } = probe;
  return {
    source,
    ua: uaLabel,
    status: res.transportOk ? String(res.status) : "—",
    bytes: res.transportOk ? String(res.bytes) : "—",
    contentType: res.contentType || (res.transportOk ? "—" : "—"),
    seconds: res.seconds.toFixed(2),
    sanity: sanity.detail || (result === "ok" ? "ok" : res.transportError || "—"),
    result,
  };
}

function combineStationProbes(source, uaLabel, probes) {
  const result = probes.reduce((acc, probe) => worse(acc, probe.result), "ok");
  const statuses = probes.map((probe) =>
    probe.res.transportOk ? String(probe.res.status) : "error",
  );
  const status = statuses.every((code) => code === statuses[0])
    ? statuses[0] === "error"
      ? "—"
      : statuses[0]
    : GOV_STATIONS.map((station, index) => `${station.id}=${statuses[index]}`).join(" ");
  const bytes = probes.reduce((sum, probe) => sum + (probe.res.bytes || 0), 0);
  const seconds = probes.reduce((sum, probe) => sum + probe.res.seconds, 0);
  const types = [...new Set(probes.map((probe) => probe.res.contentType).filter(Boolean))];
  return {
    source,
    ua: uaLabel,
    status,
    bytes: String(bytes),
    contentType: types.join(" / ") || "—",
    seconds: seconds.toFixed(2),
    sanity: probes.map((probe) => probe.sanity.detail).filter(Boolean).join("; "),
    result,
  };
}

function markdownTable(rows) {
  const header = [
    "Source",
    "User-Agent",
    "HTTP",
    "Bytes",
    "Content-Type",
    "Seconds",
    "Sanity",
    "Result",
  ];
  const lines = [
    `| ${header.join(" | ")} |`,
    `| ${header.map(() => "---").join(" | ")} |`,
  ];
  for (const row of rows) {
    lines.push(
      `| ${[
        row.source,
        row.ua,
        row.status,
        row.bytes,
        row.contentType,
        row.seconds,
        row.sanity,
        row.result,
      ]
        .map(cell)
        .join(" | ")} |`,
    );
  }
  return lines.join("\n");
}

function verdict(rows) {
  const blocked = rows.filter((row) => row.result === "blocked");
  const failed = rows.filter((row) => row.result === "failed");
  if (blocked.length === 0 && failed.length === 0) {
    return {
      headline: "All probed requests returned real data.",
      hebrew: "כל הבקשות החזירו נתונים אמיתיים. אין סימן לחסימה בריצה הזו.",
    };
  }
  const parts = [];
  if (blocked.length) {
    parts.push(
      `blocked: ${blocked.map((row) => `${row.source} (${row.ua})`).join(", ")}`,
    );
  }
  if (failed.length) {
    parts.push(`failed: ${failed.map((row) => `${row.source} (${row.ua})`).join(", ")}`);
  }
  const hebrewBits = [];
  if (blocked.length) hebrewBits.push(`חסימה ב-${blocked.length}`);
  if (failed.length) hebrewBits.push(`כשל ב-${failed.length}`);
  return {
    headline: parts.join(". ") + ".",
    hebrew: `יש מקורות שלא זמינים מהמכונה הזו (${hebrewBits.join(", ")}). השורות המסומנות blocked או failed בטבלה הן המקורות האלה.`,
  };
}

function annotate(rows) {
  for (const row of rows) {
    if (row.result === "ok") continue;
    const message = `${row.source} [${row.ua}] HTTP ${row.status}: ${row.sanity}`.replace(
      /\r?\n/g,
      " ",
    );
    console.log(`::warning title=IMS probe ${row.result}::${message}`);
  }
}

async function publicIp() {
  try {
    const res = await httpGet("https://api.ipify.org", { Accept: "text/plain" }, {});
    const ip = asText(res.body).trim();
    if (res.status === 200 && /^[0-9a-fA-F.:]+$/.test(ip)) return ip;
  } catch {
    // IP is only context for the report.
  }
  return "unknown";
}

function runnerLabel() {
  const bits = ["RUNNER_NAME", "RUNNER_OS", "RUNNER_ARCH", "RUNNER_ENVIRONMENT", "ImageOS"].flatMap(
    (key) => (process.env[key] ? [`${key}=${process.env[key]}`] : []),
  );
  return bits.length > 0 ? bits.join(", ") : "local (not GitHub Actions)";
}

async function ipPlace(ip) {
  if (!ip || ip === "unknown") return "unknown";
  try {
    const res = await httpGet(
      `https://ipinfo.io/${encodeURIComponent(ip)}/json`,
      { Accept: "application/json" },
      {},
    );
    if (res.status !== 200) return "unknown";
    const data = parseJson(res.body);
    const place = [data.city, data.region, data.country].filter(Boolean).join(", ");
    const org = data.org ? ` (${data.org})` : "";
    return place ? `${place}${org}` : "unknown";
  } catch {
    return "unknown";
  }
}

async function resolveDailyRainResource() {
  const res = await httpGet(PACKAGE_SHOW_URL, ckanHeaders(), {});
  if (!res.transportOk || res.status !== 200) {
    const title = bodyTitle(res.body);
    throw new Error(
      res.transportError ||
        `package_show HTTP ${res.status}${title ? ` (${title})` : ""}`,
    );
  }
  const payload = parseJson(res.body);
  const resources = payload?.result?.resources;
  if (!Array.isArray(resources)) throw new Error("package_show has no resources");
  const match = resources.find((resource) => {
    const name = resource?.name ?? "";
    const url = resource?.url ?? "";
    return (
      resource?.datastore_active === true &&
      (name === "גשם יומי" || url.includes("new_isr_rain_daily"))
    );
  });
  if (!match?.id) throw new Error('datastore resource "גשם יומי" was not found');
  return { id: match.id, name: match.name || "גשם יומי" };
}

async function runProbe() {
  const when = new Date().toISOString();
  const ip = await publicIp();
  const place = await ipPlace(ip);
  const runner = runnerLabel();
  const rows = [];

  const singleSources = [
    {
      source: "imslasthour.xml",
      url: XML_URL,
      headers: xmlHeaders(),
      check: checkXml,
    },
    {
      source: "rain_accum",
      url: RAIN_ACCUM_URL,
      headers: imsJsonHeaders(),
      check: checkRainAccum,
    },
    {
      source: "rain_stations_data",
      url: RAIN_STATIONS_URL,
      headers: imsJsonHeaders(),
      check: checkRainStations,
    },
  ];

  for (const source of singleSources) {
    for (const omitUserAgent of [false, true]) {
      const uaLabel = omitUserAgent ? "none" : "browser";
      console.log(`Probing ${source.source} (${uaLabel})...`);
      const probe = await probeRequest(source.url, source.headers, omitUserAgent, source.check);
      rows.push(rowFromProbe(source.source, uaLabel, probe));
    }
  }

  let resourceNote = "";
  let resourceId = "";
  try {
    console.log("Resolving data.gov.il daily-rain resource...");
    const resource = await resolveDailyRainResource();
    resourceId = resource.id;
    resourceNote = `גשם יומי \`${resource.id}\``;
  } catch (error) {
    resourceNote = `could not resolve גשם יומי (${error.message})`;
  }

  for (const omitUserAgent of [false, true]) {
    const uaLabel = omitUserAgent ? "none" : "browser";
    if (!resourceId) {
      rows.push({
        source: "ckan daily rain",
        ua: uaLabel,
        status: "—",
        bytes: "—",
        contentType: "—",
        seconds: "0.00",
        sanity: resourceNote,
        result: "failed",
      });
      continue;
    }
    console.log(`Probing CKAN daily rain (${uaLabel})...`);
    const probes = [];
    for (const station of GOV_STATIONS) {
      const url = datastoreUrl(resourceId, station.id);
      probes.push(
        await probeRequest(url, ckanHeaders(), omitUserAgent, (res) => checkCkan(res, station)),
      );
    }
    rows.push(combineStationProbes("ckan daily rain", uaLabel, probes));
  }

  const summary = verdict(rows);
  const markdown = [
    "## IMS source probe",
    "",
    "בדיקה האם המכונה שהריצה את ה-workflow מגיעה למקורות הגשם של השמ\"ט ושל data.gov.il, או נחסמת.",
    "ה-job נשאר ירוק גם כשמקור חסום: הדוח הוא התוצאה.",
    "",
    `**מסקנה:** ${summary.hebrew}`,
    "",
    `**Verdict:** ${summary.headline}`,
    "",
    `- When: ${when}`,
    `- Public IP: \`${ip}\``,
    `- IP location: ${place}`,
    `- Runner: ${runner}`,
    `- CKAN dataset: \`${DATASET_ID}\``,
    `- CKAN resource: ${resourceNote}`,
    `- Browser User-Agent: \`${BROWSER_UA}\``,
    "- `none` means the User-Agent header was omitted, not replaced with curl's own agent.",
    "",
    markdownTable(rows),
    "",
    "### Requests",
    "",
    `- \`imslasthour.xml\`: GET, stations ${XML_STATIONS.map((s) => s.id).join(" and ")} with a Rain element.`,
    "- `rain_accum` and `rain_stations_data`: GET, no query string, the same calls the AccumulatedRain page makes (`Accept: application/json, text/plain, */*`, `Referer: https://ims.gov.il/he/AccumulatedRain`). RD/RA in the table are millimetres (the payload stores tenths).",
    `- CKAN: GET \`datastore_search\` with \`filters={"stn_num":138946}\` and \`{"stn_num":140198}\`, \`limit=1\`. Seconds and bytes for that row are the two calls combined.`,
    "",
    "`ok` means HTTP 200 and the payload contained the expected stations. `blocked` means HTTP 403 or a CloudFront block page. `failed` means the request did not return usable data.",
    "",
  ].join("\n");

  console.log("");
  console.log(markdown);
  annotate(rows);

  if (process.env.GITHUB_STEP_SUMMARY) {
    await appendFile(process.env.GITHUB_STEP_SUMMARY, markdown);
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function selfTest() {
  const xml = `<?xml version="1.0"?>
<RealTimeData>
  <Observation>
    <stn_name>HAFEZ HAYYIM</stn_name>
    <stn_num>121</stn_num>
    <time_obs>2026-12-15T22:20:00</time_obs>
    <Rain>0</Rain>
  </Observation>
  <Observation>
    <stn_name>KVUTZAT YAVNE</stn_name>
    <stn_num>74</stn_num>
    <time_obs>2026-12-15T22:20:00</time_obs>
    <Rain>1.2</Rain>
  </Observation>
</RealTimeData>`;
  const xmlRes = {
    transportOk: true,
    status: 200,
    body: Buffer.from(xml),
  };
  const xmlCheck = checkXml(xmlRes);
  assert(xmlCheck.ok, xmlCheck.detail);
  assert(xmlCheck.detail.includes("121"), "xml station 121");
  assert(xmlCheck.detail.includes("74"), "xml station 74");

  const blocked = checkXml({
    transportOk: true,
    status: 403,
    body: Buffer.from("<html><title>403 ERROR</title>Generated by cloudfront</html>"),
  });
  assert(!blocked.ok, "403 should fail sanity");
  assert(
    classify(
      { transportOk: true, status: 403, body: Buffer.from("cloudfront 403") },
      false,
    ) === "blocked",
    "403 classifies as blocked",
  );
  assert(
    classify({ transportOk: false, status: 0, body: Buffer.alloc(0), transportError: "timeout" }, false) ===
      "failed",
    "timeout classifies as failed",
  );

  const accum = {
    data: {
      rain_accumulated_map: {
        "2026-08-01": { 69: { RD: "0", RA: "0" }, 96: { RD: "0", RA: "0" } },
        "2026-12-14": { 69: { RD: "12", RA: "3262", RPP: "220", RPS: "61" }, 96: { RD: "2", RA: "3855" } },
      },
    },
  };
  const accumCheck = checkRainAccum({
    transportOk: true,
    status: 200,
    body: Buffer.from(JSON.stringify(accum)),
  });
  assert(accumCheck.ok, accumCheck.detail);
  assert(accumCheck.detail.includes("RD=1.2"), accumCheck.detail);
  assert(accumCheck.detail.includes("RA=326.2"), accumCheck.detail);
  assert(accumCheck.detail.includes("latest 2026-12-14"), accumCheck.detail);

  const stations = {
    data: Object.fromEntries(
      Array.from({ length: 20 }, (_, index) => [
        `s-${index + 1}`,
        { sid: String(index + 1), name: `station ${index + 1}` },
      ]),
    ),
  };
  stations.data["s-69"] = { sid: "69", name: "חפץ חיים" };
  stations.data["s-96"] = { sid: "96", name: "קבוצת יבנה" };
  const stationsCheck = checkRainStations({
    transportOk: true,
    status: 200,
    body: Buffer.from(JSON.stringify(stations)),
  });
  assert(stationsCheck.ok, stationsCheck.detail);

  const ckan = checkCkan(
    {
      transportOk: true,
      status: 200,
      body: Buffer.from(
        JSON.stringify({
          success: true,
          result: {
            total: 1158,
            records: [{ stn_num: 138946, time_obs: "2026-10-29", rain_06_next: 0.2 }],
          },
        }),
      ),
    },
    GOV_STATIONS[0],
  );
  assert(ckan.ok, ckan.detail);
  assert(ckan.detail.includes("records=1158"), ckan.detail);

  const missing = checkCkan(
    {
      transportOk: true,
      status: 200,
      body: Buffer.from(JSON.stringify({ success: true, result: { total: 0, records: [] } })),
    },
    GOV_STATIONS[1],
  );
  assert(!missing.ok, "empty CKAN result must fail");

  console.log("self-test ok");
}

function launchedDirectly() {
  const entry = process.argv[1];
  if (!entry) return false;
  return import.meta.url === pathToFileURL(entry).href;
}

if (launchedDirectly()) {
  if (process.argv.includes("--self-test")) {
    selfTest();
  } else {
    runProbe().catch((error) => {
      console.error(error);
      process.exit(1);
    });
  }
}
