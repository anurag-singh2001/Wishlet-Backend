import { reportVisitsRepository } from "../repositories/report-visits.repository.js";
import { reportWishesRepository } from "../repositories/report-wishes.repository.js";
import { addDays, dayCount, periodOf, previousRange, type DateRange } from "../utils/india-date.js";
import { shareOf, type Share } from "../utils/share.js";
import { reportHeader, type ReportHeader } from "./report-context.js";

interface Compared<T> {
  current: T;
  /** Null when the earlier period began before counting did. */
  previous: T | null;
}

export interface OverviewReport extends ReportHeader {
  previous: DateRange;
  visitors: Compared<number>;
  wishes: Compared<number>;
  wishesOpened: Compared<Share>;
  madeAfterWish: Compared<Share>;
  perDay: { date: string; visitors: number; wishes: number }[];
}

interface Totals {
  visitors: number;
  wishes: number;
  wishesOpened: Share;
  madeAfterWish: Share;
}

async function totals(range: DateRange): Promise<Totals> {
  const period = periodOf(range);
  const [visitors, outcomes, sources] = await Promise.all([
    reportVisitsRepository.visitors(period),
    reportWishesRepository.outcomes(period),
    reportVisitsRepository.sources(period),
  ]);
  const wishes = outcomes.reduce((sum, row) => sum + row.made, 0);
  const opened = outcomes.reduce((sum, row) => sum + row.opened, 0);
  // The same people as the "wish" row of the sources report.
  const fromWish = sources.find((row) => row.source === "wish");
  return {
    visitors,
    wishes,
    wishesOpened: shareOf(opened, wishes),
    madeAfterWish: shareOf(fromWish?.made ?? 0, fromWish?.visitors ?? 0),
  };
}

export async function overviewReport(range: DateRange): Promise<OverviewReport> {
  const { header, firstVisit } = await reportHeader(range);
  const previous = previousRange(range);
  const comparable = firstVisit !== null && periodOf(previous).start >= firstVisit;
  const period = periodOf(range);
  const [now, before, visitorDays, wishDays] = await Promise.all([
    totals(range),
    comparable ? totals(previous) : null,
    reportVisitsRepository.visitorsPerDay(period),
    reportWishesRepository.wishesPerDay(period),
  ]);

  const visitors = new Map(visitorDays.map((d) => [d.date, d.visitors]));
  const wishes = new Map(wishDays.map((d) => [d.date, d.wishes]));
  const perDay = Array.from({ length: dayCount(range.from, range.to) }, (_, i) => {
    const date = addDays(range.from, i);
    return { date, visitors: visitors.get(date) ?? 0, wishes: wishes.get(date) ?? 0 };
  });
  const compare = <K extends keyof Totals>(key: K): Compared<Totals[K]> => ({
    current: now[key],
    previous: before ? before[key] : null,
  });

  return {
    ...header,
    previous,
    visitors: compare("visitors"),
    wishes: compare("wishes"),
    wishesOpened: compare("wishesOpened"),
    madeAfterWish: compare("madeAfterWish"),
    perDay,
  };
}
