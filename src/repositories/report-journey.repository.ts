import { Prisma } from "@prisma/client";
import { prisma } from "../utils/prisma.js";
import { reportQuery } from "./report-query.js";
import type { Period } from "../utils/india-date.js";
import { BY_SOMEONE_ELSE, visitSteps, within } from "./report-sql.js";

export interface StepRow {
  maker_wanted: number;
  maker_opened: number;
  design_chosen: number;
  words_done: number;
  wish_created: number;
  wish_shared: number;
  wish_opened: number;
}

export type StopReason =
  "nothing_typed" | "typed" | "pressed_back" | "photo_upload" | "mic_blocked";

export class ReportJourneyRepository {
  /** Visits that reached each step. Opened: a shared wish that somebody else then opened. */
  async steps(period: Period): Promise<StepRow | undefined> {
    const [row] = await reportQuery(
      () => prisma.$queryRaw<StepRow[]>`
      ${visitSteps(period)}
      SELECT COUNT(*) FILTER (WHERE s1)::int AS "maker_wanted",
             COUNT(*) FILTER (WHERE s2)::int AS "maker_opened",
             COUNT(*) FILTER (WHERE s3)::int AS "design_chosen",
             COUNT(*) FILTER (WHERE s4)::int AS "words_done",
             COUNT(*) FILTER (WHERE s5)::int AS "wish_created",
             COUNT(*) FILTER (WHERE s6)::int AS "wish_shared",
             COUNT(*) FILTER (WHERE s6 AND seen)::int AS "wish_opened"
      FROM (SELECT steps.*,
              EXISTS (SELECT 1 FROM "Event" c JOIN "Event" o
                  ON o."wishKey" = c."wishKey" AND o."name" = 'wish_opened'
                WHERE c."visitId" = steps."id" AND c."name" = 'wish_created'
                  AND ${BY_SOMEONE_ELSE}) AS seen
            FROM steps) t`,
    );
    return row;
  }

  /**
   * Visits that chose a design but did not finish the words, by the last thing they did
   * (a photo or microphone problem, Back, or typing). Each visit is in one group.
   */
  stoppedWriting(period: Period): Promise<{ reason: StopReason; visits: number }[]> {
    return reportQuery(
      () => prisma.$queryRaw`
      ${visitSteps(period)}
      SELECT "reason", COUNT(*)::int AS "visits"
      FROM (SELECT DISTINCT ON (s."id")
              CASE WHEN e."name" = 'problem' THEN e."props"->>'kind'
                   WHEN NOT EXISTS (SELECT 1 FROM "Event" w
                     WHERE w."visitId" = s."id" AND w."name" = 'words_started')
                     THEN 'nothing_typed'
                   WHEN e."name" = 'details_back' THEN 'pressed_back'
                   ELSE 'typed' END AS "reason"
            FROM steps s LEFT JOIN "Event" e ON e."visitId" = s."id"
              AND (e."name" IN ('words_started', 'details_back')
                OR (e."name" = 'problem' AND e."props"->>'kind' IN ('photo_upload', 'mic_blocked')))
            WHERE s.s3 AND NOT s.s4
            ORDER BY s."id", e."at" DESC NULLS LAST,
              CASE e."name" WHEN 'problem' THEN 0 WHEN 'details_back' THEN 1 ELSE 2 END) t
      GROUP BY "reason"`,
    );
  }

  /** People are different visitors, not visits. */
  problems(period: Period): Promise<{ kind: string; times: number; people: number }[]> {
    return reportQuery(
      () => prisma.$queryRaw`
      SELECT e."props"->>'kind' AS "kind", COUNT(*)::int AS "times",
             COUNT(DISTINCT v."visitorId")::int AS "people"
      FROM "Visit" v JOIN "Event" e ON e."visitId" = v."id" AND e."name" = 'problem'
      WHERE ${within(Prisma.sql`v."startedAt"`, period)} GROUP BY 1`,
    );
  }
}

export const reportJourneyRepository = new ReportJourneyRepository();
