import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  clockInJerusalem,
  cumulativeDayIndex,
  formatKm,
  formatMm,
  formatPercent,
  isStale,
  last24hNote,
  relativeUpdate,
  showsEstimateTag,
  showsTomorrowLine,
} from '../src/logic/rainFormat.ts';
import { parseStationSummary } from '../src/data/rain.ts';
import { relativeAgoPhrase } from '../src/rain/phrases.ts';
import { strings } from '../src/strings/he.ts';

const vectorsPath = fileURLToPath(
  new URL('../shared/test-data/rain-format-vectors.json', import.meta.url),
);
const vectors = JSON.parse(readFileSync(vectorsPath, 'utf8')) as {
  formatMm: [number | null, string][];
  formatPercent: [number | null, string][];
  isStale: { now: string; cases: [string, boolean][] };
  estimateTag: { cases: [string, boolean][] };
  last24hNote: {
    now: string;
    cases: [
      { recentCollectionStartedAt: string | null; last24hCoverage: number | null },
      string | null,
    ][];
  };
  tomorrowLine: { cases: [{ mm: number } | null, boolean][] };
  relativeAgo: { cases: ['minutes' | 'hours', number, string, string][] };
};

test('shared rain-format-vectors.json', () => {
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
  for (const [input, display] of vectors.last24hNote.cases) {
    const note = last24hNote(input, vectors.last24hNote.now);
    if (display === null) {
      assert.equal(note, null);
    } else if (display === 'missing') {
      assert.equal(note, 'missing');
    } else if (display === strings.rain_partial_gap) {
      assert.deepEqual(note, { key: 'rain_partial_gap' });
    } else {
      assert.equal(note && typeof note === 'object' ? note.key : null, 'rain_collected_since');
      assert.ok(note && typeof note === 'object' && note.key === 'rain_collected_since');
      if (note && typeof note === 'object' && note.key === 'rain_collected_since') {
        assert.equal(strings.rain_collected_since(note.time).replace(/[\u2066\u2069]/g, ''), display);
        assert.equal(note.time, clockInJerusalem(input.recentCollectionStartedAt ?? ''));
      }
    }
  }
  for (const [tomorrow, shown] of vectors.tomorrowLine.cases) {
    assert.equal(showsTomorrowLine(tomorrow), shown);
  }
  for (const [unit, count, key, text] of vectors.relativeAgo.cases) {
    const phrase = relativeAgoPhrase(unit, count);
    assert.equal(phrase.key, key);
    assert.equal(phrase.text, text);
  }
});

test('interpolated rain strings wrap each value in LRI and PDI', () => {
  const wrapped = (value: string) => `\u2066${value}\u2069`;
  const amount = '12.5';
  const time = '08:00';
  const cases = [
    strings.rain_above_normal(amount),
    strings.rain_forecast_tomorrow(amount),
    strings.rain_full_days_until(time),
    strings.rain_collected_since(time),
    strings.rain_showing_last_saved(time),
    strings.rain_forecast_on_day('DAY', amount),
    strings.rain_approx_distance('3'),
    strings.rain_last_measurement(time),
  ];
  assert.equal(cases.length, 8);
  assert.equal(cases[0].includes(wrapped(amount)), true);
  assert.equal(cases[1].includes(wrapped(amount)), true);
  assert.equal(cases[2].includes(wrapped(time)), true);
  assert.equal(cases[3].includes(wrapped(time)), true);
  assert.equal(cases[4].includes(wrapped(time)), true);
  assert.equal(cases[5].includes(wrapped(amount)), true);
  assert.equal(cases[5].includes(wrapped('DAY')), false);
  assert.equal(cases[6].includes(wrapped('3')), true);
  assert.equal(cases[7].includes(wrapped(time)), true);
});

