# Rain ingest

Server-side ingest for the Sorek rain dashboard. GitHub Actions pulls measurements and the forecast, computes the summary once, and writes `/rain` in the Firebase Realtime Database project `timesprayersdb`. The web and Android clients only read that tree.

Station ids:

| Key | API / XML | IMS site | data.gov.il archive |
| --- | --- | --- | --- |
| `hafetz_haim` | 121 | 69 | 138946 |
| `yavne` | 74 | 96 | 140198 |

The forecast is Open-Meteo for Yad Binyamin (`31.7974`, `34.82083`) with `timezone=Asia/Jerusalem`.

## Sources

- `https://ims.gov.il/he/rain_accum` and `rain_stations_data` every run. `RD`, `RA`, and `AP` are tenths of a millimetre. `RPP` and `RPS` are percents as published. `-999` and a missing chart value become null.
- `imslasthour.xml` for stations 121 and 74. Timestamps are Israel standard time (UTC+2) all year.
- Open-Meteo forecast only. It is not a measurement.
- data.gov.il CKAN daily rain is used only by the seed, and only for the complete 2025-08-01 through 2026-07-31 season. The archive's latest row is later than that season (29 Oct 2026 on the probe date), so dry days with no row are stored as 0 mm. The current season is not taken from CKAN.
- Monthly normals are the 1991-2020 IMS workbook, checked in as `data/normals-1991-2020.json`. Sheet station ids are 138947 (121) and 140201 (74), matched by coordinate. Annual totals are 533.81 mm and 525.65 mm.

Requests send `SorekCommunity-RainIngest/1.0 (+https://github.com/YoniBagi/PrayerTimesWeb)` first, then a browser User-Agent if that attempt fails or takes longer than 20 seconds. Each attempt times out after 90 seconds, with two retries and backoff. The four sources run under `Promise.allSettled`.

## Failure behaviour

A failed source does not write null or 0 over fields it owns. The previous value stays, and `status` becomes `error` (or `stale` when the payload is old or the 24-hour coverage is below 0.9). Null is written only when that field has no previous value. The other source and the other station are still written. The forecast is a separate update.

`computedAt` moves only when a station measurement was written. The watchdog fails when `/rain/computedAt` is missing or older than two hours.

## Commands

```bash
cd ingest/rain
npm ci
npm test
npm run ingest -- --dry-run
npm run seed -- --dry-run
```

`--dry-run` does not read `FIREBASE_SERVICE_ACCOUNT` and does not write. A real run needs that secret to be the `timesprayersdb` service account JSON. The process exits with a fixed message if the secret is missing or invalid, and it never prints the secret.

`RAIN_DAILY_PROVIDER` is `ims-site` (default), `mock`, or `ims-api`. `RAIN_RECENT_PROVIDER` is `ims-xml`, `mock`, or `ims-api`. `ims-api` is a stub until an IMS token exists. `RAIN_FORECAST_PROVIDER` is `open-meteo` or `mock`.

## Workflows

- `rain-ingest.yml`: cron `7,37 * * * *`, one job, `timeout-minutes: 10`. `workflow_dispatch` can run `ingest` or `seed`. Pull requests that touch `ingest/rain/**` or this workflow run the tests, an ingest dry run, and a seed dry run.
- After three failed non-pull-request runs, the workflow opens an issue labeled `rain-ingest-broken` and closes it on the next success.
- `rain-watchdog.yml`: hourly check of `/rain/computedAt`.
- `rain-keepalive.yml`: weekly commit so GitHub does not disable the public-repo cron after 60 days of inactivity.

## Realtime Database

`/rain/stations/{hafetz_haim|yavne}` stores ids, coordinates, distance, and the name returned by IMS.

`/rain/summary/{121|74}`, `/rain/daily/{id}/{season}/{date}`, `/rain/raw10/{id}/{epochMinute}`, `/rain/normals/{id}/{1..12}`, and `/rain/forecast` follow the plan. Realtime Database cannot store JSON null, so a missing key means null. Cumulative series are dense number arrays indexed from 1 August. If IMS omits AP on a day, that daily record has no `ap`, and the cumulative normal line repeats the previous AP so the index stays aligned. `normalToDateMm` is still the latest AP IMS published. `raw10` is deleted after 26 hours.

`status` is `ok`, `stale`, or `error` from source success and data freshness only. Partial 24-hour coverage is stored as `last24hCoverage` (and `recentCollectionStartedAt`). It does not change `status`. This package writes codes and measurements only. It does not write display sentences. Clients map `rain_collected_since` and `rain_partial_gap` in their own string files.

## Realtime Database rules

`rtdb.rules.fragment.json` is a fragment, not a rules file you can deploy. It contains only:

```json
{ "rain": { ".read": true, ".write": false } }
```

Merge that `rain` node by hand into the existing rules in the Firebase console. Do not deploy or publish this fragment as the database rules. A full deploy would replace the rules for prayers, lessons, and businesses. No workflow and no script in this repository writes rules.

## Tests

`test/rain-calc-vectors.json` and `test/rain-format-vectors.json` are the shared QA vectors. The format vectors still carry the client display sentences. This package checks the matching codes (`rain_collected_since`, `rain_partial_gap`) and does not store those sentences. Everything else in this package is English, and stations are identified by id.
