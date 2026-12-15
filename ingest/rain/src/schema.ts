import { z } from "zod";

export const dailyPointSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  rd: z.number().min(0).max(500).nullable(),
  ra: z.number().min(0).max(5000).nullable(),
  ap: z.number().min(0).max(5000).nullable(),
  rpp: z.number().min(0).max(2000).nullable(),
  rps: z.number().min(0).max(2000).nullable(),
});

export const rainAccumEnvelopeSchema = z.object({
  data: z.object({
    season_start: z.string().optional(),
    rain_accumulated_map: z.record(z.string(), z.record(z.string(), z.unknown())),
    rain_accumulated_charts: z.record(z.string(), z.unknown()).optional(),
  }),
});

export const stationMetaSchema = z.object({
  sid: z.union([z.string(), z.number()]),
  name: z.string().optional(),
  lat: z.union([z.string(), z.number()]),
  lon: z.union([z.string(), z.number()]),
});

export const stationsEnvelopeSchema = z.object({
  data: z.record(z.string(), z.unknown()),
});

export const openMeteoSchema = z.object({
  timezone: z.literal("Asia/Jerusalem"),
  utc_offset_seconds: z.number(),
  daily: z.object({
    time: z.array(z.string()).length(7),
    weather_code: z.array(z.number().int().min(0).max(999).nullable()).length(7),
    precipitation_sum: z.array(z.number().min(0).max(1000).nullable()).length(7),
    precipitation_probability_max: z.array(z.number().min(0).max(100).nullable()).length(7),
  }),
  hourly: z.object({
    time: z.array(z.string()).min(48),
    weather_code: z.array(z.number().int().min(0).max(999).nullable()),
    precipitation: z.array(z.number().min(0).max(500).nullable()),
    precipitation_probability: z.array(z.number().min(0).max(100).nullable()),
  }),
});

export const ckanRecordSchema = z.object({
  stn_num: z.union([z.number(), z.string()]),
  time_obs: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  rain_06_next: z.union([z.number(), z.string(), z.null()]).optional(),
});

export const ckanSearchSchema = z.object({
  success: z.literal(true),
  result: z.object({
    total: z.number().optional(),
    records: z.array(ckanRecordSchema),
  }),
});

export const summaryStatusSchema = z.enum(["ok", "stale", "error"]);

export function parseNumber(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw === "string" && /^-?\d+(\.\d+)?$/.test(raw.trim())) return Number(raw.trim());
  return null;
}

export function shortError(error: unknown): string {
  if (error instanceof z.ZodError) return "response failed schema validation";
  if (error instanceof Error) return error.message.slice(0, 200);
  return "request failed";
}
