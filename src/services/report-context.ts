import { reportVisitsRepository } from "../repositories/report-visits.repository.js";
import { indiaDate, type DateRange } from "../utils/india-date.js";

/** What every report answer starts with. */
export interface ReportHeader extends DateRange {
  /** India date of the first visit, or null when nothing was counted yet. */
  countingSince: string | null;
}

export async function reportHeader({
  from,
  to,
}: DateRange): Promise<{ header: ReportHeader; firstVisit: Date | null }> {
  const firstVisit = await reportVisitsRepository.firstVisit();
  return {
    header: { from, to, countingSince: firstVisit && indiaDate(firstVisit) },
    firstVisit,
  };
}
