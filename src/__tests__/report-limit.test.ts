import { test } from "node:test";
import assert from "node:assert";
import { MAX_REPORT_QUERIES } from "../repositories/report-query.js";
import { festivalsReport } from "../services/report-festivals.js";
import { journeyReport } from "../services/report-journey.js";
import { likesReport } from "../services/report-likes.js";
import { overviewReport } from "../services/report-overview.js";
import { sourcesReport } from "../services/report-sources.js";
import type { AdminOccasion } from "../services/site-config.service.js";
import { prisma } from "../utils/prisma.js";

const festival: AdminOccasion = {
  id: "newyear",
  label: "New Year",
  tint: "#FFFFFF",
  kind: "festival",
  enabled: true,
  order: 0,
  festiveLook: false,
  startsAt: null,
  endsAt: null,
  badge: null,
  status: "live",
};

test("all the reports together never run more than two queries at once", async () => {
  const real = prisma.$transaction;
  let running = 0;
  let most = 0;
  let queries = 0;
  let failOnce = true;
  // Stands in for the database: the queries themselves are lazy and never run.
  const fake = async (): Promise<unknown[]> => {
    running++;
    queries++;
    most = Math.max(most, running);
    await new Promise((resolve) => setImmediate(resolve));
    running--;
    if (failOnce) {
      failOnce = false;
      throw new Error("statement timeout");
    }
    return [0, Object.assign([], { _min: { startedAt: null } })];
  };
  prisma.$transaction = fake as unknown as typeof real;
  try {
    const load = (from: string, to: string): Promise<unknown>[] => [
      overviewReport({ from, to }),
      sourcesReport({ from, to }),
      likesReport({ from, to }),
      journeyReport({ from, to }),
      festivalsReport({ from, to }, [festival]),
    ];
    // A failed query frees its slot, so everything after it still runs.
    const results = await Promise.allSettled([
      ...load("2026-12-01", "2026-12-07"),
      ...load("2026-11-01", "2026-11-30"),
    ]);
    assert.strictEqual(results.filter((r) => r.status === "rejected").length, 1);
    assert.strictEqual(most, MAX_REPORT_QUERIES);
    assert.ok(queries > 30);
    assert.strictEqual(running, 0);
  } finally {
    prisma.$transaction = real;
  }
});
