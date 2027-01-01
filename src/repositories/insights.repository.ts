import type { Prisma } from "@prisma/client";
import { prisma } from "../utils/prisma.js";
import { eventsToInsert } from "../utils/event-limit.js";

export type VisitRow = Prisma.VisitCreateInput & { startedAt: Date };
export type EventRow = Prisma.EventCreateManyInput;
export type BatchEventRow = EventRow & { id: string; at: Date };

export class InsightsRepository {
  /** Later batches repeat the visit; the first row stays. */
  async saveVisit(visit: VisitRow): Promise<void> {
    await prisma.visit.createMany({ data: [visit], skipDuplicates: true });
  }

  /** Ignores repeated ids and stops at `limit` events for the visit. */
  async saveEvents(visitId: string, rows: BatchEventRow[], limit: number): Promise<void> {
    await prisma.$transaction(async (tx) => {
      // One batch at a time per visit, so parallel calls cannot pass the limit together.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${visitId}))`;
      const stored = await tx.event.findMany({
        where: { id: { in: rows.map((r) => r.id) } },
        select: { id: true },
      });
      const count = await tx.event.count({ where: { visitId } });
      const data = eventsToInsert(rows, new Set(stored.map((s) => s.id)), count, limit);
      if (data.length > 0) await tx.event.createMany({ data, skipDuplicates: true });
    });
  }

  async insertEvent(row: EventRow): Promise<void> {
    await prisma.event.createMany({ data: [row] });
  }

  async deleteOlderThan(cutoff: Date): Promise<{ visits: number; events: number }> {
    const events = await prisma.event.deleteMany({ where: { at: { lt: cutoff } } });
    const visits = await prisma.visit.deleteMany({ where: { startedAt: { lt: cutoff } } });
    return { visits: visits.count, events: events.count };
  }
}

export const insightsRepository = new InsightsRepository();
