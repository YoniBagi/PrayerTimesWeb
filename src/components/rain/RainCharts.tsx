import { useState } from 'react';
import type { PointerEvent } from 'react';
import styles from './RainCharts.module.css';
import {
  addDays,
  cumulativeDayIndex,
  formatChartDate,
  formatHourLabel,
  formatMm,
  formatPercent,
  formatMonthShort,
  jerusalemDate,
  niceCeil,
  type CumulativeSeriesKind,
} from '../../logic/rainFormat';

interface CumulativeProps {
  start: string;
  seasonDays: number;
  todayIndex: number;
  stepDays: number;
  currentLastDay: number | null;
  current: (number | null)[];
  last: (number | null)[] | null;
  normal: (number | null)[];
  season: string;
  lastSeason: string;
  average: string;
  ariaLabel: string;
}

interface MonthBar {
  month: number;
  actualMm: number | null;
  normalMm: number | null;
  partial: boolean;
}

interface MonthlyProps {
  months: MonthBar[];
  actual: string;
  average: string;
  partial: string;
  ariaLabel: string;
}

interface HourPoint {
  t: string;
  mm: number | null;
  prob: number | null;
}

interface HourlyProps {
  hours: HourPoint[];
  perHour: string;
  chance: string;
  now: string;
  tomorrow: string;
  unit: string;
  ariaLabel: string;
}

const C_W = 360;
const C_H = 200;
const C_L = 8;
const C_R = 318;
const C_T = 14;
const C_B = 168;

export function CumulativeChart(props: CumulativeProps) {
  const [hover, setHover] = useState<number | null>(null);
  const yMax = niceCeil(maxOf(props.current, props.last, props.normal) * 1.08);
  const xOfDay = (day: number) => {
    if (props.seasonDays <= 1) return C_R;
    const clamped = Math.max(0, Math.min(props.seasonDays - 1, day));
    return C_R - (clamped / (props.seasonDays - 1)) * (C_R - C_L);
  };
  const yOf = (value: number) => C_B - (value / yMax) * (C_B - C_T);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map(step => yMax * step);
  const months = [8, 10, 12, 2, 4, 6];
  const currentDays = sampleDays(
    'current',
    props.current.length,
    props.stepDays,
    props.seasonDays,
    props.currentLastDay,
  );
  const normalDays = sampleDays('normal', props.normal.length, props.stepDays, props.seasonDays, null);
  const lastDays = props.last
    ? sampleDays('last', props.last.length, props.stepDays, props.seasonDays, null)
    : null;
  const snapped = hover === null ? null : snapDay(hover, [currentDays, normalDays, lastDays ?? []]);
  const rows = snapped === null ? [] : seriesRows(props, snapped, currentDays, normalDays, lastDays);

  return (
    <div>
      <svg
        className={styles.chart}
        viewBox={`0 0 ${C_W} ${C_H}`}
        role="img"
        aria-label={props.ariaLabel}
        onPointerMove={event => setHover(indexFromX(event, C_W, C_L, C_R, props.seasonDays))}
        onPointerLeave={() => setHover(null)}
      >
        {ticks.map(tick => (
          <g key={tick}>
            <line x1={C_L} x2={C_R} y1={yOf(tick)} y2={yOf(tick)} className={styles.grid} />
            <text x={C_R + 6} y={yOf(tick) + 3} className={styles.axis} textAnchor="start">
              {tickLabel(tick)}
            </text>
          </g>
        ))}
        <path d={linePath(props.normal, normalDays, xOfDay, yOf)} className={styles.normal} />
        {props.last && lastDays && <path d={linePath(props.last, lastDays, xOfDay, yOf)} className={styles.last} />}
        <path d={linePath(props.current, currentDays, xOfDay, yOf)} className={styles.current} />
        {props.todayIndex >= 0 && props.todayIndex < props.seasonDays && (
          <line
            x1={xOfDay(props.todayIndex)}
            x2={xOfDay(props.todayIndex)}
            y1={C_T}
            y2={C_B}
            className={styles.today}
          />
        )}
        {lastPoint(props.current, currentDays, xOfDay, yOf)}
        {months.map(month => {
          const index = monthIndex(props.start, month);
          if (index < 0 || index >= props.seasonDays) return null;
          return (
            <text
              key={month}
              x={xOfDay(index)}
              y={C_H - 6}
              className={styles.axis}
              textAnchor="middle"
              direction="rtl"
            >
              {formatMonthShort(month)}
            </text>
          );
        })}
        {snapped !== null && (
          <HoverTip
            x={xOfDay(snapped)}
            title={formatChartDate(addDays(props.start, snapped))}
            rows={rows}
            plotLeft={C_L}
            plotRight={C_R}
            plotTop={C_T}
          />
        )}
      </svg>
      <div className={styles.legend}>
        <span><i className={styles.swatchCurrent} />{props.season}</span>
        <span><i className={styles.swatchLast} />{props.lastSeason}</span>
        <span><i className={styles.swatchNormal} />{props.average} <bdi dir="ltr">1991–2020</bdi></span>
      </div>
    </div>
  );
}

