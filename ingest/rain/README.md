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

- `rain-ingest.yml`: cron lines `7,37`, `17,47`, and `27,57` (no personal access token and no external trigger), one job, `timeout-minutes: 10`. `workflow_dispatch` can run `ingest` or `seed`. Pull requests that touch `ingest/rain/**` or this workflow run the tests, an ingest dry run, and a seed dry run.
- After three failed non-pull-request runs, the workflow opens an issue labeled `rain-ingest-broken` and closes it on the next success.
- `rain-watchdog.yml`: hourly check of `/rain/computedAt`.
- `rain-keepalive.yml`: weekly commit so GitHub does not disable the public-repo cron after 60 days of inactivity.

## Realtime Database

`/rain/stations/{hafetz_haim|yavne}` stores ids, coordinates, distance, and the name returned by IMS.

`/rain/summary/{121|74}` is the node the home card reads. It holds scalars only: `source`, `lastMeasurementAt`, `computedAt`, `status`, `seasonToDateMm`, `normalToDateMm`, `percentOfNormal`, `seasonNormalMm`, `lastSeasonToDateMm`, `remainingToNormalMm`, `aboveNormalMm`, `rainDays`, `last24hMm`, `last7dMm`, `last24hCoverage`, `last24hFrom`, `recentCollectionStartedAt`, `dayCutoffLocal`, `distanceKm`, and `tomorrow`. `monthly` and `cumulative` are not written there. Each ingest update sets those two summary keys to null so an older payload cannot stay behind.

`distanceKm` is the station's distance from Yad Binyamin, the same number stored on `/rain/stations/{hafetz_haim|yavne}`. It is computed from that station's coordinates. When this run has no station list, the previous summary value is kept. When neither exists the field is null, not 0.

`tomorrow` is `{ mm, probPct }` for the forecast day whose `date` is tomorrow in Asia/Jerusalem (`addDays(jerusalemDate(now), 1)`), not a fixed array index. `mm` is the forecast precipitation in millimetres and `probPct` is the precipitation probability from 0 to 100. Both stations receive the same object. A forecast of 0 mm is stored as 0. When Open-Meteo fails, the same date match is applied to the previously stored `/rain/forecast.daily`. If that list has no matching day, or the matching day has no millimetres or probability, the field is null. That null is never written as 0.

`/rain/series/{121|74}` holds the chart payload, written in the same update as that station's summary. `monthly` is `[{ month, actualMm, normalMm }]`. `cumulative` is stored as child paths, not one replaced object: `stepDays` (7), `current`, `currentLastDay`, and `last` / `normal` only when that line was computed. A run that lacks normals or the previous season does not write `normal` or `last`, so the stored line stays. Index `i` is day `i * 7` since 1 August. `current` is sampled through the latest available day, and if that day is not on a 7-day boundary its value is appended as the final point. `currentLastDay` is that day's index since 1 August so a client can place the final point. `last` and `normal` cover the full season. A 365-day season is 53 points. A 366-day season appends the final day as well. `normal` is the 1991-2020 monthly normals spread across the days of each month and then sampled weekly. `normalToDateMm` on the summary is still the latest AP published by IMS. The previous season read from `/rain/daily` is the season before the one that contains today, not a fixed id.

The seed writes `series/{id}/cumulative/stepDays`, `cumulative/last`, and `cumulative/normal` for the archived season and deletes leftover `monthly` and `cumulative` keys on summary. Monthly bars still sitting on summary are copied onto series. The old daily cumulative is not copied, because the series node is weekly.

`/rain/daily/{id}/{season}/{date}`, `/rain/raw10/{id}/{epochMinute}`, `/rain/normals/{id}/{1..12}`, and `/rain/forecast` are unchanged. Realtime Database cannot store JSON null, so a missing key means null. If IMS omits AP on a day, that daily record has no `ap`. `raw10` is deleted after 26 hours. Clients never read `raw10`.

`last24hMm` and `last24hCoverage` are computed from stored `raw10/{id}` merged with the current `imslasthour` samples. The key is the epoch minute. The current sample wins when both have that minute, so a minute is never added twice. Samples older than 26 hours are dropped before the sum. The window is `(lastMeasurementAt - 24h, lastMeasurementAt]`. `last24hFrom` is the ISO timestamp of the earliest sample in that window, or null when the window is empty.

`status` is `ok`, `stale`, or `error` from source success and data freshness only. Partial 24-hour coverage does not change `status`. This package writes codes and measurements only. It does not write display sentences. Clients show the millimetre number when `last24hCoverage` is at least 0.9, and otherwise `rain_partial_value` with `rain_partial_since` or `rain_partial_gap`.

## Realtime Database rules

`rtdb.rules.fragment.json` is a fragment, not a rules file you can deploy. It contains only:

```json
{ "rain": { ".read": true, ".write": false } }
```

Merge that `rain` node by hand into the existing rules in the Firebase console. The fragment does not list children. `/rain/series` stays readable and not client-writable because `.read` and `.write` on `/rain` cover every child. Do not deploy or publish this fragment as the database rules. A full deploy would replace the rules for prayers, lessons, and businesses. No workflow and no script in this repository writes rules.

## Tests

`test/rain-calc-vectors.json` and `test/rain-format-vectors.json` are the shared QA vectors. The format vectors still carry the client display sentences. This package checks the matching codes (`rain_collected_since`, `rain_partial_gap`) and does not store those sentences. Everything else in this package is English, and stations are identified by id.
