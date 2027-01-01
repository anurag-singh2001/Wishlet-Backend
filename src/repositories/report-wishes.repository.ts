import { Prisma } from "@prisma/client";
import { prisma } from "../utils/prisma.js";
import { reportQuery } from "./report-query.js";
import type { Period } from "../utils/india-date.js";
import { hasFromOthers, india, visitSteps, within } from "./report-sql.js";

const AT = Prisma.sql`c."at"`;

const madeIn = (period: Period, occasion?: string): Prisma.Sql => Prisma.sql`
  c."name" = 'wish_created' AND ${within(AT, period)}
  ${occasion === undefined ? Prisma.empty : Prisma.sql`AND c."occasion" = ${occasion}`}`;

export interface OutcomeRow {
  templateId: string | null;
  made: number;
  opened: number;
  /** Opened and reacted to. */
  reacted: number;
}
export interface PickRow {
  templateId: string;
  chosen: number;
  finished: number;
}
export interface ExtrasRow {
  wishes: number;
  photo: number;
  voice: number;
  sentToMany: number;
  suggested: number;
}

export class ReportWishesRepository {
  wishesPerDay(period: Period): Promise<{ date: string; wishes: number }[]> {
    return reportQuery(
      () => prisma.$queryRaw`
      SELECT to_char(${india(AT)}, 'YYYY-MM-DD') AS "date", COUNT(*)::int AS "wishes"
      FROM "Event" c WHERE ${madeIn(period)} GROUP BY 1`,
    );
  }

  /** What happened, at any later time, to the wishes made in the period. */
  outcomes(period: Period, occasion?: string): Promise<OutcomeRow[]> {
    return reportQuery(
      () => prisma.$queryRaw`
      SELECT "templateId", COUNT(*)::int AS "made",
             COUNT(*) FILTER (WHERE opened)::int AS "opened",
             COUNT(*) FILTER (WHERE opened AND reacted)::int AS "reacted"
      FROM (SELECT c."templateId",
                   ${hasFromOthers("wish_opened")} AS opened,
                   ${hasFromOthers("wish_reacted")} AS reacted
            FROM "Event" c WHERE ${madeIn(period, occasion)}) t
      GROUP BY "templateId"`,
    );
  }

  /** Visits that picked each design, and how many of them then made it. */
  picksByDesign(period: Period): Promise<PickRow[]> {
    return reportQuery(
      () => prisma.$queryRaw`
      ${visitSteps(period)}
      SELECT "templateId", COUNT(*)::int AS "chosen",
             COUNT(*) FILTER (WHERE finished)::int AS "finished"
      FROM (SELECT DISTINCT s."id", d."templateId",
              s.s4 AND EXISTS (SELECT 1 FROM "Event" w WHERE w."visitId" = s."id"
                AND w."name" = 'wish_created' AND w."templateId" = d."templateId") AS finished
            FROM steps s JOIN "Event" d ON d."visitId" = s."id" AND d."name" = 'design_chosen'
            WHERE s.s2 AND d."templateId" IS NOT NULL) t
      GROUP BY "templateId"`,
    );
  }

  /** The same for one occasion, counting each visit once. */
  async picksForOccasion(
    period: Period,
    occasion: string,
  ): Promise<{ chosen: number; finished: number }> {
    const [row] = await reportQuery(
      () => prisma.$queryRaw<{ chosen: number; finished: number }[]>`
      ${visitSteps(period)}
      SELECT COUNT(*)::int AS "chosen", COUNT(*) FILTER (WHERE finished)::int AS "finished"
      FROM (SELECT DISTINCT s."id",
              s.s4 AND EXISTS (SELECT 1 FROM "Event" w WHERE w."visitId" = s."id"
                AND w."name" = 'wish_created' AND w."occasion" = ${occasion}) AS finished
            FROM steps s JOIN "Event" d ON d."visitId" = s."id" AND d."name" = 'design_chosen'
            WHERE s.s2 AND d."occasion" = ${occasion}) t`,
    );
    return row ?? { chosen: 0, finished: 0 };
  }

  occasions(period: Period): Promise<{ occasion: string; wishes: number }[]> {
    return reportQuery(
      () => prisma.$queryRaw`
      SELECT c."occasion", COUNT(*)::int AS "wishes"
      FROM "Event" c WHERE ${madeIn(period)} AND c."occasion" IS NOT NULL
      GROUP BY 1 ORDER BY 2 DESC, 1`,
    );
  }

  async extras(period: Period): Promise<ExtrasRow> {
    const [row] = await reportQuery(
      () => prisma.$queryRaw<ExtrasRow[]>`
      SELECT COUNT(*)::int AS "wishes",
             COUNT(*) FILTER (WHERE photo)::int AS "photo",
             COUNT(*) FILTER (WHERE voice)::int AS "voice",
             COUNT(*) FILTER (WHERE many)::int AS "sentToMany",
             COUNT(*) FILTER (WHERE suggested)::int AS "suggested"
      FROM (SELECT c."props"->>'hasPhoto' = 'true' AS photo,
                   c."props"->>'hasVoice' = 'true' AS voice,
                   c."props"->>'audience' = 'group' AS many,
                   EXISTS (SELECT 1 FROM "Event" w WHERE w."visitId" = c."visitId"
                     AND w."name" = 'words_done' AND w."templateId" = c."templateId"
                     AND w."props"->>'suggested' = 'true') AS suggested
            FROM "Event" c WHERE ${madeIn(period)}) t`,
    );
    return row ?? { wishes: 0, photo: 0, voice: 0, sentToMany: 0, suggested: 0 };
  }

  /** weekday 1 (Monday) to 7, block 0 (midnight to 3 am) to 7, in India time. */
  times(period: Period): Promise<{ weekday: number; block: number; wishes: number }[]> {
    return reportQuery(
      () => prisma.$queryRaw`
      SELECT EXTRACT(ISODOW FROM ${india(AT)})::int AS "weekday",
             EXTRACT(HOUR FROM ${india(AT)})::int / 3 AS "block",
             COUNT(*)::int AS "wishes"
      FROM "Event" c WHERE ${madeIn(period)} GROUP BY 1, 2`,
    );
  }

  /** The India hour with the most wishes; the earliest one on a tie. */
  async busiestHour(
    period: Period,
    occasion: string,
  ): Promise<{ date: string; hour: number; wishes: number } | null> {
    const [row] = await reportQuery(
      () => prisma.$queryRaw<{ date: string; hour: number; wishes: number }[]>`
      SELECT to_char(${india(AT)}, 'YYYY-MM-DD') AS "date",
             EXTRACT(HOUR FROM ${india(AT)})::int AS "hour",
             COUNT(*)::int AS "wishes"
      FROM "Event" c WHERE ${madeIn(period, occasion)}
      GROUP BY 1, 2 ORDER BY 3 DESC, 1, 2 LIMIT 1`,
    );
    return row ?? null;
  }
}

export const reportWishesRepository = new ReportWishesRepository();