export function MonthlyChart(props: MonthlyProps) {
  const [hover, setHover] = useState<number | null>(null);
  const count = Math.max(props.months.length, 1);
  const yMax = niceCeil(maxOf(
    props.months.map(month => month.actualMm),
    props.months.map(month => month.normalMm),
  ) * 1.18);
  const plotW = C_R - C_L;
  const group = plotW / count;
  const barW = Math.min(18, group * 0.32);
  const yOf = (value: number) => C_B - (value / yMax) * (C_B - C_T);
  const centerOf = (index: number) => C_R - (index + 0.5) * group;

  return (
    <div>
      <svg
        className={styles.chart}
        viewBox={`0 0 ${C_W} ${C_H}`}
        role="img"
        aria-label={props.ariaLabel}
        onPointerMove={event => {
          const x = localX(event, C_W);
          const ratio = (C_R - x) / plotW;
          const index = Math.floor(ratio * count);
          setHover(index >= 0 && index < props.months.length ? index : null);
        }}
        onPointerLeave={() => setHover(null)}
      >
        <line x1={C_L} x2={C_R} y1={C_B} y2={C_B} className={styles.grid} />
        {props.months.map((month, index) => {
          const center = centerOf(index);
          const pair = barW * 2 + 4;
          const left = center - pair / 2;
          const normalX = left;
          const actualX = left + barW + 4;
          const label = formatMonthShort(month.month);
          return (
            <g key={month.month}>
              {month.normalMm !== null && (
                <rect
                  x={normalX}
                  y={yOf(month.normalMm)}
                  width={barW}
                  height={Math.max(0, C_B - yOf(month.normalMm))}
                  rx={4}
                  className={styles.barNormal}
                />
              )}
              {month.actualMm !== null && (
                <rect
                  x={actualX}
                  y={yOf(month.actualMm)}
                  width={barW}
                  height={Math.max(0, C_B - yOf(month.actualMm))}
                  rx={4}
                  className={month.partial ? styles.barPartial : styles.barActual}
                />
              )}
              {month.actualMm !== null && yOf(month.actualMm) > 16 && (
                <text x={actualX + barW / 2} y={yOf(month.actualMm) - 4} className={styles.barValue} textAnchor="middle">
                  {shown(month.actualMm)}
                </text>
              )}
              <text x={center} y={C_H - 6} className={styles.axis} textAnchor="middle" direction="rtl">
                {label}
              </text>
            </g>
          );
        })}
        {hover !== null && props.months[hover] && (
          <HoverTip
            x={centerOf(hover)}
            title={formatMonthShort(props.months[hover].month)}
            rows={monthRows(props, props.months[hover])}
            plotLeft={C_L}
            plotRight={C_R}
            plotTop={C_T}
          />
        )}
      </svg>
      <div className={styles.legend}>
        <span><i className={styles.dotActual} />{props.actual}</span>
        <span><i className={styles.dotNormal} />{props.average}</span>
        <span><i className={styles.dotPartial} />{props.partial}</span>
      </div>
    </div>
  );
}

export function HourlyChart(props: HourlyProps) {
  const [hover, setHover] = useState<number | null>(null);
  const hours = props.hours.slice(0, 48);
  const count = Math.max(hours.length, 1);
  const yMax = niceCeil(maxOf(hours.map(hour => hour.mm)) * 1.15);
  const plotW = C_R - C_L;
  const slot = plotW / count;
  const barW = Math.max(2, slot * 0.62);
  const xOf = (index: number) => C_R - (index + 0.5) * slot;
  const yMm = (value: number) => C_B - (value / yMax) * (C_B - C_T);
  const yProb = (value: number) => C_B - (value / 100) * (C_B - C_T);
  const tomorrowAt = tomorrowIndex(hours);

  return (
    <div>
      <svg
        className={styles.chart}
        viewBox={`0 0 ${C_W} ${C_H}`}
        role="img"
        aria-label={props.ariaLabel}
        onPointerMove={event => {
          const x = localX(event, C_W);
          const index = Math.floor((C_R - x) / slot);
          setHover(index >= 0 && index < hours.length ? index : null);
        }}
        onPointerLeave={() => setHover(null)}
      >
        <line x1={C_L} x2={C_R} y1={C_B} y2={C_B} className={styles.grid} />
        <line x1={C_L} x2={C_R} y1={C_T} y2={C_T} className={styles.today} />
        <text x={C_R} y={C_T - 3} className={styles.axis} textAnchor="end">100%</text>
        {hours.map((hour, index) => {
          if (hour.mm === null) return null;
          const height = Math.max(0, C_B - yMm(hour.mm));
          return (
            <rect
              key={hour.t}
              x={xOf(index) - barW / 2}
              y={C_B - height}
              width={barW}
              height={height}
              rx={1.5}
              className={styles.barActual}
            />
          );
        })}
        <path d={probPath(hours, xOf, yProb)} className={styles.prob} />
        <HourLabels
          count={hours.length}
          tomorrowAt={tomorrowAt}
          xOf={xOf}
          now={props.now}
          tomorrow={props.tomorrow}
        />
        {hover !== null && hours[hover] && (
          <HoverTip
            x={xOf(hover)}
            title={formatHourLabel(hours[hover].t) ?? ''}
            rows={hourRows(props, hours[hover])}
            plotLeft={C_L}
            plotRight={C_R}
            plotTop={C_T}
          />
        )}
      </svg>
      <div className={styles.legend}>
        <span><i className={styles.dotActual} />{props.perHour}</span>
        <span><i className={styles.swatchSun} />{props.chance}</span>
      </div>
    </div>
  );
}

