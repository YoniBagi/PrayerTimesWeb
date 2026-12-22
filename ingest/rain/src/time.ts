const DAY_MS = 24 * 60 * 60 * 1000;

export function addDays(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

export function jerusalemDate(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jerusalem",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function jerusalemOffsetMinutes(date: Date): number {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Jerusalem",
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const parts = Object.fromEntries(
    fmt
      .formatToParts(date)
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value]),
  );
  let hour = Number(parts.hour);
  let day = Number(parts.day);
  if (hour === 24) {
    hour = 0;
    day += 1;
  }
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    day,
    hour,
    Number(parts.minute),
    Number(parts.second),
  );
  return Math.round((asUtc - date.getTime()) / 60000);
}

/** 08:00 in standard time, 09:00 while Israel is on daylight saving time. */
export function dayCutoffLocal(isoDate: string): "08:00" | "09:00" {
  const offset = jerusalemOffsetMinutes(new Date(`${isoDate}T12:00:00Z`));
  return offset >= 180 ? "09:00" : "08:00";
}

/**
 * IMS rain-day label for the day that is still open.
 * The day ends at 06:00 UTC (08:00 standard / 09:00 daylight) and is labeled
 * with the Jerusalem date of that endpoint.
 */
export function partialRainDayLabel(now: Date): string {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const day = now.getUTCDate();
  const todayCutoff = Date.UTC(year, month, day, 6, 0, 0, 0);
  const endMs = now.getTime() < todayCutoff ? todayCutoff : todayCutoff + DAY_MS;
  return jerusalemDate(new Date(endMs));
}

export function clockInJerusalem(iso: string): string {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jerusalem",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const parts = Object.fromEntries(
    fmt
      .formatToParts(new Date(iso))
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value]),
  );
  return `${parts.hour}:${parts.minute}`;
}

export function isRainySeasonMonth(now: Date): boolean {
  const month = Number(jerusalemDate(now).slice(5, 7));
  return month >= 10 || month <= 4;
}

export function seasonIdForDate(isoDate: string): string {
  const [year, month] = isoDate.split("-").map(Number);
  const startYear = month >= 8 ? year : year - 1;
  return `${startYear}-${String(startYear + 1).slice(2)}`;
}

/** Season id immediately before `seasonId`. */
export function previousSeasonIdFromSeason(seasonId: string): string {
  const startYear = Number(seasonId.slice(0, 4)) - 1;
  return `${startYear}-${String(startYear + 1).slice(2)}`;
}

/** Season id immediately before the season that contains `now` in Asia/Jerusalem. */
export function previousSeasonId(now: Date): string {
  return previousSeasonIdFromSeason(seasonIdForDate(jerusalemDate(now)));
}

/** Inclusive IMS rain-season bounds: 1 August through 31 July of the next year. */
export function seasonRange(seasonId: string): { id: string; start: string; end: string } {
  const startYear = Number(seasonId.slice(0, 4));
  return {
    id: seasonId,
    start: `${startYear}-08-01`,
    end: `${startYear + 1}-07-31`,
  };
}

/** Last complete rain season relative to `now`. Used by the CKAN seed. */
export function lastCompleteSeason(now: Date): { id: string; start: string; end: string } {
  return seasonRange(previousSeasonId(now));
}

/** Same calendar day in the previous season. 29 Feb becomes 28 Feb. */
export function lastSeasonCompareDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const previousYear = year - 1;
  const daysInMonth = new Date(Date.UTC(previousYear, month, 0)).getUTCDate();
  const clamped = Math.min(day, daysInMonth);
  return `${previousYear}-${String(month).padStart(2, "0")}-${String(clamped).padStart(2, "0")}`;
}

