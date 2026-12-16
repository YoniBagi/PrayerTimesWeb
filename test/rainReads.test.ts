import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  HOME_RAIN_READS,
  PAGE_RAIN_READS,
  RAIN_CACHE_TTL_MS,
  rainCacheIsFresh,
} from '../src/data/rainPaths.ts';
import { parseSeries, parseStationSummary } from '../src/data/rain.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const allowed = new Set([
  'rain/summary/121',
  'rain/summary/74',
  'rain/series/121',
  'rain/forecast',
]);

test('home and rain page read only the allowed nodes', () => {
  assert.deepEqual([...HOME_RAIN_READS], ['rain/summary/121']);
  assert.deepEqual([...PAGE_RAIN_READS], [
    'rain/summary/121',
    'rain/summary/74',
    'rain/series/121',
    'rain/forecast',
  ]);
  for (const path of [...HOME_RAIN_READS, ...PAGE_RAIN_READS]) {
    assert.equal(allowed.has(path), true);
  }
});

test('source paths stay inside the allowlist and do not subscribe', () => {
  const files = walk(join(root, 'src')).filter(file => /\.(ts|tsx)$/.test(file));
  const literals = new Map<string, string[]>();
  for (const file of files) {
    const found = rainPathLiterals(stripComments(readFileSync(file, 'utf8')));
    if (found.length) literals.set(relative(root, file), found);
  }
  assert.deepEqual([...literals.keys()], ['src/data/rainPaths.ts']);
  const declared = new Set(literals.get('src/data/rainPaths.ts'));
  assert.deepEqual([...declared].sort(), [...allowed].sort());

  const rainFiles = ['rain.ts', 'rainPaths.ts', 'rainFetch.ts', 'rainLoad.ts', 'useRain.ts'];
  for (const name of rainFiles) {
    const source = stripComments(readFileSync(join(root, 'src/data', name), 'utf8'));
    assert.equal(source.includes('onValue'), false, name);
    assert.equal(source.includes('keepSynced'), false, name);
    assert.equal(/\bget\s*\(/.test(source) || name !== 'rainFetch.ts', true);
  }
  const fetchSource = stripComments(readFileSync(join(root, 'src/data/rainFetch.ts'), 'utf8'));
  const loadSource = stripComments(readFileSync(join(root, 'src/data/rainLoad.ts'), 'utf8'));
  assert.match(fetchSource, /\bget\s*\(/);
  assert.match(loadSource, /Promise\.allSettled/);
  assert.equal(loadSource.includes('Promise.all('), false);
});

test('cache is fresh for under 10 minutes and stale at 10 minutes', () => {
  const savedAt = 1_000_000;
  assert.equal(rainCacheIsFresh(savedAt, savedAt + RAIN_CACHE_TTL_MS - 1), true);
  assert.equal(rainCacheIsFresh(savedAt, savedAt + RAIN_CACHE_TTL_MS), false);
});

test('charts come from series, and a missing series or summary stays empty', () => {
  const summary = parseStationSummary({
    seasonToDateMm: 12,
    monthly: [{ month: 12, actualMm: 4, normalMm: 5 }],
    cumulative: { current: [1], normal: [2] },
  });
  assert.equal(summary?.seasonToDateMm, 12);
  assert.equal(summary?.monthly, null);
  assert.equal(summary?.cumulative, null);
  assert.equal(parseStationSummary(null), null);

  const series = parseSeries({
    monthly: [{ month: 12, actualMm: 4, normalMm: 5 }],
    cumulative: { current: [1], normal: [2], last: [0.5] },
  });
  assert.equal(series?.monthly?.[0]?.actualMm, 4);
  assert.deepEqual(series?.cumulative?.current, [1]);
  assert.equal(series?.cumulative?.stepDays, 1);
  assert.equal(series?.cumulative?.currentLastDay, null);
  assert.equal(parseSeries(null), null);
  const weekly = parseSeries({
    cumulative: { stepDays: 10, currentLastDay: 33, current: [1, 2], normal: [3, 4], last: [0] },
  });
  assert.equal(weekly?.cumulative?.stepDays, 10);
  assert.equal(weekly?.cumulative?.currentLastDay, 33);
});

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...walk(path));
    else out.push(path);
  }
  return out;
}

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/.*$/gm, '$1');
}

function rainPathLiterals(source: string): string[] {
  const found: string[] = [];
  const pattern = /(['"`])(rain(?:\/[^'"`]*)?)\1/g;
  for (const match of source.matchAll(pattern)) {
    if (match[2] === 'rain' || match[2].startsWith('rain/')) found.push(match[2]);
  }
  return found;
}
