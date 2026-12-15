import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const monthSchema = z.record(z.string(), z.number());
const fileSchema = z.object({
  period: z.literal("1991-2020"),
  stations: z.record(
    z.string(),
    z.object({
      sheetStationId: z.number(),
      annualMm: z.number().positive(),
      months: monthSchema,
    }),
  ),
});

export interface StationNormals {
  annualMm: number;
  months: Record<number, number>;
  sheetStationId: number;
}

let cached: Record<number, StationNormals> | null = null;

export function loadNormals(): Record<number, StationNormals> {
  if (cached) return cached;
  const path = join(dirname(fileURLToPath(import.meta.url)), "../data/normals-1991-2020.json");
  const parsed = fileSchema.parse(JSON.parse(readFileSync(path, "utf8")));
  const stations: Record<number, StationNormals> = {};
  for (const [id, row] of Object.entries(parsed.stations)) {
    const months: Record<number, number> = {};
    for (let month = 1; month <= 12; month += 1) {
      const value = row.months[String(month)];
      if (typeof value !== "number") {
        throw new Error(`Normals for station ${id} are missing a month`);
      }
      months[month] = value;
    }
    stations[Number(id)] = {
      annualMm: row.annualMm,
      months,
      sheetStationId: row.sheetStationId,
    };
  }
  cached = stations;
  return stations;
}
