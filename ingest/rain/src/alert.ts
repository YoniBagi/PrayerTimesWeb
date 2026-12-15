import { pathToFileURL } from "node:url";

export type RunConclusion = "success" | "failure" | "cancelled" | "skipped" | "startup_failure";

/** Current run has already failed. Open an issue when the two previous meaningful runs failed too. */
export function shouldOpenIssue(previousNewestFirst: readonly RunConclusion[]): boolean {
  const meaningful = previousNewestFirst.filter(
    (conclusion) => conclusion === "success" || conclusion === "failure",
  );
  return meaningful[0] === "failure" && meaningful[1] === "failure";
}

interface AlertOptions {
  event: string;
  outcome: "success" | "failure";
  runId: string;
  repository: string;
  token: string;
  server: string;
  fetchImpl?: typeof fetch;
}

export async function handleAlert(options: AlertOptions): Promise<void> {
  if (options.event === "pull_request") return;
  if (!options.token) throw new Error("GITHUB_TOKEN is missing.");
  const fetchImpl = options.fetchImpl ?? fetch;
  const [owner, repo] = options.repository.split("/");
  if (!owner || !repo) throw new Error("GITHUB_REPOSITORY is missing.");

  if (options.outcome === "success") {
    await closeOpenIssues(fetchImpl, options, owner, repo);
    return;
  }

  const previous = await previousConclusions(fetchImpl, options, owner, repo);
  if (!shouldOpenIssue(previous)) return;
  await ensureLabel(fetchImpl, options, owner, repo);
  const existing = await listOpenIssues(fetchImpl, options, owner, repo);
  if (existing.length > 0) return;
  const response = await github(fetchImpl, options, "POST", `/repos/${owner}/${repo}/issues`, {
    title: "Rain ingest failed 3 times in a row",
    labels: ["rain-ingest-broken"],
    body: [
      "Rain ingest failed 3 times in a row.",
      "",
      `Latest run: ${options.server}/${owner}/${repo}/actions/runs/${options.runId}`,
      "",
      "The job writes /rain in timesprayersdb. This issue closes after a successful run.",
    ].join("\n"),
  });
  if (!response.ok) throw new Error(`Could not open the rain ingest issue (HTTP ${response.status}).`);
}

async function closeOpenIssues(
  fetchImpl: typeof fetch,
  options: AlertOptions,
  owner: string,
  repo: string,
): Promise<void> {
  const issues = await listOpenIssues(fetchImpl, options, owner, repo);
  for (const issue of issues) {
    const response = await github(fetchImpl, options, "PATCH", `/repos/${owner}/${repo}/issues/${issue.number}`, {
      state: "closed",
      state_reason: "completed",
    });
    if (!response.ok) throw new Error(`Could not close issue ${issue.number} (HTTP ${response.status}).`);
  }
}

async function previousConclusions(
  fetchImpl: typeof fetch,
  options: AlertOptions,
  owner: string,
  repo: string,
): Promise<RunConclusion[]> {
  const response = await github(
    fetchImpl,
    options,
    "GET",
    `/repos/${owner}/${repo}/actions/workflows/rain-ingest.yml/runs?branch=main&per_page=20`,
  );
  if (!response.ok) throw new Error(`Could not list workflow runs (HTTP ${response.status}).`);
  const body = (await response.json()) as {
    workflow_runs?: { id: number; event: string; conclusion: RunConclusion | null }[];
  };
  return (body.workflow_runs ?? [])
    .filter((run) => String(run.id) !== options.runId && run.event !== "pull_request" && run.conclusion)
    .map((run) => run.conclusion as RunConclusion);
}

async function listOpenIssues(
  fetchImpl: typeof fetch,
  options: AlertOptions,
  owner: string,
  repo: string,
): Promise<{ number: number }[]> {
  const response = await github(
    fetchImpl,
    options,
    "GET",
    `/repos/${owner}/${repo}/issues?state=open&labels=rain-ingest-broken`,
  );
  if (!response.ok) throw new Error(`Could not list rain ingest issues (HTTP ${response.status}).`);
  const body = (await response.json()) as { number?: number }[];
  return body.filter((issue): issue is { number: number } => typeof issue.number === "number");
}

async function ensureLabel(
  fetchImpl: typeof fetch,
  options: AlertOptions,
  owner: string,
  repo: string,
): Promise<void> {
  const response = await github(fetchImpl, options, "POST", `/repos/${owner}/${repo}/labels`, {
    name: "rain-ingest-broken",
    color: "b60205",
    description: "Rain ingest failed three times in a row",
  });
  if (response.status === 422 || response.ok) return;
  throw new Error(`Could not create the rain-ingest-broken label (HTTP ${response.status}).`);
}

async function github(
  fetchImpl: typeof fetch,
  options: AlertOptions,
  method: string,
  path: string,
  body?: unknown,
): Promise<Response> {
  return fetchImpl(`https://api.github.com${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${options.token}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "SorekCommunity-RainIngest",
      "X-GitHub-Api-Version": "2022-11-28",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function launchedDirectly(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  return import.meta.url === pathToFileURL(entry).href;
}

if (launchedDirectly()) {
  const outcome = process.env.INGEST_OUTCOME === "success" ? "success" : "failure";
  handleAlert({
    event: process.env.GITHUB_EVENT_NAME ?? "",
    outcome,
    runId: process.env.GITHUB_RUN_ID ?? "",
    repository: process.env.GITHUB_REPOSITORY ?? "",
    token: process.env.GITHUB_TOKEN ?? "",
    server: process.env.GITHUB_SERVER_URL ?? "https://github.com",
  }).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : "Could not update the rain ingest issue.";
    console.error(message);
    process.exitCode = 1;
  });
}
