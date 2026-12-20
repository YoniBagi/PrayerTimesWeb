import { fetchLastSeason } from "./ckan.ts";
import { fetchDaily, fetchStationMeta } from "./ims-site.ts";
import { imsApiUnavailable } from "./ims-api.ts";
import { fetchForecast } from "./open-meteo.ts";
import type { IngestSources } from "./pipeline.ts";
import { addDays, jerusalemDate } from "./time.ts";

export function createSources(env: NodeJS.ProcessEnv, now: Date): IngestSources {
  const dailyName = env.RAIN_DAILY_PROVIDER || "ims-site";
  const forecastName = env.RAIN_FORECAST_PROVIDER || "open-meteo";
  return {
    daily: () => {
      if (dailyName === "ims-site") return fetchDaily();
      if (dailyName === "mock") return Promise.resolve(mockDaily(now));
      if (dailyName === "ims-api") return imsApiUnavailable(env);
      return Promise.reject(new Error(`Unknown RAIN_DAILY_PROVIDER: ${dailyName}`));
    },
    stations: () => {
      if (dailyName === "mock") return Promise.resolve([]);
      return fetchStationMeta();
    },
    forecast: () => {
      if (forecastName === "open-meteo") return fetchForecast(now);
      if (forecastName === "mock") return Promise.resolve(mockForecast(now));
      return Promise.reject(new Error(`Unknown RAIN_FORECAST_PROVIDER: ${forecastName}`));
    },
  };
}

export function sourceName(env: NodeJS.ProcessEnv): string {
  return env.RAIN_DAILY_PROVIDER || "ims-site";
}

export { fetchLastSeason };

function mockDaily(now: Date) {
  const latest = jerusalemDate(now);
  const closed = addDays(latest, -1);
  const closedPoint = {
    date: closed,
    rd: 0,
    ra: 10,
    ap: 20,
    rpp: 50,
    rps: 2,
  };
  const openPoint = { ...closedPoint, date: latest };
  return {
    stations: {
      121: { points: [closedPoint, openPoint] },
      74: { points: [{ ...closedPoint, ra: 8 }, { ...openPoint, ra: 8 }] },
    },
  };
}

function mockForecast(now: Date) {
  const day = jerusalemDate(now);
  return {
    fetchedAt: now.toISOString(),
    daily: Array.from({ length: 7 }, (_, index) => ({
      date: addDays(day, index),
      code: 0,
      mm: index === 0 ? 0 : 1,
      prob: 10,
    })),
    hourly: Array.from({ length: 48 }, (_, index) => ({
      t: new Date(now.getTime() + index * 60 * 60 * 1000).toISOString(),
      code: 0,
      mm: 0,
      prob: 10,
    })),
    total7dMm: 6,
  };
}
