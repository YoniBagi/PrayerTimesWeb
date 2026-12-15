import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fakeAccount = JSON.stringify({
  type: "service_account",
  project_id: "timesprayersdb",
  private_key: "test-only-private-key",
  client_email: "rain-test@example.com",
});
const exitLimitMs = 5_000;

interface RunResult {
  code: number | null;
  elapsedMs: number;
  events: string[];
  stdout: string;
  stderr: string;
}

function lines(log: string): string[] {
  return log
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function runEntry(script: string, overrides: Record<string, string>, args: readonly string[] = []): Promise<RunResult> {
  const dir = mkdtempSync(path.join(tmpdir(), "rain-shutdown-"));
  const logPath = path.join(dir, "admin.log");
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env.GITHUB_STEP_SUMMARY;
  delete env.RAIN_DRY_RUN;
  delete env.MOCK_ADMIN_FAIL;
  env.MOCK_ADMIN_LOG = logPath;
  env.FIREBASE_SERVICE_ACCOUNT = fakeAccount;
  Object.assign(env, overrides);
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      ["--experimental-strip-types", "--import", "./test/support/register-mock-admin.mjs", script, ...args],
      { cwd: root, env, stdio: ["ignore", "pipe", "pipe"] },
    );
    let stdout = "";
    let stderr = "";
    child.stdout?.setEncoding("utf8");
    child.stderr?.setEncoding("utf8");
    child.stdout?.on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr?.on("data", (chunk: string) => {
      stderr += chunk;
    });
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
    }, exitLimitMs + 3_000);
    child.on("error", (error) => {
      clearTimeout(timer);
      rmSync(dir, { recursive: true, force: true });
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      const elapsedMs = Date.now() - started;
      let log = "";
      try {
        log = readFileSync(logPath, "utf8");
      } catch {
        log = "";
      }
      rmSync(dir, { recursive: true, force: true });
      if (code === null) {
        reject(
          new Error(
            `${script} did not exit within ${exitLimitMs + 3_000}ms\nstdout:\n${stdout}\nstderr:\n${stderr}\nlog:\n${log}`,
          ),
        );
        return;
      }
      resolve({ code, elapsedMs, events: lines(log), stdout, stderr });
    });
  });
}

function assertExited(result: RunResult, code: number): void {
  assert.equal(result.code, code, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}\nevents: ${result.events.join(", ")}`);
  assert.ok(result.elapsedMs < exitLimitMs, `exited in ${result.elapsedMs}ms`);
  assert.equal(result.stdout.includes("test-only-private-key"), false);
  assert.equal(result.stderr.includes("test-only-private-key"), false);
}

function assertDeletedOnce(result: RunResult): void {
  assert.deepEqual(
    result.events.filter((event) => event.startsWith("delete ")),
    ["delete rain-ingest"],
  );
}

const mockProviders = {
  RAIN_DAILY_PROVIDER: "mock",
  RAIN_RECENT_PROVIDER: "mock",
  RAIN_FORECAST_PROVIDER: "mock",
};

test("run.ts closes the admin app and exits after a successful write", async () => {
  const result = await runEntry("src/run.ts", mockProviders);
  assertExited(result, 0);
  assert.ok(result.events.includes("init rain-ingest"));
  assert.ok(result.events.includes("update /rain"));
  assertDeletedOnce(result);
  assert.ok(result.events.indexOf("delete rain-ingest") > result.events.indexOf("update /rain"));
});

test("run.ts closes the admin app and exits when the write fails", async () => {
  const result = await runEntry("src/run.ts", { ...mockProviders, MOCK_ADMIN_FAIL: "update" });
  assertExited(result, 1);
  assert.ok(result.events.includes("update-fail /rain"));
  assert.equal(result.events.includes("update /rain"), false);
  assertDeletedOnce(result);
  assert.ok(result.events.indexOf("delete rain-ingest") > result.events.indexOf("update-fail /rain"));
});

test("run.ts closes the admin app and exits when the read fails", async () => {
  const result = await runEntry("src/run.ts", { ...mockProviders, MOCK_ADMIN_FAIL: "get" });
  assertExited(result, 1);
  assert.ok(result.events.includes("get-fail /rain"));
  assert.equal(result.events.includes("update /rain"), false);
  assertDeletedOnce(result);
});

test("seed.ts closes the admin app and exits after a successful write", async () => {
  const result = await runEntry("src/seed.ts", {});
  assertExited(result, 0);
  assert.ok(result.events.includes("ckan-mock"));
  assert.equal(
    result.events.filter((event) => event === "update /rain").length,
    2,
  );
  assertDeletedOnce(result);
  assert.ok(result.events.indexOf("delete rain-ingest") > result.events.lastIndexOf("update /rain"));
});

test("seed.ts closes the admin app and exits when the write fails", async () => {
  const result = await runEntry("src/seed.ts", { MOCK_ADMIN_FAIL: "update" });
  assertExited(result, 1);
  assert.ok(result.events.includes("ckan-mock"));
  assert.ok(result.events.includes("update-fail /rain"));
  assertDeletedOnce(result);
  assert.ok(result.events.indexOf("delete rain-ingest") > result.events.indexOf("update-fail /rain"));
});

test("watchdog.ts closes the admin app and exits after a successful read", async () => {
  const result = await runEntry("src/watchdog.ts", {});
  assertExited(result, 0);
  assert.ok(result.events.includes("get /rain/computedAt"));
  assertDeletedOnce(result);
  assert.ok(result.events.indexOf("delete rain-ingest") > result.events.indexOf("get /rain/computedAt"));
});

test("watchdog.ts closes the admin app and exits when the read fails", async () => {
  const result = await runEntry("src/watchdog.ts", { MOCK_ADMIN_FAIL: "get" });
  assertExited(result, 1);
  assert.ok(result.events.includes("get-fail /rain/computedAt"));
  assertDeletedOnce(result);
});

test("dry-run ingest exits without opening an admin app", async () => {
  const result = await runEntry(
    "src/run.ts",
    {
      ...mockProviders,
      FIREBASE_SERVICE_ACCOUNT: "SUPERSECRETKEY",
    },
    ["--dry-run"],
  );
  assertExited(result, 0);
  assert.equal(result.events.includes("init rain-ingest"), false);
  assert.equal(result.events.includes("delete rain-ingest"), false);
  assert.equal(result.stdout.includes("SUPERSECRETKEY"), false);
  assert.equal(result.stderr.includes("SUPERSECRETKEY"), false);
});
