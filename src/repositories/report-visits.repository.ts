import { Prisma } from "@prisma/client";
import { prisma } from "../utils/prisma.js";
import { reportQuery } from "./report-query.js";
import type { Period } from "../utils/india-date.js";
import { india, visitSteps, within } from "./report-sql.js";

const MAX_GROUPS = 100;
const STARTED = Prisma.sql`"startedAt"`;

export interface FunnelCounts {
  visitors: number;
  started: number;
  made: number;
}
export type SourceRow = FunnelCounts & { source: string };
export type CampaignRow = SourceRow & { campaign: string };

// "Started" is the maker on screen; "made" is a wish made after every step before it (the same
// as wish_created in the journey report).
const FUNNEL = Prisma.sql`
  COUNT(DISTINCT "visitorId")::int AS "visitors",
  COUNT(DISTINCT "visitorId") FILTER (WHERE s2)::int AS "started",
  COUNT(DISTINCT "visitorId") FILTER (WHERE s5)::int AS "made"`;

export class ReportVisitsRepository {
  async firstVisit(): Promise<Date | null> {
    const result = await reportQuery(() => prisma.visit.aggregate({ _min: { startedAt: true } }));
    return result._min.startedAt;
  }

  async visitors(period: Period): Promise<number> {
    const [row] = await reportQuery(
      () => prisma.$queryRaw<{ visitors: number }[]>`
      SELECT COUNT(DISTINCT "visitorId")::int AS "visitors"
      FROM "Visit" WHERE ${within(STARTED, period)}`,
    );
    return row?.visitors ?? 0;
  }

  visitorsPerDay(period: Period): Promise<{ date: string; visitors: number }[]> {
    return reportQuery(
      () => prisma.$queryRaw`
      SELECT to_char(${india(STARTED)}, 'YYYY-MM-DD') AS "date",
             COUNT(DISTINCT "visitorId")::int AS "visitors"
      FROM "Visit" WHERE ${within(STARTED, period)} GROUP BY 1`,
    );
  }

  sources(period: Period): Promise<SourceRow[]> {
    return reportQuery(
      () => prisma.$queryRaw`
      ${visitSteps(period)}
      SELECT "source", ${FUNNEL} FROM steps
      GROUP BY "source" ORDER BY "visitors" DESC, "source" LIMIT ${MAX_GROUPS}`,
    );
  }

  campaigns(period: Period): Promise<CampaignRow[]> {
    return reportQuery(
      () => prisma.$queryRaw`
      ${visitSteps(period)}
      SELECT "campaign", "source", ${FUNNEL} FROM steps WHERE "campaign" <> ''
      GROUP BY "campaign", "source"
      ORDER BY "visitors" DESC, "campaign", "source" LIMIT ${MAX_GROUPS}`,
    );
  }

  /** `bucket` is "IN:<state code>", "outside" or "unknown". */
  places(period: Period): Promise<{ bucket: string; visitors: number }[]> {
    return reportQuery(
      () => prisma.$queryRaw`
      SELECT CASE WHEN "country" = 'IN' THEN 'IN:' || "region"
                  WHEN "country" = '' THEN 'unknown'
                  ELSE 'outside' END AS "bucket",
             COUNT(DISTINCT "visitorId")::int AS "visitors"
      FROM "Visit" WHERE ${within(STARTED, period)}
      GROUP BY 1 ORDER BY 2 DESC, 1`,
    );
  }

  devices(period: Period): Promise<{ device: string; visitors: number }[]> {
    return reportQuery(
      () => prisma.$queryRaw`
      SELECT "device", COUNT(DISTINCT "visitorId")::int AS "visitors"
      FROM "Visit" WHERE ${within(STARTED, period)} GROUP BY 1`,
    );
  }
}

export const reportVisitsRepository = new ReportVisitsRepository();
