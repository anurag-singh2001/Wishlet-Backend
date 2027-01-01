import { test, describe, before, after, beforeEach, afterEach } from "node:test";
import assert from "node:assert";
import crypto from "node:crypto";
import { buildApp } from "../app.js";
import { env } from "../config/env.js";
import { insightsRepository } from "../repositories/insights.repository.js";
import {
  KEY,
  VISIT_ID,
  batch,
  event,
  mockInsightsRepository,
  recordingOn,
} from "./insights.fixtures.js";

describe("POST /api/v1/events", () => {
  let app: Awaited<ReturnType<typeof buildApp>>;
  let store: ReturnType<typeof mockInsightsRepository>;
  let ip = 0;

  before(async () => {
    app = await buildApp();
  });
  after(async () => {
    await app.close();
  });
  beforeEach(() => {
    recordingOn();
    store = mockInsightsRepository();
    ip += 1;
  });
  afterEach(() => store.restore());

  const post = (payload: unknown, key: string | null = KEY) =>
    app.inject({
      method: "POST",
      url: "/api/v1/events",
      remoteAddress: `10.0.0.${ip}`,
      headers: { "content-type": "application/json", ...(key ? { "x-events-key": key } : {}) },
      payload: JSON.stringify(payload),
    });

  test("accepts a batch with the right key", async () => {
    const res = await post(batch([event("maker_wanted")]));
    assert.strictEqual(res.statusCode, 202);
    assert.strictEqual(store.visits.length, 1);
    assert.strictEqual(store.events[0]?.visitId, VISIT_ID);
    assert.strictEqual(store.events[0]?.name, "maker_wanted");
  });

  test("refuses a missing or wrong key of any length", async () => {
    for (const key of [null, "x", `${KEY}x`, "y".repeat(KEY.length)]) {
      const res = await post(batch(), key);
      assert.strictEqual(res.statusCode, 401);
    }
    assert.strictEqual(store.visits.length, 0);
  });

  test("accepts nothing when either secret is missing", async () => {
    for (const name of ["EVENTS_KEY", "INSIGHTS_SECRET"] as const) {
      recordingOn();
      env[name] = "";
      const res = await post(batch([event("maker_wanted")]));
      assert.strictEqual(res.statusCode, 503);
      assert.strictEqual(res.json().error, "RECORDING_OFF");
    }
    assert.strictEqual(store.visits.length, 0);
  });

  test("the right key is not rate limited, a wrong one is", async () => {
    for (let i = 0; i < 105; i++) assert.strictEqual((await post(batch())).statusCode, 202);
    let last = 0;
    for (let i = 0; i < 101; i++) last = (await post(batch(), "wrong")).statusCode;
    assert.strictEqual(last, 429);
    assert.strictEqual((await post(batch())).statusCode, 202);
  });

  test("refuses more than 20 events", async () => {
    const many = Array.from({ length: 21 }, () =>
      event("maker_wanted", {}, { id: crypto.randomUUID() }),
    );
    assert.strictEqual((await post(batch(many))).statusCode, 400);
    assert.strictEqual((await post(batch(many.slice(1)))).statusCode, 202);
  });

  test("refuses unknown and backend-only names", async () => {
    for (const name of ["hacked", "wish_created", "wish_opened", "wish_reacted"]) {
      assert.strictEqual((await post(batch([event(name)]))).statusCode, 400);
    }
    assert.strictEqual(store.events.length, 0);
  });

  test("drops unknown props", async () => {
    await post(batch([event("maker_opened", { message: "Dear Sam", email: "a@b.c" })]));
    assert.deepStrictEqual(store.events[0]?.props, {});
  });

  test("refuses values outside the listed ones", async () => {
    const bad = [
      event("problem", { kind: "Sam said no" }),
      event("wish_shared", { method: "email" }),
      event("wish_shared", {}),
      event("words_done", { keep: "90" }),
      event("words_done", { suggested: "Dear Sam" }),
      event("words_done", { changed: ["mood", "Dear Sam"] }),
      event("design_chosen", { occasion: "Sam's party" }),
      event("design_chosen", { templateId: "nope" }),
    ];
    for (const one of bad) assert.strictEqual((await post(batch([one]))).statusCode, 400);
    assert.strictEqual(store.events.length, 0);
  });

  test("stores listed values, and only `custom` for a custom wish", async () => {
    const props = {
      occasion: "Sam's farewell",
      occasionName: "Sam's farewell",
      templateId: "custom-canvas",
      suggested: true,
      keep: "7",
      changed: ["mood", "font"],
    };
    assert.strictEqual((await post(batch([event("words_done", props)]))).statusCode, 202);
    const row = store.events[0];
    assert.strictEqual(row?.occasion, "custom");
    assert.strictEqual(row?.templateId, "custom-canvas");
    assert.deepStrictEqual(row?.props, { suggested: true, keep: "7", changed: ["mood", "font"] });
    assert.ok(!JSON.stringify(store).includes("farewell"));
  });

  test("never stores the slug, only its HMAC", async () => {
    const slug = "happy-birthday-sarah-1a2b3c4d";
    await post(batch([event("maker_wanted")], { slug, landing: "wish" }));
    const expected = crypto.createHmac("sha256", env.INSIGHTS_SECRET).update(slug).digest("hex");
    assert.strictEqual(store.visits[0]?.wishKey, expected);
    assert.ok(!JSON.stringify(store).includes("sarah"));
  });

  test("lower-cases limited strings and empties bad ones", async () => {
    await post(
      batch([], {
        source: "Instagram",
        medium: "a b",
        campaign: "x".repeat(61),
        via: "<script>",
        landing: "nowhere",
        device: "toaster",
        country: "in",
        region: "Sam Street",
        name: "Sam",
      }),
    );
    const visit = store.visits[0];
    assert.strictEqual(visit?.source, "instagram");
    assert.strictEqual(visit?.medium, "");
    assert.strictEqual(visit?.campaign, "");
    assert.strictEqual(visit?.via, "");
    assert.strictEqual(visit?.landing, "other");
    assert.strictEqual(visit?.device, "other");
    assert.strictEqual(visit?.country, "IN");
    assert.strictEqual(visit?.region, "");
    assert.strictEqual(visit?.wishKey, null);
    assert.ok(!JSON.stringify(visit).includes("Sam"));
  });

  test("uses server time when `at` is more than 10 minutes off", async () => {
    const close = new Date(Date.now() - 9 * 60_000).toISOString();
    const far = new Date(Date.now() + 11 * 60_000).toISOString();
    await post(
      batch([
        event("maker_wanted", {}, { at: close }),
        event("maker_opened", {}, { id: crypto.randomUUID(), at: far }),
      ]),
    );
    assert.strictEqual((store.events[0]?.at as Date).toISOString(), close);
    assert.ok(Math.abs((store.events[1]?.at as Date).getTime() - Date.now()) < 5000);
    assert.strictEqual(store.visits[0]?.startedAt.toISOString(), close);
  });
});

