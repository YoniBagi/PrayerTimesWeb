import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BROWSER_USER_AGENT,
  getWithPolicy,
  PROJECT_USER_AGENT,
  REQUEST_TIMEOUT_MS,
  type Transport,
} from "../src/http.ts";

function scripted(steps: { status: number; body: string; durationMs: number; throw?: boolean }[]): {
  transport: Transport;
  calls: { userAgent: string; timeoutMs: number }[];
} {
  const calls: { userAgent: string; timeoutMs: number }[] = [];
  let index = 0;
  const transport: Transport = async (request) => {
    const step = steps[Math.min(index, steps.length - 1)];
    index += 1;
    calls.push({
      userAgent: request.headers["User-Agent"] ?? "",
      timeoutMs: request.timeoutMs,
    });
    if (step.throw) throw new Error("timeout");
    return { status: step.status, body: step.body, durationMs: step.durationMs };
  };
  return { transport, calls };
}

test("project user agent is used when it is fast", async () => {
  const { transport, calls } = scripted([{ status: 200, body: "ok", durationMs: 100 }]);
  const result = await getWithPolicy("https://example.test/rain", { Accept: "application/json" }, {
    transport,
    sleep: async () => {},
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].userAgent, PROJECT_USER_AGENT);
  assert.equal(calls[0].timeoutMs, REQUEST_TIMEOUT_MS);
  assert.equal(result.body, "ok");
});

test("a slow project user agent falls back to the browser user agent", async () => {
  const { transport, calls } = scripted([
    { status: 200, body: "slow", durationMs: 21_000 },
    { status: 200, body: "fast", durationMs: 400 },
  ]);
  const result = await getWithPolicy("https://example.test/rain", {}, { transport, sleep: async () => {} });
  assert.equal(calls.map((call) => call.userAgent).join("|"), `${PROJECT_USER_AGENT}|${BROWSER_USER_AGENT}`);
  assert.equal(result.body, "fast");
});

test("a slow success is kept when the browser fallback fails", async () => {
  const { transport, calls } = scripted([
    { status: 200, body: "slow", durationMs: 21_000 },
    { status: 500, body: "SUPERSECRET", durationMs: 10 },
    { status: 500, body: "SUPERSECRET", durationMs: 10 },
  ]);
  const result = await getWithPolicy("https://example.test/rain", {}, { transport, sleep: async () => {} });
  assert.equal(calls.length, 3);
  assert.equal(calls[0].userAgent, PROJECT_USER_AGENT);
  assert.equal(calls[1].userAgent, BROWSER_USER_AGENT);
  assert.equal(result.body, "slow");
  assert.equal(result.body.includes("SUPERSECRET"), false);
});

test("a failed request error does not include the response body", async () => {
  const { transport } = scripted([
    { status: 500, body: "SUPERSECRETKEY", durationMs: 5 },
    { status: 500, body: "SUPERSECRETKEY", durationMs: 5 },
    { status: 500, body: "SUPERSECRETKEY", durationMs: 5 },
  ]);
  await assert.rejects(
    () => getWithPolicy("https://example.test/rain", {}, { transport, sleep: async () => {} }),
    (error: unknown) => {
      const message = error instanceof Error ? error.message : "";
      assert.equal(message.includes("SUPERSECRETKEY"), false);
      assert.match(message, /HTTP 500/);
      return true;
    },
  );
});
