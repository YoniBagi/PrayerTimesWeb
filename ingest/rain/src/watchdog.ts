import { pathToFileURL } from "node:url";
import { closeDatabase, openDatabase, readComputedAt } from "./rtdb.ts";
import { loadServiceAccount } from "./secrets.ts";

const MAX_AGE_MS = 12 * 60 * 60 * 1000;

export async function main(env: NodeJS.ProcessEnv, now = new Date()): Promise<number> {
  try {
    const account = loadServiceAccount(env);
    let computedAt: string | null;
    try {
      const db = await openDatabase(account);
      computedAt = await readComputedAt(db);
    } catch (error) {
      if (error instanceof Error && error.message.startsWith("Firebase admin failed")) throw error;
      throw new Error("Could not read /rain/computedAt. Check FIREBASE_SERVICE_ACCOUNT and database access.");
    }
    if (!computedAt) {
      console.error("No rain ingest write is recorded at /rain/computedAt.");
      return 1;
    }
    const ageMs = now.getTime() - Date.parse(computedAt);
    if (!Number.isFinite(ageMs) || ageMs > MAX_AGE_MS) {
      const minutes = Number.isFinite(ageMs) ? Math.round(ageMs / 60000) : "unknown";
      console.error(`Last rain ingest write is ${minutes} minutes old (limit 720).`);
      return 1;
    }
    console.log(`Last rain ingest write is ${Math.round(ageMs / 60000)} minutes old.`);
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
  main(process.env)
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error: unknown) => {
      const message = error instanceof Error ? error.message : "Rain watchdog failed.";
      console.error(message);
      process.exitCode = 1;
    })
    .finally(() => {
      process.exit(process.exitCode ?? 0);
    });
}
