import { getWithPolicy, JSON_HEADERS, type Transport } from "./http.ts";
import { openMeteoSchema } from "./schema.ts";
import { YAD_BINYAMIN } from "./stations.ts";

export interface ForecastHour {
  t: string;
  code: number | null;
  mm: number | null;
  prob: number | null;
}

export interface ForecastDay {
  date: string;
  code: number | null;
  mm: number | null;
  prob: number | null;
}

export interface ForecastData {
  fetchedAt: string;
  daily: ForecastDay[];
  hourly: ForecastHour[];
  total7dMm: number | null;
}

export function forecastUrl(): string {
  const params = new URLSearchParams({
    latitude: String(YAD_BINYAMIN.lat),
    longitude: String(YAD_BINYAMIN.lon),
    daily: "weather_code,precipitation_sum,precipitation_probability_max",
    hourly: "weather_code,precipitation,precipitation_probability",
    forecast_days: "7",
    timezone: "Asia/Jerusalem",
  });
  return `https://api.open-meteo.com/v1/forecast?${params.toString()}`;
}

export async function fetchForecast(now: Date, transport?: Transport): Promise<ForecastData> {
  const response = await getWithPolicy(forecastUrl(), JSON_HEADERS, { transport });
  return parseForecast(response.body, now);
}

export function parseForecast(body: string, now: Date): ForecastData {
  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    throw new Error("Open-Meteo response is not JSON");
  }
  const parsed = openMeteoSchema.safeParse(payload);
  if (!parsed.success) throw new Error("Open-Meteo response failed schema validation");
  const data = parsed.data;
  if (
    data.hourly.weather_code.length !== data.hourly.time.length ||
    data.hourly.precipitation.length !== data.hourly.time.length ||
    data.hourly.precipitation_probability.length !== data.hourly.time.length
  ) {
    throw new Error("Open-Meteo hourly arrays differ in length");
  }
  const offset = formatOffset(data.utc_offset_seconds);
  const hourlyAll = data.hourly.time.map((time, index) => ({
    t: ensureSeconds(time) + offset,
    code: data.hourly.weather_code[index],
    mm: data.hourly.precipitation[index],
    prob: data.hourly.precipitation_probability[index],
    ms: Date.parse(ensureSeconds(time) + offset),
  }));
  const start = hourlyAll.findIndex((hour) => hour.ms >= now.getTime() - 30 * 60 * 1000);
  const hourly = (start === -1 ? hourlyAll : hourlyAll.slice(start)).slice(0, 48);
  if (hourly.length < 48) throw new Error("Open-Meteo returned fewer than 48 upcoming hours");
  const daily = data.daily.time.map((date, index) => ({
    date,
    code: data.daily.weather_code[index],
    mm: data.daily.precipitation_sum[index],
    prob: data.daily.precipitation_probability_max[index],
  }));
  const total7dMm = daily.every((day) => day.mm !== null)
    ? Math.round(daily.reduce((sum, day) => sum + (day.mm ?? 0), 0) * 10) / 10
    : null;
  return {
    fetchedAt: now.toISOString(),
    daily,
    hourly: hourly.map(({ t, code, mm, prob }) => ({ t, code, mm, prob })),
    total7dMm,
  };
}

function ensureSeconds(time: string): string {
  return time.length === 16 ? `${time}:00` : time;
}

function formatOffset(seconds: number): string {
  const sign = seconds >= 0 ? "+" : "-";
  const abs = Math.abs(seconds);
  const hours = String(Math.floor(abs / 3600)).padStart(2, "0");
  const minutes = String(Math.floor((abs % 3600) / 60)).padStart(2, "0");
  return `${sign}${hours}:${minutes}`;
}
