import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { formatMm, formatPercent, isStale, last24hNote, showsEstimateTag } from "../src/format.ts";

const vectors = JSON.parse(
  readFileSync(fileURLToPath(new URL("./rain-format-vectors.json", import.meta.url)), "utf8"),
) as {
  formatMm: [number | null, string][];
  formatPercent: [number | null, string][];
  isStale: { now: string; cases: [string, boolean][] };
  estimateTag: { cases: [string, boolean][] };
  last24hNote: {
    now: string;
    cases: [{ recentCollectionStartedAt: string | null; last24hCoverage: number | null }, string | null][];
  };
};

test("format vectors", () => {
  for (const [value, expected] of vectors.formatMm) {
    assert.equal(formatMm(value), expected);
  }
  for (const [value, expected] of vectors.formatPercent) {
    assert.equal(formatPercent(value), expected);
  }
  for (const [at, expected] of vectors.isStale.cases) {
    assert.equal(isStale(at, vectors.isStale.now), expected);
  }
  for (const [source, expected] of vectors.estimateTag.cases) {
    assert.equal(showsEstimateTag(source), expected);
  }
  for (const [input, expected] of vectors.last24hNote.cases) {
    assert.equal(last24hNote(input, vectors.last24hNote.now), expected);
  }
});
