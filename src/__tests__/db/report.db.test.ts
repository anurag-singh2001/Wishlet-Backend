// The guard must stay the first import; it must run before Prisma loads.
import "./guard.js";
import { test, describe, before, after } from "node:test";
import assert from "node:assert";
import { createHmac } from "node:crypto";
import { prisma } from "../../utils/prisma.js";
import { festivalsReport } from "../../services/report-festivals.js";
import { journeyReport } from "../../services/report-journey.js";
import { likesReport } from "../../services/report-likes.js";
import { overviewReport } from "../../services/report-overview.js";
import { sourcesReport } from "../../services/report-sources.js";
import type { AdminOccasion } from "../../services/site-config.service.js";
import { wishService } from "../../services/wish.service.js";
import { at, K3_SLUG, seedWorkedExample } from "./report.fixtures.js";

const RANGE = { from: "2026-12-10", to: "2026-12-11" };
const share = (count: number, total: number) => ({
  count,
  total,
  share: total === 0 ? null : count / total,
});
const funnel = (visitors: number, started: number, made: number) => ({
  visitors,
  started,
  made,
  madeShare: made / visitors,
});

const festival = (id: string, startsAt: Date, endsAt: Date): AdminOccasion => ({
  id,
  label: id,
  tint: "#FFFFFF",
  kind: "festival",
  enabled: true,
  order: 0,
  festiveLook: false,
  startsAt: startsAt.toISOString(),
  endsAt: endsAt.toISOString(),
  badge: null,
  status: "live",
});

/** Every report, for comparing before and after a wish is deleted. */
const everyReport = (): Promise<unknown[]> =>
  Promise.all([
    overviewReport(RANGE),
    sourcesReport(RANGE),
    likesReport(RANGE),
    journeyReport(RANGE),
    festivalsReport(RANGE, [festival("newyear", at("10", "00:00"), at("31", "23:59"))]),
  ]);

