import { reportWishesRepository } from "../repositories/report-wishes.repository.js";
import type { DateRange, Period } from "../utils/india-date.js";
import { ratio } from "../utils/share.js";
import { reportHeader, type ReportHeader } from "./report-context.js";
import type { FestivalStatus } from "./festival.js";
import type { AdminOccasion } from "./site-config.service.js";

const NO_START = new Date(0);
const NO_END = new Date("9999-01-01T00:00:00.000Z");

interface FestivalNumbers {
  wishes: number;
  chosen: number;
  finished: number;
  finishedShare: number | null;
  opened: number;
  reacted: number;
  reactedShare: number | null;
  busiest: { date: string; hour: number; wishes: number } | null;
}

type Nullable<T> = { [K in keyof T]: T[K] | null };

export type FestivalReport = Nullable<FestivalNumbers> & {
  id: string;
  label: string;
  startsAt: string | null;
  endsAt: string | null;
  status: FestivalStatus;
  /** How much of the festival's dates fall after counting began. */
  counted: "all" | "part" | "none";
};

export interface FestivalsReport extends ReportHeader {
  festivals: FestivalReport[];
}

const NOT_COUNTED: Nullable<FestivalNumbers> = {
  wishes: null,
  chosen: null,
  finished: null,
  finishedShare: null,
  opened: null,
  reacted: null,
  reactedShare: null,
  busiest: null,
};

async function numbers(period: Period, occasion: string): Promise<FestivalNumbers> {
  const [outcomes, picks, busiest] = await Promise.all([
    reportWishesRepository.outcomes(period, occasion),
    reportWishesRepository.picksForOccasion(period, occasion),
    reportWishesRepository.busiestHour(period, occasion),
  ]);
  const sum = (key: "made" | "opened" | "reacted"): number =>
    outcomes.reduce((total, row) => total + row[key], 0);
  const opened = sum("opened");
  const reacted = sum("reacted");
  return {
    wishes: sum("made"),
    ...picks,
    finishedShare: ratio(picks.finished, picks.chosen),
    opened,
    reacted,
    reactedShare: ratio(reacted, opened),
    busiest,
  };
}

/** Each festival is counted inside its own dates; the asked range does not narrow them. */
export async function festivalsReport(
  range: DateRange,
  festivals: AdminOccasion[],
): Promise<FestivalsReport> {
  const { header, firstVisit } = await reportHeader(range);
  const results: FestivalReport[] = [];
  // One festival at a time, to leave database connections for the site.
  for (const { id, label, startsAt, endsAt, status } of festivals) {
    const start = startsAt ? new Date(startsAt) : NO_START;
    // The end instant is included.
    const end = endsAt ? new Date(Date.parse(endsAt) + 1) : NO_END;
    const counted =
      firstVisit === null || end <= firstVisit ? "none" : start < firstVisit ? "part" : "all";
    const values = counted === "none" ? NOT_COUNTED : await numbers({ start, end }, id);
    results.push({ id, label, startsAt, endsAt, status, counted, ...values });
  }
  return { ...header, festivals: results };
}
