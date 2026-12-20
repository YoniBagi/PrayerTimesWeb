import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  addDays,
  cumulativeDayIndex,
  formatChartDate,
  formatKm,
  formatMm,
  formatPercent,
  isStale,
  last24hDisplay,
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
  last24hDisplay: {
    cases: {
      last24hMm: number | null;
      last24hCoverage: number | null;
      last24hFrom: string | null;
      lastMeasurementAt: string | null;
      computedAt: string | null;
      showMm: boolean;
      mmText: string | null;
      note: string | null;
    }[];
  };
  tomorrowLine: { cases: [{ mm: number } | null, boolean][] };
  relativeAgo: { cases: ['minutes' | 'hours', number, string, string][] };
  cumulativeDay: {
    cases: [{
      series?: 'current' | 'last' | 'normal';
      index: number;
      length?: number;
      stepDays: number;
      seasonDays: number;
      currentLastDay?: number | null;
    }, number][];
  };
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
  for (const item of vectors.last24hDisplay.cases) {
    const view = last24hDisplay(item);
    assert.equal(view.showMm, item.showMm);
    if (item.showMm) {
      assert.equal(view.mm === null ? 'missing' : formatMm(view.mm), item.mmText);
      assert.equal(view.noteKey, null);
    } else {
      assert.equal(view.showMm, false);
      const note = view.noteKey === 'rain_partial_since'
        ? strings.rain_partial_since(view.time)
        : strings.rain_partial_gap;
      assert.equal(note, item.note);
      assert.equal(note.includes('null'), false);
      assert.equal(note.includes('00:00'), false);
      assert.equal(view.noteKey === 'rain_partial_gap' || view.noteKey === 'rain_partial_since', true);
    }
  }
  assert.equal(Object.keys(strings).filter(key => key.startsWith('rain_')).length, 76);
  for (const [tomorrow, shown] of vectors.tomorrowLine.cases) {
    assert.equal(showsTomorrowLine(tomorrow), shown);
  }
  for (const [unit, count, key, text] of vectors.relativeAgo.cases) {
    const phrase = relativeAgoPhrase(unit, count);
    assert.equal(phrase.key, key);
    assert.equal(phrase.text, text);
  }
  for (const [input, day] of vectors.cumulativeDay.cases) {
    assert.equal(cumulativeDayIndex(input), day);
  }
});

test('the last current point tooltip uses currentLastDay', () => {
  const start = '2026-08-01';
  const day = cumulativeDayIndex({
    series: 'current',
    index: 20,
    length: 21,
    stepDays: 7,
    seasonDays: 365,
    currentLastDay: 137,
  });
  const weeklySlot = 20 * 7;
  assert.equal(day, 137);
  assert.equal(addDays(start, day), '2026-12-16');
  assert.equal(formatChartDate(addDays(start, day)), formatChartDate('2026-12-16'));
  assert.notEqual(formatChartDate(addDays(start, day)), formatChartDate(addDays(start, weeklySlot)));
});

test('every interpolated rain string wraps each value in LRI and PDI', () => {
  const source = readFileSync(fileURLToPath(new URL('../src/strings/he.ts', import.meta.url)), 'utf8');
  for (const match of source.matchAll(/\$\{[^}]+\}/g)) {
    const at = match.index ?? 0;
    assert.equal(source.slice(at - 6, at), '\\u2066');
    assert.equal(source.slice(at + match[0].length, at + match[0].length + 6), '\\u2069');
  }
  const wrapped = (value: string) => `\u2066${value}\u2069`;
  const rendered: [string, string[]][] = [
    [strings.rain_percent_of_normal('P'), ['P']],
    [strings.rain_above_normal('M'), ['M']],
    [strings.rain_forecast_tomorrow('M'), ['M']],
    [strings.rain_full_days_until('T'), ['T']],
    [strings.rain_collected_since('D'), ['D']],
    [strings.rain_stale('T'), ['T']],
    [strings.rain_showing_last_saved('T'), ['T']],
    [strings.rain_normal_to_date('M'), ['M']],
    [strings.rain_season_normal('M'), ['M']],
    [strings.rain_last_season_line('M'), ['M']],
    [strings.rain_forecast_on_day('DAY', 'M'), ['DAY', 'M']],
    [strings.rain_approx_distance('K'), ['K']],
    [strings.rain_last_measurement('T'), ['T']],
    [strings.rain_updated_at('T'), ['T']],
    [strings.rain_yesterday_at('T'), ['T']],
    [strings.rain_minutes_ago_other(5), ['5']],
    [strings.rain_hours_ago_other(5), ['5']],
  ];
  for (const [text, values] of rendered) {
    for (const value of values) {
      assert.equal(text.includes(wrapped(value)), true, text);
      assert.equal(text.split(wrapped(value)).join('').includes(value), false, text);
    }
  }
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