describe("Reports against Postgres, worked out by hand", () => {
  before(async () => {
    await prisma.event.deleteMany();
    await prisma.visit.deleteMany();
    await prisma.wish.deleteMany();
    await seedWorkedExample();
  });

  // Runs first, so every test after it reads numbers for a wish that is gone.
  test("no number changes when an expired wish is deleted", async () => {
    await prisma.wish.create({
      data: {
        slug: K3_SLUG,
        templateId: "newyear-midnight",
        occasion: "newyear",
        content: {},
        expiresAt: new Date(Date.now() - 1000),
      },
    });
    const key = createHmac("sha256", "test-insights-secret").update(K3_SLUG).digest("hex");
    assert.strictEqual(await prisma.event.count({ where: { wishKey: key } }), 2);

    const before = await everyReport();
    assert.strictEqual(await wishService.purgeExpired(), 1);
    assert.strictEqual(await prisma.wish.count(), 0);
    assert.deepStrictEqual(await everyReport(), before);
    assert.strictEqual(await prisma.event.count({ where: { wishKey: key } }), 2);
  });
  after(async () => {
    await prisma.$disconnect();
  });

  test("overview, with an earlier period from before counting began", async () => {
    assert.deepStrictEqual(await overviewReport(RANGE), {
      ...RANGE,
      countingSince: "2026-12-09",
      previous: { from: "2026-12-08", to: "2026-12-09" },
      visitors: { current: 5, previous: null },
      wishes: { current: 5, previous: null },
      wishesOpened: { current: share(2, 5), previous: null },
      madeAfterWish: { current: share(1, 1), previous: null },
      perDay: [
        { date: "2026-12-10", visitors: 3, wishes: 3 },
        { date: "2026-12-11", visitors: 3, wishes: 2 },
      ],
    });
  });

  test("overview compared with a counted day", async () => {
    const report = await overviewReport({ from: "2026-12-11", to: "2026-12-11" });
    assert.deepStrictEqual(report.visitors, { current: 3, previous: 3 });
    assert.deepStrictEqual(report.wishes, { current: 2, previous: 3 });
    assert.deepStrictEqual(report.wishesOpened, { current: share(1, 2), previous: share(1, 3) });
    assert.deepStrictEqual(report.madeAfterWish, { current: share(0, 0), previous: share(1, 1) });
  });

  test("sources, campaigns, places and devices", async () => {
    assert.deepStrictEqual(await sourcesReport(RANGE), {
      ...RANGE,
      countingSince: "2026-12-09",
      sources: [
        { source: "direct", ...funnel(3, 2, 1) },
        { source: "instagram", ...funnel(1, 1, 1) },
        { source: "wish", ...funnel(1, 1, 1) },
      ],
      campaigns: [{ campaign: "reel", source: "instagram", ...funnel(1, 1, 1) }],
      places: {
        states: [
          { region: "MH", visitors: 2 },
          { region: "DL", visitors: 1 },
        ],
        unknownState: 1,
        outsideIndia: 1,
        unknown: 0,
      },
      devices: { android: 2, iphone: 1, desktop: 2, other: 0 },
    });
  });

  test("designs, occasions, extras and times", async () => {
    const report = await likesReport(RANGE);
    assert.deepStrictEqual(report.designs, [
      {
        templateId: "birthday-minimal",
        occasion: "birthday",
        chosen: 3,
        finished: 1,
        finishedShare: 1 / 3,
        made: 3,
        opened: 1,
        reacted: 1,
        reactedShare: 1,
      },
      {
        templateId: "newyear-midnight",
        occasion: "newyear",
        chosen: 2,
        finished: 2,
        finishedShare: 1,
        made: 2,
        opened: 1,
        reacted: 0,
        reactedShare: 0,
      },
    ]);
    assert.deepStrictEqual(report.occasions, [
      { occasion: "birthday", wishes: 3 },
      { occasion: "newyear", wishes: 2 },
    ]);
    assert.deepStrictEqual(report.extras, {
      wishes: 5,
      photo: share(1, 5),
      voice: share(1, 5),
      sentToMany: share(1, 5),
      suggestedUnchanged: share(1, 5),
    });
    const day = (...blocks: number[]) => Array.from({ length: 8 }, (_, i) => blocks[i] ?? 0);
    // Thursday 00:05, 10:05 and 12:10, then Friday 01:02 and 10:03.
    const times = [day(), day(), day(), day(1, 0, 0, 1, 1), day(1, 0, 0, 1), day(), day()];
    assert.deepStrictEqual(report.times, times);
  });

  test("steps, where writing stopped and problems", async () => {
    const report = await journeyReport(RANGE);
    assert.deepStrictEqual(
      report.steps.map((s) => s.visits),
      [6, 5, 5, 3, 3, 2, 1],
    );
    assert.deepStrictEqual(report.stoppedWriting, {
      total: 2,
      nothingTyped: 0,
      typed: 0,
      pressedBack: 1,
      photoUpload: 1,
      micBlocked: 0,
    });
    assert.deepStrictEqual(report.problems, [
      { kind: "photo_upload", times: 1, people: 1 },
      { kind: "mic_blocked", times: 0, people: 0 },
      { kind: "create_failed", times: 0, people: 0 },
      { kind: "opened_expired", times: 2, people: 1 },
    ]);
  });

  test("festivals inside their dates", async () => {
    const report = await festivalsReport(RANGE, [
      festival("newyear", at("10", "00:00"), at("31", "23:59")),
      festival("christmas", at("01", "00:00"), at("09", "23:00")),
      festival("diwali", at("01", "00:00"), at("05", "00:00")),
    ]);
    const [newyear, christmas, diwali] = report.festivals;
    assert.deepStrictEqual(
      [newyear?.counted, christmas?.counted, diwali?.counted],
      ["all", "none", "none"],
    );
    assert.deepStrictEqual(
      [newyear?.wishes, newyear?.chosen, newyear?.finished, newyear?.opened, newyear?.reacted],
      [2, 2, 2, 1, 0],
    );
    assert.deepStrictEqual(newyear?.busiest, { date: "2026-12-10", hour: 12, wishes: 1 });
    assert.strictEqual(diwali?.wishes, null);
  });
});
