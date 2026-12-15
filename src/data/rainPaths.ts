/** RTDB paths the web client is allowed to read. One get() per path, never a parent. */
export const RAIN_SUMMARY_PRIMARY = 'rain/summary/121';
export const RAIN_SUMMARY_COMPARE = 'rain/summary/74';
export const RAIN_SERIES_PRIMARY = 'rain/series/121';
export const RAIN_FORECAST = 'rain/forecast';

export const RAIN_CACHE_TTL_MS = 10 * 60 * 1000;

/** Home card. The compare station and the charts are not on this screen. */
export const HOME_RAIN_READS = [RAIN_SUMMARY_PRIMARY] as const;

/** Rain page. Series holds monthly and cumulative; summary stays the small fields. */
export const PAGE_RAIN_READS = [
  RAIN_SUMMARY_PRIMARY,
  RAIN_SUMMARY_COMPARE,
  RAIN_SERIES_PRIMARY,
  RAIN_FORECAST,
] as const;

/** Fresh cache is strictly younger than 10 minutes. At 10 minutes the screen refetches. */
export function rainCacheIsFresh(savedAt: number, now: number): boolean {
  return now - savedAt < RAIN_CACHE_TTL_MS;
}