function HourLabels({
  count,
  tomorrowAt,
  xOf,
  now,
  tomorrow,
}: {
  count: number;
  tomorrowAt: number;
  xOf: (index: number) => number;
  now: string;
  tomorrow: string;
}) {
  const marks: { index: number; text: string }[] = [{ index: 0, text: now }];
  if (tomorrowAt > 0) marks.push({ index: tomorrowAt, text: tomorrow });
  for (const index of [12, 36, count - 1]) {
    if (index <= 0 || index >= count) continue;
    if (marks.some(mark => Math.abs(mark.index - index) < 4)) continue;
    marks.push({ index, text: index === count - 1 ? `+${count}` : `+${index}` });
  }
  return (
    <>
      {marks.map(mark => (
        <text key={mark.index} x={xOf(mark.index)} y={C_H - 6} className={styles.axis} textAnchor="middle" direction="rtl">
          {mark.text}
        </text>
      ))}
    </>
  );
}

function HoverTip({
  x,
  title,
  rows,
  plotLeft,
  plotRight,
  plotTop,
}: {
  x: number;
  title: string;
  rows: { color: string; text: string }[];
  plotLeft: number;
  plotRight: number;
  plotTop: number;
}) {
  const width = 138;
  const height = 22 + Math.max(rows.length, 1) * 16;
  let left = x + 8;
  if (left + width > plotRight) left = x - width - 8;
  if (left < plotLeft) left = plotLeft;
  const top = plotTop;
  return (
    <g>
      <line x1={x} x2={x} y1={plotTop} y2={C_B} className={styles.hoverLine} />
      <rect x={left} y={top} width={width} height={height} rx={10} className={styles.tip} />
      <text x={left + width - 10} y={top + 16} className={styles.tipTitle} direction="rtl" textAnchor="start">
        {title}
      </text>
      {rows.map((row, index) => (
        <g key={row.text}>
          <circle cx={left + width - 14} cy={top + 34 + index * 16} r={3.5} fill={row.color} />
          <text
            x={left + width - 26}
            y={top + 38 + index * 16}
            className={styles.tipText}
            direction="rtl"
            textAnchor="start"
          >
            {row.text}
          </text>
        </g>
      ))}
    </g>
  );
}

function seriesRows(
  props: CumulativeProps,
  day: number,
  currentDays: readonly number[],
  normalDays: readonly number[],
  lastDays: readonly number[] | null,
) {
  const rows: { color: string; text: string }[] = [];
  const current = valueOnDay(props.current, currentDays, day);
  const last = props.last && lastDays ? valueOnDay(props.last, lastDays, day) : null;
  const normal = valueOnDay(props.normal, normalDays, day);
  if (current !== null) rows.push({ color: 'var(--day-end)', text: `${props.season} ${shown(current)}` });
  if (last !== null) rows.push({ color: 'var(--color-tertiary)', text: `${props.lastSeason} ${shown(last)}` });
  if (normal !== null) rows.push({ color: 'var(--color-outline)', text: `${props.average} ${shown(normal)}` });
  return rows;
}

function monthRows(props: MonthlyProps, month: MonthBar) {
  const rows: { color: string; text: string }[] = [];
  if (month.actualMm !== null) {
    rows.push({ color: 'var(--day-start)', text: `${props.actual} ${shown(month.actualMm)}` });
  }
  if (month.normalMm !== null) {
    rows.push({ color: 'var(--color-surface-high)', text: `${props.average} ${shown(month.normalMm)}` });
  }
  return rows;
}

function hourRows(props: HourlyProps, hour: HourPoint) {
  const rows: { color: string; text: string }[] = [];
  if (hour.mm !== null) rows.push({ color: 'var(--day-start)', text: `${shown(hour.mm)} ${props.unit}` });
  if (hour.prob !== null) rows.push({ color: 'var(--color-sun)', text: `${formatPercent(hour.prob)}%` });
  return rows;
}

