import { fetchLastSeason } from "./ckan.ts";
import { fetchDaily, fetchStationMeta } from "./ims-site.ts";
import { imsApiUnavailable } from "./ims-api.ts";
import { fetchRecent } from "./ims-xml.ts";
import { fetchForecast } from "./open-meteo.ts";
import type { IngestSources } from "./pipeline.ts";
import { addDays, jerusalemDate } from "./time.ts";

export function createSources(env: NodeJS.ProcessEnv, now: Date): IngestSources {
  const dailyName = env.RAIN_DAILY_PROVIDER || "ims-site";
  const recentName = env.RAIN_RECENT_PROVIDER || "ims-xml";
  const forecastName = env.RAIN_FORECAST_PROVIDER || "open-meteo";
  return {
    daily: () => {
      if (dailyName === "ims-site") return fetchDaily();
      if (dailyName === "mock") return Promise.resolve(mockDaily(now));
      if (dailyName === "ims-api") return imsApiUnavailable(env);
      return Promise.reject(new Error(`Unknown RAIN_DAILY_PROVIDER: ${dailyName}`));
    },
    recent: () => {
      if (recentName === "ims-xml") return fetchRecent();
      if (recentName === "mock") return Promise.resolve(mockRecent(now));
      if (recentName === "ims-api") return imsApiUnavailable(env);
      return Promise.reject(new Error(`Unknown RAIN_RECENT_PROVIDER: ${recentName}`));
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
  const point = {
    date: latest,
    rd: 0,
    ra: 10,
    ap: 20,
    rpp: 50,
    rps: 2,
  };
  return {
    stations: {
      121: { points: [point] },
      74: { points: [{ ...point, ra: 8 }] },
    },
  };
}

function mockRecent(now: Date) {
  const at = now.toISOString();
  return {
    stations: {
      121: [{ at, mm: 0 }],
      74: [{ at, mm: 0 }],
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
