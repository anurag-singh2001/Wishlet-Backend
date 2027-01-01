import { TEMPLATES } from "../config/catalog.js";
import {
  reportWishesRepository,
  type OutcomeRow,
  type PickRow,
} from "../repositories/report-wishes.repository.js";
import { periodOf, type DateRange } from "../utils/india-date.js";
import { ratio, shareOf, type Share } from "../utils/share.js";
import { reportHeader, type ReportHeader } from "./report-context.js";

export interface DesignLikes {
  templateId: string;
  occasion: string;
  chosen: number;
  finished: number;
  finishedShare: number | null;
  made: number;
  opened: number;
  reacted: number;
  reactedShare: number | null;
}

export interface LikesReport extends ReportHeader {
  designs: DesignLikes[];
  occasions: { occasion: string; wishes: number }[];
  extras: {
    wishes: number;
    photo: Share;
    voice: Share;
    sentToMany: Share;
    suggestedUnchanged: Share;
  };
  /** Seven rows, Monday first, of eight 3-hour blocks starting at midnight, India time. */
  times: number[][];
}

function designs(picks: PickRow[], outcomes: OutcomeRow[]): DesignLikes[] {
  return TEMPLATES.flatMap(({ id, occasion }) => {
    const pick = picks.find((p) => p.templateId === id);
    const outcome = outcomes.find((o) => o.templateId === id);
    if (!pick && !outcome) return [];
    const { chosen = 0, finished = 0 } = pick ?? {};
    const { made = 0, opened = 0, reacted = 0 } = outcome ?? {};
    return [
      {
        templateId: id,
        occasion,
        chosen,
        finished,
        finishedShare: ratio(finished, chosen),
        made,
        opened,
        reacted,
        reactedShare: ratio(reacted, opened),
      },
    ];
  }).sort((a, b) => b.made - a.made || b.chosen - a.chosen);
}

export async function likesReport(range: DateRange): Promise<LikesReport> {
  const { header } = await reportHeader(range);
  const period = periodOf(range);
  const [picks, outcomes, occasions, extras, times] = await Promise.all([
    reportWishesRepository.picksByDesign(period),
    reportWishesRepository.outcomes(period),
    reportWishesRepository.occasions(period),
    reportWishesRepository.extras(period),
    reportWishesRepository.times(period),
  ]);

  const grid = Array.from({ length: 7 }, () => Array<number>(8).fill(0));
  for (const { weekday, block, wishes } of times) {
    const row = grid[weekday - 1];
    if (row) row[block] = wishes;
  }
  const { wishes } = extras;

  return {
    ...header,
    designs: designs(picks, outcomes),
    occasions,
    extras: {
      wishes,
      photo: shareOf(extras.photo, wishes),
      voice: shareOf(extras.voice, wishes),
      sentToMany: shareOf(extras.sentToMany, wishes),
      suggestedUnchanged: shareOf(extras.suggested, wishes),
    },
    times: grid,
  };
}
