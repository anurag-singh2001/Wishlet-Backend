import { prisma } from "../utils/prisma.js";
import type { Prisma } from "@prisma/client";
import type { WishFilter } from "../schemas/admin.schema.js";

export const ADMIN_PAGE_SIZE = 20;

/** The list's search and filter together. `today` is when the India day began. */
export function wishListWhere(q: string, filter: WishFilter, today: Date): Prisma.WishWhereInput {
  const search: Prisma.WishWhereInput = q
    ? {
        OR: [
          { slug: { contains: q, mode: "insensitive" } },
          { owner: { is: { email: { contains: q, mode: "insensitive" } } } },
        ],
      }
    : {};
  const filters: Record<WishFilter, Prisma.WishWhereInput> = {
    all: {},
    today: { createdAt: { gte: today } },
    unopened: { viewCount: 0 },
    blocked: { owner: { is: { blockedAt: { not: null } } } },
  };
  return { ...search, ...filters[filter] };
}

export class AdminRepository {
  async totals(): Promise<{ wishes: number; views: number; reactions: number; users: number }> {
    const [wishes, views, reactions, users] = await Promise.all([
      prisma.wish.count(),
      prisma.wish.aggregate({ _sum: { viewCount: true } }),
      prisma.reaction.count(),
      prisma.user.count(),
    ]);
    return { wishes, views: views._sum.viewCount ?? 0, reactions, users };
  }

  async wishDates(since: Date): Promise<Date[]> {
    const rows = await prisma.wish.findMany({
      where: { createdAt: { gte: since } },
      select: { createdAt: true },
    });
    return rows.map((r) => r.createdAt);
  }

  async countByOccasion(since: Date): Promise<{ occasion: string; wishes: number }[]> {
    const rows = await prisma.wish.groupBy({
      by: ["occasion"],
      where: { createdAt: { gte: since } },
      _count: { _all: true },
    });
    return rows.map((r) => ({ occasion: r.occasion, wishes: r._count._all }));
  }

  async countByTemplate(since: Date): Promise<{ templateId: string; wishes: number }[]> {
    const rows = await prisma.wish.groupBy({
      by: ["templateId"],
      where: { createdAt: { gte: since } },
      _count: { _all: true },
    });
    return rows.map((r) => ({ templateId: r.templateId, wishes: r._count._all }));
  }

  async searchWishes(q: string, page: number, filter: WishFilter, today: Date) {
    const where = wishListWhere(q, filter, today);
    const [items, total] = await Promise.all([
      prisma.wish.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * ADMIN_PAGE_SIZE,
        take: ADMIN_PAGE_SIZE,
        select: {
          id: true,
          slug: true,
          occasion: true,
          templateId: true,
          viewCount: true,
          createdAt: true,
          expiresAt: true,
          owner: { select: { id: true, email: true, name: true, blockedAt: true } },
        },
      }),
      prisma.wish.count({ where }),
    ]);
    return { items, total };
  }
}

export const adminRepository = new AdminRepository();