function shown(value: number): string {
  const text = formatMm(value);
  return text === 'missing' ? '' : text;
}

function at(values: readonly (number | null)[], index: number): number | null {
  const value = values[index];
  return value === undefined || value === null || !Number.isFinite(value) ? null : value;
}

function linePath(
  values: readonly (number | null)[],
  days: readonly number[],
  xOfDay: (day: number) => number,
  yOf: (value: number) => number,
): string {
  let path = '';
  let drawing = false;
  values.forEach((value, index) => {
    if (value === null || !Number.isFinite(value)) {
      drawing = false;
      return;
    }
    path += `${drawing ? 'L' : 'M'}${xOfDay(days[index] ?? index).toFixed(1)},${yOf(value).toFixed(1)}`;
    drawing = true;
  });
  return path;
}

function lastPoint(
  values: readonly (number | null)[],
  days: readonly number[],
  xOfDay: (day: number) => number,
  yOf: (value: number) => number,
) {
  for (let index = values.length - 1; index >= 0; index -= 1) {
    const value = values[index];
    if (value !== null && Number.isFinite(value)) {
      return <circle cx={xOfDay(days[index] ?? index)} cy={yOf(value)} r={4.5} className={styles.dot} />;
    }
  }
  return null;
}

function sampleDays(
  series: CumulativeSeriesKind,
  length: number,
  stepDays: number,
  seasonDays: number,
  currentLastDay: number | null,
): number[] {
  return Array.from({ length }, (_, index) => cumulativeDayIndex({
    series,
    index,
    length,
    stepDays,
    seasonDays,
    currentLastDay,
  }));
}

function snapDay(target: number, groups: readonly (readonly number[])[]): number {
  let best = target;
  let distance = Infinity;
  for (const days of groups) {
    for (const day of days) {
      const gap = Math.abs(day - target);
      if (gap < distance) {
        distance = gap;
        best = day;
      }
    }
  }
  return best;
}

function valueOnDay(
  values: readonly (number | null)[],
  days: readonly number[],
  day: number,
): number | null {
  const index = days.indexOf(day);
  if (index < 0) return null;
  return at(values, index);
}

function probPath(
  hours: readonly HourPoint[],
  xOf: (index: number) => number,
  yOf: (value: number) => number,
): string {
  let path = '';
  let drawing = false;
  hours.forEach((hour, index) => {
    if (hour.prob === null || !Number.isFinite(hour.prob)) {
      drawing = false;
      return;
    }
    path += `${drawing ? 'L' : 'M'}${xOf(index).toFixed(1)},${yOf(hour.prob).toFixed(1)}`;
    drawing = true;
  });
  return path;
}

function maxOf(...lists: (readonly (number | null)[] | null | undefined)[]): number {
  let max = 0;
  for (const list of lists) {
    if (!list) continue;
    for (const value of list) {
      if (value !== null && Number.isFinite(value) && value > max) max = value;
    }
  }
  return max;
}

function monthIndex(start: string, month: number): number {
  const startYear = Number(start.slice(0, 4));
  const year = month >= 8 ? startYear : startYear + 1;
  const iso = `${year}-${String(month).padStart(2, '0')}-01`;
  const [ys, ms, ds] = start.split('-').map(Number);
  const [ye, me, de] = iso.split('-').map(Number);
  return Math.round((Date.UTC(ye, me - 1, de) - Date.UTC(ys, ms - 1, ds)) / 86400000);
}

function tomorrowIndex(hours: readonly HourPoint[]): number {
  const first = hours[0] ? jerusalemDate(hours[0].t) : null;
  if (!first) return -1;
  for (let index = 1; index < hours.length; index += 1) {
    const day = jerusalemDate(hours[index].t);
    if (day && day !== first) return index;
  }
  return -1;
}

function indexFromX(
  event: PointerEvent<SVGSVGElement>,
  width: number,
  plotLeft: number,
  plotRight: number,
  count: number,
): number {
  const x = localX(event, width);
  const ratio = (plotRight - x) / (plotRight - plotLeft);
  const index = Math.round(ratio * Math.max(count - 1, 0));
  return Math.max(0, Math.min(count - 1, index));
}

function localX(event: PointerEvent<SVGSVGElement>, width: number): number {
  const rect = event.currentTarget.getBoundingClientRect();
  if (rect.width === 0) return 0;
  return ((event.clientX - rect.left) / rect.width) * width;
}

function tickLabel(value: number): string {
  const rounded = Math.round(value);
  if (Math.abs(value - rounded) < 0.05) return String(rounded);
  const text = formatMm(value);
  return text === 'missing' ? '' : text;
}
