import { jerusalemDate, seasonAxis, diffDays, addDays, clockInJerusalem } from '../logic/rainFormat';

/**
 * Development-only fixtures for screenshots (?rainPreview=loaded|stale|error|missing).
 * Chart arrays are returned separately from the summary, matching the series node.
 */
export interface PreviewNodes {
  summary121: unknown;
  summary74: unknown;
  series121: unknown;
  forecast: unknown;
}

export function buildPreview(kind: string, now: Date): PreviewNodes | null {
  if (kind === 'missing') {
    return { summary121: null, summary74: null, series121: null, forecast: null };
  }
  if (!['loaded', 'stale', 'error', 'estimate', 'forecast'].includes(kind)) return null;

  const today = jerusalemDate(now.toISOString());
  if (!today) return null;
  const axis = seasonAxis(today);
  const elapsed = Math.max(1, Math.min(axis.days, diffDays(axis.start, today) + 1));
  const fresh = new Date(now.getTime() - 12 * 60 * 1000).toISOString();
  const recent = new Date(now.getTime() - 30 * 60 * 1000).toISOString();
  const measured = kind === 'stale' ? yesterdayEvening(now) : kind === 'error' ? recent : fresh;

  const primary = station({
    measured,
    computed: measured,
    status: kind === 'error' ? 'error' : 'ok',
    source: kind === 'estimate' ? 'mock' : 'ims-site',
    seasonToDateMm: 118.4,
    normalToDateMm: 156,
    percentOfNormal: 76,
    seasonNormalMm: 533.8,
    lastSeasonToDateMm: 96,
    remainingToNormalMm: 415.4,
    aboveNormalMm: 0,
    rainDays: 14,
    last24hMm: 2.4,
    last7dMm: 13.5,
    last24hCoverage: 1,
    recentCollectionStartedAt: new Date(now.getTime() - 20 * 24 * 60 * 60 * 1000).toISOString(),
    dayCutoffLocal: cutoff(now),
    elapsed,
    endCurrent: 118.4,
    endLast: 96,
    endNormal: 156,
    today,
  });

  const compare = kind === 'error'
    ? emptyStation('error')
    : station({
        measured,
        computed: measured,
        status: 'ok',
        source: 'ims-site',
        seasonToDateMm: 109.4,
        normalToDateMm: 152,
        percentOfNormal: 72,
        seasonNormalMm: 520,
        lastSeasonToDateMm: 88,
        remainingToNormalMm: 410.6,
        aboveNormalMm: 0,
        rainDays: 12,
        last24hMm: 1.2,
        last7dMm: 9,
        last24hCoverage: 1,
        recentCollectionStartedAt: primary.recentCollectionStartedAt,
        dayCutoffLocal: primary.dayCutoffLocal,
        elapsed,
        endCurrent: 109.4,
        endLast: 88,
        endNormal: 152,
        today,
      });

  const forecast = kind === 'forecast'
    ? { fetchedAt: null, status: 'error', daily: null, hourly: null, total7dMm: null }
    : buildForecast(now, today);

  const primarySeries = {
    monthly: primary.monthly,
    cumulative: weeklyCumulative(primary.cumulative, 7),
  };
  const summary121 = {
    ...primary,
    monthly: null,
    cumulative: null,
    distanceKm: 3,
    tomorrow: { mm: 3.9, probPct: 80 },
  };
  const summary74 = { ...compare, monthly: null, cumulative: null, distanceKm: null, tomorrow: null };
  return {
    summary121,
    summary74,
    series121: kind === 'missing' ? null : primarySeries,
    forecast,
  };
}

function emptyStation(status: string) {
  return {
    source: null,
    lastMeasurementAt: null,
    computedAt: null,
    status,
    seasonToDateMm: null,
    normalToDateMm: null,
    percentOfNormal: null,
    seasonNormalMm: null,
    lastSeasonToDateMm: null,
    remainingToNormalMm: null,
    aboveNormalMm: null,
    rainDays: null,
    last24hMm: null,
    last7dMm: null,
    last24hCoverage: null,
    recentCollectionStartedAt: null,
    dayCutoffLocal: null,
    monthly: null,
    cumulative: null,
  };
}

