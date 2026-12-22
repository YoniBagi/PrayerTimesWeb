import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { fetchLastSeason } from "./ckan.ts";
import { loadNormals } from "./normals.ts";
import { applySeason, closeDatabase, openDatabase } from "./rtdb.ts";
import { loadServiceAccount } from "./secrets.ts";
import { isDryRun } from "./run.ts";
import { previousSeasonId } from "./time.ts";

export async function main(argv: readonly string[], env: NodeJS.ProcessEnv): Promise<number> {
  try {
    const dryRun = isDryRun(argv, env);
    const now = new Date();
    const normals = loadNormals();
    const seasons = await fetchLastSeason(undefined, now);
    const lines = seasons.map(
      (season) =>
        `station ${season.apiId} season ${season.season} days=${season.days.length} totalMm=${season.seasonTotalMm} archiveMax=${season.archiveMax}`,
    );
    if (dryRun) lines.push("mode dry-run: no RTDB write and no secrets");
    console.log(lines.join("\n"));
    if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `${lines.join("\n")}\n`);
    if (dryRun) return 0;
    const account = loadServiceAccount(env);
    try {
      const db = await openDatabase(account);
      for (const season of seasons) {
        const months: Record<string, number> = {};
        const row = normals[season.apiId];
        for (let month = 1; month <= 12; month += 1) months[String(month)] = row.months[month];
        await applySeason(db, season.apiId, season.season, season.days, months);
      }
    } catch (error) {
      if (error instanceof Error && error.message.startsWith("Firebase admin failed")) throw error;
      throw new Error(
        `Could not write the ${previousSeasonId(now)} season. Check FIREBASE_SERVICE_ACCOUNT and database access.`,
      );
    }
    console.log("wrote last complete season and 1991-2020 normals");
    return 0;
  } finally {
    await closeDatabase();
  }
}

function launchedDirectly(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  return import.meta.url === pathToFileURL(entry).href;
}

if (launchedDirectly()) {
  main(process.argv.slice(2), process.env)
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error: unknown) => {
      const message = error instanceof Error ? error.message : "Rain seed failed.";
      console.error(message);
      process.exitCode = 1;
    })
    .finally(() => {
      process.exit(process.exitCode ?? 0);
    });
}
