export interface ServiceAccount {
  projectId: string;
  clientEmail: string;
  privateKey: string;
}

const REQUIRED = ["type", "project_id", "private_key", "client_email"] as const;

/** Parse the GitHub secret. Never include the secret value in an error. */
export function loadServiceAccount(env: NodeJS.ProcessEnv): ServiceAccount {
  const raw = env.FIREBASE_SERVICE_ACCOUNT;
  if (typeof raw !== "string" || raw.trim() === "") {
    throw new Error(
      "FIREBASE_SERVICE_ACCOUNT is missing. Add the timesprayersdb service account JSON as a GitHub Actions secret.",
    );
  }
  const trimmed = raw.trim();
  if (!trimmed.startsWith("{")) {
    throw new Error("FIREBASE_SERVICE_ACCOUNT is not JSON.");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new Error("FIREBASE_SERVICE_ACCOUNT is not valid JSON.");
  }
  if (!parsed || typeof parsed !== "object") {
    throw new Error("FIREBASE_SERVICE_ACCOUNT is not a JSON object.");
  }
  const record = parsed as Record<string, unknown>;
  for (const key of REQUIRED) {
    if (typeof record[key] !== "string" || (record[key] as string).trim() === "") {
      throw new Error("FIREBASE_SERVICE_ACCOUNT is missing required service account fields.");
    }
  }
  if (record.type !== "service_account") {
    throw new Error("FIREBASE_SERVICE_ACCOUNT is not a service account.");
  }
  if (record.project_id !== "timesprayersdb") {
    throw new Error("FIREBASE_SERVICE_ACCOUNT is not a service account for timesprayersdb.");
  }
  return {
    projectId: "timesprayersdb",
    clientEmail: record.client_email as string,
    privateKey: record.private_key as string,
  };
}
