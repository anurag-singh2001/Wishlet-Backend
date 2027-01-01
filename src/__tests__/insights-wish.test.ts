import { test, describe, beforeEach, afterEach } from "node:test";
import assert from "node:assert";
import type { FastifyReply, FastifyRequest } from "fastify";
import { env } from "../config/env.js";
import { wishController } from "../controllers/wish.controller.js";
import { insightsRepository } from "../repositories/insights.repository.js";
import { reactionRepository } from "../repositories/reaction.repository.js";
import { wishRepository } from "../repositories/wish.repository.js";
import { creationGuardService } from "../services/creation-guard.service.js";
import { wishEventsService } from "../services/wish-events.service.js";
import { wishKeyFor } from "../utils/insights-keys.js";
import { VISIT_ID, mockInsightsRepository, recordingOn } from "./insights.fixtures.js";

const SLUG = "happy-birthday-sarah-1a2b3c4d";

describe("Recording from wish actions", () => {
  const wishOriginal = {
    createWish: wishRepository.createWish,
    findWishBySlug: wishRepository.findWishBySlug,
    incrementViewCount: wishRepository.incrementViewCount,
    findExpired: wishRepository.findExpired,
    deleteExpired: wishRepository.deleteExpired,
  };
  const originalUpsert = reactionRepository.upsert;
  const originalRemove = reactionRepository.remove;
  const originalGuard = creationGuardService.assertCanCreate;
  let store: ReturnType<typeof mockInsightsRepository>;
  let created: Record<string, unknown>;

  beforeEach(() => {
    recordingOn();
    store = mockInsightsRepository();
    creationGuardService.assertCanCreate = async () => {};
    wishRepository.createWish = (async (data: Record<string, unknown>) => {
      created = data;
      return { ...data, id: "wish-id", createdAt: new Date() };
    }) as unknown as typeof wishRepository.createWish;
    wishRepository.findWishBySlug = (async () => ({
      id: "wish-id",
      slug: SLUG,
      templateId: "birthday-minimal",
      occasion: "birthday",
      content: {},
      expiresAt: null,
    })) as unknown as typeof wishRepository.findWishBySlug;
    wishRepository.incrementViewCount = async () => 1;
    wishRepository.findExpired = async () => [];
    wishRepository.deleteExpired = async () => 0;
    reactionRepository.upsert = (async () => ({})) as unknown as typeof reactionRepository.upsert;
    reactionRepository.remove = (async () => ({})) as unknown as typeof reactionRepository.remove;
  });

  afterEach(() => {
    store.restore();
    Object.assign(wishRepository, wishOriginal);
    reactionRepository.upsert = originalUpsert;
    reactionRepository.remove = originalRemove;
    creationGuardService.assertCanCreate = originalGuard;
  });

  const call = async (
    handler: (request: FastifyRequest, reply: FastifyReply) => Promise<unknown>,
    body: unknown,
  ): Promise<{ status: number; body: Record<string, unknown> }> => {
    const out = { status: 200, body: {} as Record<string, unknown> };
    const reply = {
      status: (code: number) => {
        out.status = code;
        return reply;
      },
      send: (payload: Record<string, unknown>) => {
        out.body = payload;
        return reply;
      },
    } as unknown as FastifyReply;
    const request = {
      user: { id: "user-1" },
      params: { slug: SLUG },
      headers: {},
      body,
    } as unknown as FastifyRequest;
    await handler(request, reply);
    await new Promise((resolve) => setImmediate(resolve));
    return out;
  };

  const wishBody = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
    templateId: "birthday-minimal",
    occasion: "birthday",
    content: { recipientName: "Sarah", audience: "group", message: "Dear Sarah" },
    ...extra,
  });

  test("records wish_created with the visit id, and keeps it out of content", async () => {
    const res = await call(wishController.createWish, wishBody({ visitId: VISIT_ID }));
    assert.strictEqual(res.status, 201);
    const row = store.events[0];
    assert.strictEqual(row?.name, "wish_created");
    assert.strictEqual(row?.visitId, VISIT_ID);
    assert.strictEqual(row?.occasion, "birthday");
    assert.strictEqual(row?.templateId, "birthday-minimal");
    assert.deepStrictEqual(row?.props, { hasPhoto: false, hasVoice: false, audience: "group" });
    assert.strictEqual(row?.wishKey, wishKeyFor(String(res.body["slug"])));
    assert.ok(!/sarah/i.test(JSON.stringify(store)));
    assert.ok(!JSON.stringify(created).includes(VISIT_ID));
    assert.ok(!JSON.stringify(res.body).includes(VISIT_ID));
  });

  test("never stores a typed occasion or audience", async () => {
    await call(
      wishController.createWish,
      wishBody({
        templateId: "my-typed-template",
        occasion: "Sam's farewell",
        content: { audience: "Sam" },
      }),
    );
    assert.strictEqual(store.events[0]?.occasion, null);
    assert.strictEqual(store.events[0]?.templateId, null);
    assert.ok(!/"Sam/.test(JSON.stringify(store)));
  });

  test("old clients without visitId, and invalid ones, work as before", async () => {
    for (const extra of [{}, { visitId: "not-a-uuid" }, { visitId: 7 }]) {
      const res = await call(wishController.createWish, wishBody(extra));
      assert.strictEqual(res.status, 201);
    }
    const view = await call(wishController.recordView, undefined);
    assert.deepStrictEqual(view.body, { viewCount: 1 });
    assert.deepStrictEqual(
      store.events.map((e) => e.visitId),
      [null, null, null, null],
    );
  });

  test("records wish_opened and wish_reacted", async () => {
    await call(wishController.recordView, { visitId: VISIT_ID });
    const voterId = "5d6e7f80-1a2b-4c3d-9e4f-5a6b7c8d9e0f";
    const res = await call(wishController.react, {
      reaction: "heart",
      voterId,
      visitId: VISIT_ID,
    });
    assert.deepStrictEqual(res.body, { reaction: "heart" });
    await call(wishController.react, { reaction: null, voterId });
    assert.deepStrictEqual(
      store.events.map((e) => [e.name, e.visitId, e.wishKey]),
      [
        ["wish_opened", VISIT_ID, wishKeyFor(SLUG)],
        ["wish_reacted", VISIT_ID, wishKeyFor(SLUG)],
      ],
    );
    assert.deepStrictEqual(store.events[1]?.props, { reaction: "heart" });
  });

  test("does not record a view that is not counted", async () => {
    wishRepository.incrementViewCount = async () => null;
    await assert.rejects(call(wishController.recordView, undefined));
    assert.strictEqual(store.events.length, 0);
  });

  test("a failing or hanging recording does not affect wish creation, and logs no data", async (t) => {
    const log = t.mock.method(console, "error", () => {});
    insightsRepository.insertEvent = async () => {
      throw new Error(`secret detail ${SLUG}`);
    };
    assert.strictEqual((await call(wishController.createWish, wishBody())).status, 201);
    assert.strictEqual(log.mock.callCount(), 1);
    assert.ok(!JSON.stringify(log.mock.calls[0]?.arguments).includes("secret detail"));
    let release = (): void => {};
    insightsRepository.insertEvent = () => new Promise<void>((resolve) => (release = resolve));
    assert.strictEqual((await call(wishController.createWish, wishBody())).status, 201);
    release(); // frees the limiter slot for the tests that follow
  });

  test("drops backend events when the queue is full, logging no data", async (t) => {
    const log = t.mock.method(console, "error", () => {});
    const waiting: (() => void)[] = [];
    let started = 0;
    let open = false;
    insightsRepository.insertEvent = async () => {
      started += 1;
      if (!open) await new Promise<void>((resolve) => waiting.push(resolve));
    };
    const wish = { slug: SLUG, templateId: "birthday-minimal", occasion: "birthday" };
    // 2 running, 200 waiting, 1 dropped.
    for (let i = 0; i < 203; i++) wishEventsService.record("wish_opened", wish, undefined);
    await new Promise((resolve) => setImmediate(resolve));
    assert.strictEqual(started, 2);
    assert.strictEqual(log.mock.callCount(), 1);
    assert.ok(!JSON.stringify(log.mock.calls[0]?.arguments).includes("sarah"));
    open = true;
    for (const release of waiting) release();
    await new Promise((resolve) => setImmediate(resolve));
    assert.strictEqual(started, 202);
  });

  test("records nothing when recording is off", async () => {
    env.EVENTS_KEY = "";
    await call(wishController.createWish, wishBody({ visitId: VISIT_ID }));
    await call(wishController.recordView, undefined);
    assert.strictEqual(store.events.length, 0);
  });
});