function station(input: {
  measured: string;
  computed: string;
  status: string;
  source: string;
  seasonToDateMm: number;
  normalToDateMm: number;
  percentOfNormal: number;
  seasonNormalMm: number;
  lastSeasonToDateMm: number;
  remainingToNormalMm: number;
  aboveNormalMm: number;
  rainDays: number;
  last24hMm: number;
  last7dMm: number;
  last24hCoverage: number;
  recentCollectionStartedAt: string;
  dayCutoffLocal: string;
  elapsed: number;
  endCurrent: number;
  endLast: number;
  endNormal: number;
  today: string;
}) {
  const month = Number(input.today.slice(5, 7));
  const seasonMonths = [8, 9, 10, 11, 12, 1, 2, 3, 4, 5, 6, 7];
  const through = seasonMonths.slice(0, seasonMonths.indexOf(month) + 1);
  const actualByMonth: Record<number, number> = { 8: 0, 9: 0, 10: 12.4, 11: 58, 12: 48, 1: 62, 2: 40 };
  const normalByMonth: Record<number, number> = {
    8: 0, 9: 0.5, 10: 21, 11: 76, 12: 119, 1: 132, 2: 98, 3: 64, 4: 22, 5: 4, 6: 0, 7: 0,
  };
  const scale = input.endCurrent / 118.4;
  return {
    source: input.source,
    lastMeasurementAt: input.measured,
    computedAt: input.computed,
    status: input.status,
    seasonToDateMm: input.seasonToDateMm,
    normalToDateMm: input.normalToDateMm,
    percentOfNormal: input.percentOfNormal,
    seasonNormalMm: input.seasonNormalMm,
    lastSeasonToDateMm: input.lastSeasonToDateMm,
    remainingToNormalMm: input.remainingToNormalMm,
    aboveNormalMm: input.aboveNormalMm,
    rainDays: input.rainDays,
    last24hMm: input.last24hMm,
    last7dMm: input.last7dMm,
    last24hCoverage: input.last24hCoverage,
    recentCollectionStartedAt: input.recentCollectionStartedAt,
    dayCutoffLocal: input.dayCutoffLocal,
    monthly: through.map(item => ({
      month: item,
      actualMm: Math.round((actualByMonth[item] ?? 0) * scale * 10) / 10,
      normalMm: normalByMonth[item] ?? 0,
    })),
    cumulative: {
      current: curve(input.elapsed, input.endCurrent),
      last: curve(input.elapsed, input.endLast),
      normal: curve(input.elapsed, input.endNormal),
    },
  };
}

function curve(days: number, total: number): number[] {
  const weights: number[] = [];
  for (let i = 0; i < days; i += 1) {
    const t = days <= 1 ? 1 : i / (days - 1);
    weights.push(t < 0.42 ? 0.04 : (t - 0.42) ** 1.35 + 0.04);
  }
  let sum = 0;
  const cumulative = weights.map(weight => {
    sum += weight;
    return sum;
  });
  const scale = total / (cumulative[cumulative.length - 1] || 1);
  return cumulative.map(value => Math.round(value * scale * 10) / 10);
}

function weeklyCumulative(
  daily: { current: number[]; last: number[]; normal: number[] },
  step: number,
): { stepDays: number; currentLastDay: number; current: number[]; last: number[]; normal: number[] } {
  const lastDay = Math.max(0, daily.current.length - 1);
  return {
    stepDays: step,
    currentLastDay: lastDay,
    current: sampleDays(daily.current, step, true),
    last: sampleDays(daily.last, step, false),
    normal: sampleDays(daily.normal, step, false),
  };
}

function sampleDays(values: number[], step: number, includePartial: boolean): number[] {
  if (values.length === 0) return [];
  const lastDay = values.length - 1;
  const out: number[] = [];
  for (let day = 0; day <= lastDay; day += step) out.push(values[day]);
  const grid = (out.length - 1) * step;
  if (includePartial && lastDay !== grid) out.push(values[lastDay]);
  return out;
}

function yesterdayEvening(now: Date): string {
  const today = jerusalemDate(now.toISOString());
  if (!today) return new Date(now.getTime() - 20 * 60 * 60 * 1000).toISOString();
  const offset = cutoff(now) === '09:00' ? '+03:00' : '+02:00';
  return `${addDays(today, -1)}T18:00:00${offset}`;
}

function cutoff(now: Date): '08:00' | '09:00' {
  const day = jerusalemDate(now.toISOString());
  if (!day) return '08:00';
  const noon = clockInJerusalem(`${day}T12:00:00Z`);
  if (!noon) return '08:00';
  return Number(noon.slice(0, 2)) >= 15 ? '09:00' : '08:00';
}

function buildForecast(now: Date, today: string) {
  const dailySpec = [
    { mm: 6.5, prob: 100, code: 80 },
    { mm: 3.9, prob: 100, code: 80 },
    { mm: 0.7, prob: 50, code: 80 },
    { mm: 0, prob: 0, code: 3 },
    { mm: 0, prob: 3, code: 3 },
    { mm: 0, prob: 0, code: 2 },
    { mm: 2.4, prob: 70, code: 80 },
  ];
  const daily = dailySpec.map((day, index) => ({
    date: addDays(today, index),
    code: day.code,
    mm: day.mm,
    prob: day.prob,
  }));
  const hour0 = now.getTime() - (now.getTime() % 3600000);
  const hourly = Array.from({ length: 48 }, (_, index) => {
    const mm = hourAmount(index);
    const prob = mm >= 0.4 ? 90 : mm > 0 ? 45 : index > 26 && index < 36 ? 60 : 8;
    const code = mm >= 0.3 ? 80 : 3;
    return { t: new Date(hour0 + index * 3600000).toISOString(), code, mm, prob };
  });
  const total7dMm = Math.round(daily.reduce((sum, day) => sum + day.mm, 0) * 10) / 10;
  return {
    fetchedAt: now.toISOString(),
    status: 'ok',
    daily,
    hourly,
    total7dMm,
  };
}

function hourAmount(index: number): number {
  const early = [1.4, 1.6, 1.3, 0.8, 0.5, 0.4, 0.3, 0.1];
  if (index < early.length) return early[index];
  const later = [0.1, 0.3, 0.6, 0.9, 0.5, 0.2];
  if (index >= 30 && index < 30 + later.length) return later[index - 30];
  return 0;
}
