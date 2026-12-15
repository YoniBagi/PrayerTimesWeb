import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { loadNormals } from "./normals.ts";
import { buildIngestPlan, type PreviousState } from "./pipeline.ts";
import { createSources, sourceName } from "./providers.ts";
import { applyPlan, closeDatabase, openDatabase, readPrevious } from "./rtdb.ts";
import { loadServiceAccount } from "./secrets.ts";

export function isDryRun(argv: readonly string[], env: NodeJS.ProcessEnv): boolean {
  return argv.includes("--dry-run") || env.RAIN_DRY_RUN === "1";
}

export function emptyPrevious(): PreviousState {
  return {
    summary: { 121: null, 74: null },
    raw10: { 121: {}, 74: {} },
    forecast: null,
    lastSeasonRa: { 121: null, 74: null },
  };
}

export async function main(argv: readonly string[], env: NodeJS.ProcessEnv): Promise<number> {
  try {
    const dryRun = isDryRun(argv, env);
    const now = new Date();
    const account = dryRun ? null : loadServiceAccount(env);
    let previous = emptyPrevious();
    if (!dryRun && account) {
      try {
        const db = await openDatabase(account);
        const stored = await readPrevious(db, now);
        previous = {
          summary: stored.summary,
          raw10: stored.raw10,
          forecast: stored.forecast,
          lastSeasonRa: stored.lastSeasonRa,
        };
      } catch (error) {
        if (error instanceof Error && error.message.startsWith("Firebase admin failed")) throw error;
        throw new Error("Could not read /rain. Check FIREBASE_SERVICE_ACCOUNT and database access.");
      }
    }

    const plan = await buildIngestPlan({
      now,
      previous,
      sources: createSources(env, now),
      normals: loadNormals(),
      sourceName: sourceName(env),
    });

    const header = dryRun ? "mode dry-run: no RTDB write and no secrets" : "mode write";
    console.log(header);
    console.log(plan.sample);
    if (env.GITHUB_STEP_SUMMARY) {
      appendFileSync(env.GITHUB_STEP_SUMMARY, `${header}\n\n\`\`\`\n${plan.sample}\n\`\`\`\n`);
    }

    if (!dryRun && account) {
      try {
        const db = await openDatabase(account);
        await applyPlan(db, plan);
        console.log("wrote /rain");
      } catch (error) {
        if (error instanceof Error && error.message.startsWith("Firebase admin failed")) throw error;
        throw new Error("Could not write /rain. Check FIREBASE_SERVICE_ACCOUNT and database access.");
      }
    }

    return plan.failJob ? 1 : 0;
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
      const message = error instanceof Error ? error.message : "Rain ingest failed.";
      console.error(message);
      process.exitCode = 1;
    })
    .finally(() => {
      process.exit(process.exitCode ?? 0);
    });
}
