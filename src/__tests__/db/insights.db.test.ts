// The guard must stay the first import; it must run before Prisma loads.
import "./guard.js";
import { test, describe, beforeEach, after } from "node:test";
import assert from "node:assert";
import crypto from "node:crypto";
import { prisma } from "../../utils/prisma.js";
import { insightsService } from "../../services/insights.service.js";
import { wishService } from "../../services/wish.service.js";
import { EventBatchSchema } from "../../schemas/insights.schema.js";
import { batch, event } from "../insights.fixtures.js";

const send = (events: unknown[]): Promise<void> =>
  insightsService.ingest(EventBatchSchema.parse(batch(events)));

const fresh = (count: number): unknown[] =>
  Array.from({ length: count }, () => event("maker_wanted", {}, { id: crypto.randomUUID() }));

describe("Insights against Postgres", () => {
  beforeEach(async () => {
    await prisma.event.deleteMany();
    await prisma.visit.deleteMany();
    await prisma.wish.deleteMany();
  });
  after(async () => {
    await prisma.$disconnect();
  });

  test("ignores repeated ids", async () => {
    const events = fresh(3);
    await send(events);
    await send([...events, ...events]);
    assert.strictEqual(await prisma.event.count(), 3);
    assert.strictEqual(await prisma.visit.count(), 1);
  });

  test("stops at 200 events a visit", async () => {
    for (let i = 0; i < 9; i++) await send(fresh(20));
    await Promise.all([send(fresh(20)), send(fresh(20))]);
    assert.strictEqual(await prisma.event.count(), 200);
  });

  test("keeps events and visits when a wish is deleted", async () => {
    await send(fresh(1));
    const wish = await prisma.wish.create({
      data: {
        slug: "birthday-test",
        templateId: "birthday-minimal",
        occasion: "birthday",
        content: {},
        expiresAt: new Date(Date.now() - 1000),
      },
    });
    await prisma.event.create({ data: { name: "wish_opened", props: {}, wishKey: "k" } });
    assert.strictEqual(await wishService.purgeExpired(), 1);
    assert.strictEqual(await prisma.wish.count({ where: { id: wish.id } }), 0);
    assert.strictEqual(await prisma.event.count(), 2);
    assert.strictEqual(await prisma.visit.count(), 1);
  });

  test("deletes only rows older than 400 days", async () => {
    await send(fresh(1));
    const old = new Date(Date.now() - 401 * 86_400_000);
    await prisma.event.create({ data: { name: "wish_opened", props: {}, at: old } });
    await prisma.visit.create({
      data: {
        id: crypto.randomUUID(),
        visitorId: crypto.randomUUID(),
        startedAt: old,
        source: "direct",
        medium: "",
        campaign: "",
        landing: "home",
        via: "",
        country: "",
        region: "",
        device: "other",
        isApp: false,
      },
    });
    assert.deepStrictEqual(await insightsService.purgeOld(), { visits: 1, events: 1 });
    assert.strictEqual(await prisma.event.count(), 1);
    assert.strictEqual(await prisma.visit.count(), 1);
  });
});
