import { strings } from '../strings/he.ts';
import {
  clockStamp,
  formatCount,
  formatMm,
  formatPercent,
  relativeUpdate,
  type WeatherKind,
} from '../logic/rainFormat.ts';

export function mmText(value: number | null): string | null {
  const formatted = formatMm(value);
  return formatted === 'missing' ? null : formatted;
}

export function percentText(value: number | null): string | null {
  const formatted = formatPercent(value);
  return formatted === 'missing' ? null : formatted;
}

export function countText(value: number | null): string | null {
  return formatCount(value);
}

/** Relative age in Asia/Jerusalem: minutes, hours, yesterday, or a numeric date. */
export function describeAge(iso: string | null, now: Date): string | null {
  if (!iso) return null;
  const rel = relativeUpdate(iso, now.toISOString());
  if (!rel) return null;
  switch (rel.kind) {
    case 'minutes':
      return relativeAgoPhrase('minutes', rel.count).text;
    case 'hours':
      return relativeAgoPhrase('hours', rel.count).text;
    case 'yesterday':
      return strings.rain_yesterday_at(rel.time);
    case 'clock':
      return rel.time;
    case 'date':
      return `${rel.date} ${rel.time}`;
    default:
      return null;
  }
}

/** Clock or calendar stamp, for the "saved from {time}" template. */
export function describeSavedAt(iso: string | null, now: Date): string | null {
  if (!iso) return null;
  const rel = clockStamp(iso, now.toISOString());
  if (!rel) return null;
  switch (rel.kind) {
    case 'yesterday':
      return strings.rain_yesterday_at(rel.time);
    case 'clock':
      return rel.time;
    case 'date':
      return `${rel.date} ${rel.time}`;
    case 'minutes':
      return relativeAgoPhrase('minutes', rel.count).text;
    case 'hours':
      return relativeAgoPhrase('hours', rel.count).text;
    default:
      return null;
  }
}

/** Count 1, 2, and every other count pick the matching shared plural key. */
export function relativeAgoPhrase(
  unit: 'minutes' | 'hours',
  count: number,
): { key: string; text: string } {
  if (unit === 'minutes') {
    if (count === 1) return { key: 'rain_minutes_ago_one', text: strings.rain_minutes_ago_one };
    if (count === 2) return { key: 'rain_minutes_ago_two', text: strings.rain_minutes_ago_two };
    return { key: 'rain_minutes_ago_other', text: strings.rain_minutes_ago_other(count) };
  }
  if (count === 1) return { key: 'rain_hours_ago_one', text: strings.rain_hours_ago_one };
  if (count === 2) return { key: 'rain_hours_ago_two', text: strings.rain_hours_ago_two };
  return { key: 'rain_hours_ago_other', text: strings.rain_hours_ago_other(count) };
}

export function weatherText(kind: WeatherKind): string {
  switch (kind) {
    case 'clear':
      return strings.rain_wx_clear;
    case 'mainlyClear':
      return strings.rain_wx_mainly_clear;
    case 'partly':
      return strings.rain_wx_partly;
    case 'cloudy':
      return strings.rain_wx_cloudy;
    case 'fog':
      return strings.rain_wx_fog;
    case 'drizzle':
      return strings.rain_wx_drizzle;
    case 'steadyRain':
      return strings.rain_wx_rain;
    case 'showers':
      return strings.rain_wx_showers;
    case 'snow':
      return strings.rain_wx_snow;
    case 'storm':
      return strings.rain_wx_thunder;
    default:
      return '';
  }
}

export function weatherIcon(kind: WeatherKind): string {
  switch (kind) {
    case 'clear':
      return 'sunny';
    case 'mainlyClear':
    case 'partly':
      return 'partly_cloudy_day';
    case 'cloudy':
      return 'cloud';
    case 'fog':
      return 'foggy';
    case 'drizzle':
      return 'grain';
    case 'steadyRain':
    case 'showers':
      return 'rainy';
    case 'snow':
      return 'weather_snowy';
    case 'storm':
      return 'thunderstorm';
    default:
      return 'cloud';
  }
}
