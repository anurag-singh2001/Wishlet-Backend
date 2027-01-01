process.env["DATABASE_URL"] ??= "postgresql://test:test@localhost:5432/test";
process.env["JWT_SECRET"] = "test-secret-test-secret-test-secret";

import { test, describe, before, after, beforeEach } from "node:test";
import assert from "node:assert";
import type { FastifyInstance } from "fastify";
import { env } from "../config/env.js";
import { adminRepository, wishListWhere } from "../repositories/admin.repository.js";
import { reportJourneyRepository } from "../repositories/report-journey.repository.js";
import { reportVisitsRepository } from "../repositories/report-visits.repository.js";
import { reportWishesRepository } from "../repositories/report-wishes.repository.js";
import { settingRepository } from "../repositories/setting.repository.js";
import { userRepository } from "../repositories/user.repository.js";
import { adminInsightsService } from "../services/admin-insights.service.js";
import { adminService } from "../services/admin.service.js";
import { signSessionToken } from "../utils/session-token.js";

const CALLS = ["overview", "sources", "likes", "journey", "festivals"];
const RANGE = "from=2026-12-01&to=2026-12-30";

describe("admin insights API", () => {
  let app: FastifyInstance;
  let firstVisit: Date | null;
  let visitorQueries: number;
  const restore: (() => void)[] = [];
  const mock = (target: object, methods: Record<string, unknown>): void => {
    const object = target as Record<string, unknown>;
    for (const [name, value] of Object.entries(methods)) {
      object[name] = value;
      restore.push(() => void Reflect.deleteProperty(object, name));
    }
  };
  const none = async (): Promise<unknown[]> => [];

  before(async () => {
    env.ADMIN_EMAILS = ["boss@example.com"];
    mock(userRepository, {
      findById: async (id: string) => ({
        id,
        email: id === "admin" ? "boss@example.com" : "a@example.com",
        blockedAt: null,
      }),
    });
    mock(settingRepository, { get: async () => null });
    mock(reportVisitsRepository, {
      firstVisit: async () => firstVisit,
      visitors: async () => {
        visitorQueries++;
        return 7;
      },
      visitorsPerDay: none,
      sources: none,
      campaigns: none,
      places: none,
      devices: none,
    });
    mock(reportWishesRepository, {
      wishesPerDay: none,
      outcomes: none,
      picksByDesign: none,
      picksForOccasion: async () => ({ chosen: 0, finished: 0 }),
      occasions: none,
      extras: async () => ({ wishes: 0, photo: 0, voice: 0, sentToMany: 0, suggested: 0 }),
      times: none,
      busiestHour: async () => null,
    });
    mock(reportJourneyRepository, {
      steps: async () => undefined,
      stoppedWriting: none,
      problems: none,
    });
    const { buildApp } = await import("../app.js");
    app = await buildApp();
  });
  after(async () => {
    await app.close();
    restore.forEach((undo) => undo());
  });
  beforeEach(() => {
    firstVisit = new Date("2026-01-01T00:00:00Z");
    visitorQueries = 0;
    adminInsightsService.clearCache();
  });

  const get = async (url: string, user?: string) =>
    app.inject({
      method: "GET",
      url: `/api/v1/admin/${url}`,
      headers: user ? { authorization: `Bearer ${await signSessionToken(user)}` } : {},
    });

  test("every call is for admins only", async () => {
    for (const call of CALLS) {
      const url = `insights/${call}?${RANGE}`;
      assert.strictEqual((await get(url)).statusCode, 401, call);
      assert.strictEqual((await get(url, "user")).statusCode, 403, call);
      assert.strictEqual((await get(url, "admin")).statusCode, 200, call);
      // A cached answer is still not given to anyone else.
      assert.strictEqual((await get(url, "user")).statusCode, 403, call);
    }
  });

  test("refuses bad dates", async () => {
    const bad = [
      "",
      "from=2026-12-01",
      "from=2026-02-30&to=2026-03-01",
      "from=2027-02-29&to=2027-03-01",
      "from=01-12-2026&to=2026-12-30",
      "from=2026-12-01T00:00:00Z&to=2026-12-30",
      "from=2026-12-02&to=2026-12-01",
      "from=2025-01-01&to=2026-02-05",
      "from=0001-01-01&to=0001-01-02",
    ];
    for (const call of CALLS) {
      for (const query of bad) {
        const res = await get(`insights/${call}?${query}`, "admin");
        assert.strictEqual(res.statusCode, 400, `${call}?${query}`);
      }
    }
    // 400 days, both ends included, and a leap day are fine.
    for (const query of ["from=2025-01-01&to=2026-02-04", "from=2028-02-29&to=2028-02-29"]) {
      assert.strictEqual((await get(`insights/overview?${query}`, "admin")).statusCode, 200);
    }
  });

  test("compares with the days before only when they were counted", async () => {
    const url = "insights/overview?from=2026-12-11&to=2026-12-20";
    firstVisit = new Date("2026-11-30T18:30:00Z"); // 1 December, midnight in India
    let body = (await get(url, "admin")).json();
    assert.deepStrictEqual(body.previous, { from: "2026-12-01", to: "2026-12-10" });
    assert.strictEqual(body.countingSince, "2026-12-01");
    assert.deepStrictEqual(body.visitors, { current: 7, previous: 7 });
    assert.strictEqual(body.perDay.length, 10);
    assert.strictEqual(body.wishesOpened.current.share, null);

    adminInsightsService.clearCache();
    firstVisit = new Date("2026-11-30T18:30:01Z");
    body = (await get(url, "admin")).json();
    for (const key of ["visitors", "wishes", "wishesOpened", "madeAfterWish"]) {
      assert.strictEqual(body[key].previous, null, key);
    }

    adminInsightsService.clearCache();
    firstVisit = null;
    body = (await get(url, "admin")).json();
    assert.strictEqual(body.countingSince, null);
    assert.strictEqual(body.visitors.previous, null);
  });

  test("keeps an answer for the same call and dates only", async () => {
    const url = "insights/overview?from=2026-12-11&to=2026-12-20";
    await Promise.all([get(url, "admin"), get(url, "admin"), get(url, "admin")]);
    assert.strictEqual(visitorQueries, 2); // this period and the one before
    await get("insights/overview?from=2026-12-12&to=2026-12-20", "admin");
    assert.strictEqual(visitorQueries, 4);
  });

  test("festivals outside counting have no numbers", async () => {
    firstVisit = new Date("2026-12-20T00:00:00Z");
    const body = (await get(`insights/festivals?${RANGE}`, "admin")).json();
    const byId = (id: string) => body.festivals.find((f: { id: string }) => f.id === id);
    assert.strictEqual(byId("diwali").counted, "none");
    assert.strictEqual(byId("diwali").wishes, null);
    assert.strictEqual(byId("christmas").counted, "part");
    assert.strictEqual(byId("christmas").wishes, 0);
    assert.strictEqual(byId("newyear").counted, "all");
  });

  test("the wish list keeps its answer and takes a filter", async () => {
    const calls: unknown[][] = [];
    mock(adminRepository, {
      searchWishes: async (...args: unknown[]) => {
        calls.push(args);
        return { items: [], total: 0 };
      },
    });
    const res = await get("wishes", "admin");
    assert.deepStrictEqual(res.json(), { items: [], total: 0, page: 1 });
    assert.deepStrictEqual(calls[0]?.slice(0, 3), ["", 1, "all"]);
    assert.strictEqual((await get("wishes?filter=nope", "admin")).statusCode, 400);
    await adminService.listWishes("", 1, "today", new Date("2026-12-31T19:00:00Z"));
    assert.deepStrictEqual(calls[1]?.[3], new Date("2026-12-31T18:30:00Z"));
  });

  test("each wish filter narrows the search", () => {
    const today = new Date("2026-12-31T18:30:00Z");
    assert.deepStrictEqual(wishListWhere("", "all", today), {});
    assert.deepStrictEqual(wishListWhere("", "today", today), { createdAt: { gte: today } });
    assert.deepStrictEqual(wishListWhere("", "unopened", today), { viewCount: 0 });
    assert.deepStrictEqual(wishListWhere("", "blocked", today), {
      owner: { is: { blockedAt: { not: null } } },
    });
    assert.ok("OR" in wishListWhere("abc", "unopened", today));
  });
});
