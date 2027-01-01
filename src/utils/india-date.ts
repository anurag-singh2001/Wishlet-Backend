// India has one zone and no daylight saving, so a fixed offset is exact.
const INDIA_OFFSET_MS = (5 * 60 + 30) * 60_000;
export const DAY_MS = 86_400_000;

/** Instants from `start` up to, but not including, `end`. */
export interface Period {
  start: Date;
  end: Date;
}

/** The India calendar date (YYYY-MM-DD) of an instant. */
export function indiaDate(at: Date): string {
  return new Date(at.getTime() + INDIA_OFFSET_MS).toISOString().slice(0, 10);
}

/** The instant an India date begins. */
export function indiaMidnight(date: string): Date {
  return new Date(Date.parse(`${date}T00:00:00.000Z`) - INDIA_OFFSET_MS);
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00.000Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Number of dates from `from` to `to`, both included. */
export function dayCount(from: string, to: string): number {
  return (Date.parse(to) - Date.parse(from)) / DAY_MS + 1;
}

export interface DateRange {
  from: string;
  to: string;
}

export function periodOf({ from, to }: DateRange): Period {
  return { start: indiaMidnight(from), end: indiaMidnight(addDays(to, 1)) };
}

/** The same number of days, ending the day before `from`. */
export function previousRange({ from, to }: DateRange): DateRange {
  return { from: addDays(from, -dayCount(from, to)), to: addDays(from, -1) };
}