describe("POST /api/v1/events under load", () => {
  test("runs 2 ingests at a time and answers 503 BUSY when the queue is full", async () => {
    recordingOn();
    const app = await buildApp();
    const store = mockInsightsRepository();
    const waiting: (() => void)[] = [];
    let running = 0;
    let most = 0;
    let open = false;
    insightsRepository.saveVisit = async () => {
      most = Math.max(most, ++running);
      if (!open) await new Promise<void>((resolve) => waiting.push(resolve));
      running -= 1;
    };
    const post = () =>
      app.inject({
        method: "POST",
        url: "/api/v1/events",
        headers: { "x-events-key": KEY },
        payload: batch(),
      });
    try {
      let refused = 0;
      const calls = Array.from({ length: 203 }, async () => {
        const res = await post();
        if (res.statusCode === 503) {
          assert.strictEqual(res.json().error, "BUSY");
          refused += 1;
        }
        return res.statusCode;
      });
      while (refused === 0) await new Promise((resolve) => setImmediate(resolve));
      open = true;
      for (const release of waiting) release();
      const codes = await Promise.all(calls);
      assert.strictEqual(codes.filter((c) => c === 202).length, 202);
      assert.strictEqual(refused, 1);
      assert.strictEqual(most, 2);
    } finally {
      store.restore();
      await app.close();
    }
  });
});