test('relative time uses the Jerusalem calendar', () => {
  const now = '2026-12-15T22:00:00+02:00';
  assert.deepEqual(relativeUpdate('2026-12-15T21:40:00+02:00', now), {
    kind: 'minutes',
    count: 20,
  });
  assert.deepEqual(relativeUpdate('2026-12-15T14:00:00+02:00', now), {
    kind: 'hours',
    count: 8,
  });
  assert.deepEqual(relativeUpdate('2026-12-14T18:00:00+02:00', now), {
    kind: 'yesterday',
    time: '18:00',
  });
  assert.deepEqual(relativeUpdate('2026-12-15T18:00:00+02:00', '2026-12-16T01:20:00+02:00'), {
    kind: 'yesterday',
    time: '18:00',
  });
  assert.equal(isStale('2026-12-15T16:00:00+02:00', now), false);
  assert.equal(isStale('2026-12-15T15:59:00+02:00', now), true);
});

test('home tomorrow line uses only the summary hint', () => {
  assert.equal(showsTomorrowLine(null), false);
  assert.equal(showsTomorrowLine({ mm: null }), false);
  assert.equal(showsTomorrowLine({ mm: 0 }), false);
  assert.equal(showsTomorrowLine({ mm: 0.99 }), false);
  assert.equal(showsTomorrowLine({ mm: 1 }), true);
  assert.equal(showsTomorrowLine({ mm: 3.9 }), true);
  const parsed = parseStationSummary({ seasonToDateMm: 10, tomorrow: { mm: 2.5, probPct: 70 } });
  assert.equal(showsTomorrowLine(parsed?.tomorrow ?? null), true);
  const hidden = parseStationSummary({ seasonToDateMm: 10, tomorrow: { mm: 0.4, probPct: 90 } });
  assert.equal(showsTomorrowLine(hidden?.tomorrow ?? null), false);
  const missing = parseStationSummary({ seasonToDateMm: 10 });
  assert.equal(missing?.tomorrow, null);
  assert.equal(showsTomorrowLine(missing?.tomorrow ?? null), false);
});

test('distance is shown only when summary.distanceKm is present', () => {
  const withDistance = parseStationSummary({ seasonToDateMm: 10, distanceKm: 3.24 });
  assert.equal(withDistance?.distanceKm, 3.24);
  assert.equal(formatKm(withDistance?.distanceKm ?? null), '3.2');
  const missing = parseStationSummary({ seasonToDateMm: 10 });
  assert.equal(missing?.distanceKm, null);
  assert.equal(formatKm(missing?.distanceKm ?? null), null);
  const absent = parseStationSummary({ seasonToDateMm: 10, distanceKm: null });
  assert.equal(absent?.distanceKm, null);
});

test('cumulative x positions follow stepDays and currentLastDay', () => {
  assert.equal(cumulativeDayIndex({
    series: 'normal', index: 2, length: 10, stepDays: 7, currentLastDay: 136,
  }), 14);
  assert.equal(cumulativeDayIndex({
    series: 'last', index: 3, length: 10, stepDays: 7, currentLastDay: 136,
  }), 21);
  assert.equal(cumulativeDayIndex({
    series: 'current', index: 19, length: 21, stepDays: 7, currentLastDay: 136,
  }), 133);
  assert.equal(cumulativeDayIndex({
    series: 'current', index: 20, length: 21, stepDays: 7, currentLastDay: 136,
  }), 136);
  assert.equal(cumulativeDayIndex({
    series: 'normal', index: 20, length: 21, stepDays: 7, currentLastDay: 136,
  }), 140);
  assert.equal(cumulativeDayIndex({
    series: 'current', index: 19, length: 20, stepDays: 7, currentLastDay: 133,
  }), 133);
  assert.equal(cumulativeDayIndex({
    series: 'current', index: 5, length: 10, stepDays: 0, currentLastDay: null,
  }), 5);
  assert.equal(cumulativeDayIndex({
    series: 'normal', index: 3, length: 5, stepDays: 10, currentLastDay: 33,
  }), 30);
  assert.equal(cumulativeDayIndex({
    series: 'current', index: 4, length: 5, stepDays: 10, currentLastDay: 33,
  }), 33);
});
