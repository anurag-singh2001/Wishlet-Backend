import { test, describe, before, after, beforeEach } from "node:test";
import assert from "node:assert";
import type { FastifyInstance } from "fastify";
import { wishRepository } from "../repositories/wish.repository.js";
import { userRepository } from "../repositories/user.repository.js";
import { settingRepository } from "../repositories/setting.repository.js";
import { siteConfigService } from "../services/site-config.service.js";
import { signSessionToken } from "../utils/session-token.js";
import { hashDeleteToken } from "../utils/delete-token.js";

const DAY = 86_400_000;
const URL = "/api/v1/wishes/birthday-aaaa1111/settings";
type Data = Record<string, unknown>;

const near = (value: unknown, ms: number): void =>
  assert.ok(Math.abs(new Date(value as string).getTime() - ms) < 5000, String(value));

describe("keepFor through the API", () => {
  let app: FastifyInstance;
  let wish: Data;
  let created: Data[] = [];
  let writes: Data[] = [];
  let contentWrites: unknown[] = [];
  let stillActive = true;
  const saved = {
    get: settingRepository.get,
    findUser: userRepository.findById,
    createWish: wishRepository.createWish,
    findBySlug: wishRepository.findWishBySlug,
    updateContent: wishRepository.updateContent,
    updateIfActive: wishRepository.updateIfActive,
    findExpired: wishRepository.findExpired,
    deleteExpired: wishRepository.deleteExpired,
  };

  before(async () => {
    const { buildApp } = await import("../app.js");
    app = await buildApp();
    siteConfigService.clearCache();
    settingRepository.get = (async () => null) as typeof saved.get;
    userRepository.findById = (async (id: string) => ({
      id,
      email: "a@example.com",
      blockedAt: null,
    })) as unknown as typeof saved.findUser;
    wishRepository.createWish = (async (data: Data) => {
      created.push(data);
      return { ...data, id: "w1", createdAt: new Date() };
    }) as unknown as typeof saved.createWish;
    wishRepository.findWishBySlug = (async () => wish) as unknown as typeof saved.findBySlug;
    wishRepository.updateContent = (async (_id: string, content: unknown) => {
      contentWrites.push(content);
    }) as unknown as typeof saved.updateContent;
    wishRepository.updateIfActive = async (_id, data, until) => {
      // A wish in its last minute may already be losing its media.
      assert.ok(until.getTime() > Date.now() + 50_000);
      writes.push(data as Data);
      return stillActive;
    };
    wishRepository.findExpired = (async () => []) as typeof saved.findExpired;
    wishRepository.deleteExpired = (async () => 0) as typeof saved.deleteExpired;
  });

  beforeEach(() => {
    created = [];
    writes = [];
    contentWrites = [];
    stillActive = true;
    wish = {
      id: "w1",
      ownerId: "u1",
      deleteTokenHash: hashDeleteToken("tok"),
      content: { message: "hi" },
      expiresAt: new Date(Date.now() + DAY),
    };
  });

  after(async () => {
    await app.close();
    settingRepository.get = saved.get;
    userRepository.findById = saved.findUser;
    wishRepository.createWish = saved.createWish;
    wishRepository.findWishBySlug = saved.findBySlug;
    wishRepository.updateContent = saved.updateContent;
    wishRepository.updateIfActive = saved.updateIfActive;
    wishRepository.findExpired = saved.findExpired;
    wishRepository.deleteExpired = saved.deleteExpired;
    siteConfigService.clearCache();
  });

  const create = async (extra: Data) =>
    app.inject({
      method: "POST",
      url: "/api/v1/wishes",
      headers: { authorization: `Bearer ${await signSessionToken("u1")}` },
      payload: {
        templateId: "birthday-minimal",
        occasion: "birthday",
        content: { message: "hi" },
        ...extra,
      },
    });
  const patch = (payload: Data, headers: Record<string, string> = { "x-delete-token": "tok" }) =>
    app.inject({ method: "PATCH", url: URL, headers, payload });
  const session = async (id: string): Promise<Record<string, string>> => ({
    authorization: `Bearer ${await signSessionToken(id)}`,
  });

  test("create sets the expiry and keeps keepFor out of the wish", async () => {
    for (const [extra, ms] of [
      [{}, DAY],
      [{ keepFor: { days: 30 } }, 30 * DAY],
      [{ keepFor: { until: new Date(Date.now() + 5 * DAY).toISOString() } }, 5 * DAY],
      [{ content: { message: "hi", keepFor: { days: 30 } } }, DAY],
    ] as const) {
      const res = await create(extra);
      assert.strictEqual(res.statusCode, 201);
      const answer = res.json<Data>();
      near(answer["expiresAt"], Date.now() + ms);
      assert.deepStrictEqual(answer["content"], { message: "hi" });
      assert.ok(!("keepFor" in answer));
      assert.ok(!("keepFor" in (created.at(-1) as Data)));
    }
  });

  test("create refuses a bad keepFor with 400 and stores nothing", async () => {
    for (const keepFor of [
      { days: "7" },
      { until: new Date(Date.now() - DAY).toISOString() },
      { until: new Date(Date.now() + 100 * DAY).toISOString() },
    ]) {
      const res = await create({ keepFor });
      assert.strictEqual(res.statusCode, 400);
      assert.strictEqual(res.json<Data>()["error"], "VALIDATION_ERROR");
    }
    assert.strictEqual(created.length, 0);
  });

  test("the token and the owner can change how long it stays", async () => {
    for (const headers of [{ "x-delete-token": "tok" }, await session("u1")]) {
      const res = await patch({ keepFor: { days: 7 } }, headers);
      assert.strictEqual(res.statusCode, 200);
      assert.deepStrictEqual(Object.keys(res.json<Data>()), ["expiresAt"]);
      near(res.json<Data>()["expiresAt"], Date.now() + 7 * DAY);
      near(writes.at(-1)?.["expiresAt"], Date.now() + 7 * DAY);
      assert.ok(!("content" in (writes.at(-1) as Data)));
    }
    assert.strictEqual(contentWrites.length, 0);
  });

  test("both settings are saved in one write", async () => {
    const res = await patch({ reactionsEnabled: false, keepFor: { days: 30 } });
    assert.strictEqual(res.statusCode, 200);
    assert.strictEqual(res.json<Data>()["reactionsEnabled"], false);
    near(res.json<Data>()["expiresAt"], Date.now() + 30 * DAY);
    assert.deepStrictEqual(writes[0]?.["content"], { message: "hi", reactionsEnabled: false });
    assert.strictEqual(writes.length, 1);
    assert.strictEqual(contentWrites.length, 0);
  });

  test("reactionsEnabled alone answers as before, even once expired", async () => {
    wish["expiresAt"] = new Date(Date.now() - 1000);
    const res = await patch({ reactionsEnabled: false });
    assert.strictEqual(res.statusCode, 200);
    assert.strictEqual(res.body, '{"reactionsEnabled":false}');
    assert.strictEqual(writes.length, 0);
    assert.strictEqual(contentWrites.length, 1);
  });

  test("a stranger gets 403, even for an expired wish", async () => {
    wish["expiresAt"] = new Date(Date.now() - 1000);
    for (const headers of [{ "x-delete-token": "bad" }, await session("u2")]) {
      const res = await patch({ keepFor: { days: 7 } }, headers);
      assert.strictEqual(res.statusCode, 403);
      assert.strictEqual(res.json<Data>()["error"], "FORBIDDEN");
    }
    assert.strictEqual(writes.length, 0);
  });

  test("an expired wish gets 410 and stays expired", async () => {
    wish["expiresAt"] = new Date(Date.now() - 1000);
    const res = await patch({ keepFor: { days: 7 }, reactionsEnabled: false });
    assert.strictEqual(res.statusCode, 410);
    assert.strictEqual(res.json<Data>()["error"], "EXPIRED");
    assert.strictEqual(writes.length + contentWrites.length, 0);
  });

  test("a wish that expires before the write gets 410", async () => {
    stillActive = false;
    const res = await patch({ keepFor: { days: 7 } });
    assert.strictEqual(res.statusCode, 410);
    assert.strictEqual(res.json<Data>()["error"], "EXPIRED");
  });

  test("settings refuse a bad or missing choice with 400", async () => {
    for (const payload of [
      {},
      { keepFor: null },
      { keepFor: { days: 7, until: "2027-01-08T15:20:00Z" } },
      { keepFor: { until: new Date(Date.now() - DAY).toISOString() } },
    ]) {
      const res = await patch(payload);
      assert.strictEqual(res.statusCode, 400);
      assert.strictEqual(res.json<Data>()["error"], "VALIDATION_ERROR");
    }
    assert.strictEqual(writes.length + contentWrites.length, 0);
  });
});
