import { PROBLEM_KINDS } from "../config/insights.js";
import {
  reportJourneyRepository,
  type StepRow,
  type StopReason,
} from "../repositories/report-journey.repository.js";
import { periodOf, type DateRange } from "../utils/india-date.js";
import { reportHeader, type ReportHeader } from "./report-context.js";

const STEPS = [
  "maker_wanted",
  "maker_opened",
  "design_chosen",
  "words_done",
  "wish_created",
  "wish_shared",
  "wish_opened",
] as const satisfies readonly (keyof StepRow)[];

export interface JourneyReport extends ReportHeader {
  steps: { step: (typeof STEPS)[number]; visits: number }[];
  stoppedWriting: {
    total: number;
    nothingTyped: number;
    typed: number;
    pressedBack: number;
    photoUpload: number;
    micBlocked: number;
  };
  problems: { kind: (typeof PROBLEM_KINDS)[number]; times: number; people: number }[];
}

export async function journeyReport(range: DateRange): Promise<JourneyReport> {
  const { header } = await reportHeader(range);
  const period = periodOf(range);
  const [steps, stops, problems] = await Promise.all([
    reportJourneyRepository.steps(period),
    reportJourneyRepository.stoppedWriting(period),
    reportJourneyRepository.problems(period),
  ]);
  const stopped = (reason: StopReason): number =>
    stops.find((s) => s.reason === reason)?.visits ?? 0;

  return {
    ...header,
    steps: STEPS.map((step) => ({ step, visits: steps?.[step] ?? 0 })),
    stoppedWriting: {
      total: stops.reduce((sum, s) => sum + s.visits, 0),
      nothingTyped: stopped("nothing_typed"),
      typed: stopped("typed"),
      pressedBack: stopped("pressed_back"),
      photoUpload: stopped("photo_upload"),
      micBlocked: stopped("mic_blocked"),
    },
    problems: PROBLEM_KINDS.map((kind) => {
      const row = problems.find((p) => p.kind === kind);
      return { kind, times: row?.times ?? 0, people: row?.people ?? 0 };
    }),
  };
}
