import assert from "node:assert/strict";
import { test } from "node:test";
import { main } from "../src/run.ts";
import { loadServiceAccount } from "../src/secrets.ts";

const planted = "SUPERSECRETKEY";

test("missing, invalid, and wrong-project secrets fail without echoing the value", () => {
  assert.throws(() => loadServiceAccount({}), /FIREBASE_SERVICE_ACCOUNT is missing/);
  assert.throws(() => loadServiceAccount({ FIREBASE_SERVICE_ACCOUNT: planted }), (error: unknown) => {
    const message = error instanceof Error ? error.message : "";
    assert.match(message, /not JSON/);
    assert.equal(message.includes(planted), false);
    return true;
  });
  assert.throws(
    () => loadServiceAccount({ FIREBASE_SERVICE_ACCOUNT: `{"private_key":"${planted}"}` }),
    (error: unknown) => {
      const message = error instanceof Error ? error.message : "";
      assert.match(message, /missing required service account fields/);
      assert.equal(message.includes(planted), false);
      return true;
    },
  );
  const wrongProject = JSON.stringify({
    type: "service_account",
    project_id: "other-project",
    private_key: planted,
    client_email: "rain@example.com",
  });
  assert.throws(() => loadServiceAccount({ FIREBASE_SERVICE_ACCOUNT: wrongProject }), (error: unknown) => {
    const message = error instanceof Error ? error.message : "";
    assert.match(message, /timesprayersdb/);
    assert.equal(message.includes(planted), false);
    assert.equal(message.includes("other-project"), false);
    return true;
  });
});

test("dry-run does not read FIREBASE_SERVICE_ACCOUNT", async () => {
  const code = await main(["--dry-run"], {
    FIREBASE_SERVICE_ACCOUNT: planted,
    RAIN_DAILY_PROVIDER: "mock",
    RAIN_RECENT_PROVIDER: "mock",
    RAIN_FORECAST_PROVIDER: "mock",
  });
  assert.equal(code, 0);
});

test("write mode with a missing secret fails before any database call", async () => {
  await assert.rejects(() => main([], { RAIN_DAILY_PROVIDER: "mock" }), /FIREBASE_SERVICE_ACCOUNT is missing/);
});
