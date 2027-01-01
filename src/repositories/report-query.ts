import type { Prisma } from "@prisma/client";
import { createLimiter } from "../utils/limiter.js";
import { prisma } from "../utils/prisma.js";

export const MAX_REPORT_QUERIES = 2;

// One limiter for every report query of every call, so the site keeps the rest of the pool. The
// queue has no limit: only admins add to it, and one page opens all the reports together.
const limit = createLimiter(MAX_REPORT_QUERIES, Number.POSITIVE_INFINITY);

/**
 * Runs one report query when it is its turn, and lets Postgres stop it after 15 seconds.
 * SET LOCAL lasts only for this transaction, so it is safe on a pooled connection.
 */
export function reportQuery<T>(query: () => Prisma.PrismaPromise<T>): Promise<T> {
  return limit(async () => {
    const [, result] = await prisma.$transaction([
      prisma.$executeRaw`SET LOCAL statement_timeout = '15s'`,
      query(),
    ]);
    return result;
  });
}
