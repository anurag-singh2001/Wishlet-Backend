import { Prisma } from "@prisma/client";
import type { Period } from "../utils/india-date.js";

// SQL shared by the report repositories. Every value is a bound parameter.
//
// How visits and days are counted:
// - A visit belongs to the period in which it STARTED. All its events count with it, even the
//   ones after midnight or after the end of the range. A visit that started before the range is
//   left out, with all its events.
// - Wishes are counted by the time they were made (wish_created), whatever their visit did.
// - Order inside a visit is not compared: site clocks can differ from the server's.

/** Columns are timestamps without a zone that hold UTC; this works with any session zone. */
const utc = (at: Date): Prisma.Sql =>
  Prisma.sql`(${at.toISOString()}::text::timestamptz AT TIME ZONE 'UTC')`;

export const within = (column: Prisma.Sql, { start, end }: Period): Prisma.Sql =>
  Prisma.sql`${column} >= ${utc(start)} AND ${column} < ${utc(end)}`;

/** A stored UTC timestamp as India wall-clock time. */
export const india = (column: Prisma.Sql): Prisma.Sql =>
  Prisma.sql`((${column}) AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata')`;

/**
 * True when event `o` is not the maker of wish_created event `c` looking at their own wish: not
 * from the visit that made it, nor from another visit of the same visitor. An event without a
 * visit counts. No join to Wish, which is deleted when it expires.
 */
export const BY_SOMEONE_ELSE = Prisma.sql`
  (o."visitId" IS NULL OR (o."visitId" IS DISTINCT FROM c."visitId" AND NOT EXISTS (
    SELECT 1 FROM "Visit" mine JOIN "Visit" theirs ON theirs."visitorId" = mine."visitorId"
    WHERE mine."id" = c."visitId" AND theirs."id" = o."visitId")))`;

/** Whether the wish made by event `c` has an event of this kind from someone else. */
export const hasFromOthers = (name: "wish_opened" | "wish_reacted"): Prisma.Sql => Prisma.sql`
  EXISTS (SELECT 1 FROM "Event" o
          WHERE o."wishKey" = c."wishKey" AND o."name" = ${name}
            AND ${BY_SOMEONE_ELSE})`;

/**
 * `steps`: one row for each visit that started in the period. s1 to s6 are maker_wanted,
 * maker_opened, design_chosen, words_done, wish_created and wish_shared; each is true only if
 * every earlier step happened in the same visit.
 */
export const visitSteps = (period: Period): Prisma.Sql => Prisma.sql`
  WITH flags AS (
    SELECT v."id", v."visitorId", v."source", v."campaign",
      COALESCE(bool_or(e."name" = 'maker_wanted'), false) AS wanted,
      COALESCE(bool_or(e."name" = 'maker_opened'), false) AS opened,
      COALESCE(bool_or(e."name" = 'design_chosen'), false) AS design,
      COALESCE(bool_or(e."name" = 'words_done'), false) AS words,
      COALESCE(bool_or(e."name" = 'wish_created'), false) AS created,
      COALESCE(bool_or(e."name" = 'wish_shared'), false) AS shared
    FROM "Visit" v LEFT JOIN "Event" e ON e."visitId" = v."id"
    WHERE ${within(Prisma.sql`v."startedAt"`, period)}
    GROUP BY v."id"
  ), steps AS (
    SELECT "id", "visitorId", "source", "campaign",
      wanted AS s1,
      (wanted AND opened) AS s2,
      (wanted AND opened AND design) AS s3,
      (wanted AND opened AND design AND words) AS s4,
      (wanted AND opened AND design AND words AND created) AS s5,
      (wanted AND opened AND design AND words AND created AND shared) AS s6
    FROM flags
  )`;
