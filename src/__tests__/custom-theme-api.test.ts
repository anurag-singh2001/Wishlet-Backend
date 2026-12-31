import { test, describe, before, after } from "node:test";
import assert from "node:assert";
import type { FastifyInstance } from "fastify";
import { wishRepository } from "../repositories/wish.repository.js";
import { userRepository } from "../repositories/user.repository.js";
import { settingRepository } from "../repositories/setting.repository.js";
import { reactionService } from "../services/reaction.service.js";
import { meService } from "../services/me.service.js";
import { siteConfigService } from "../services/site-config.service.js";
import { signSessionToken } from "../utils/session-token.js";
import { old, full } from "./custom-theme.fixtures.js";

describe("custom theme fields through the API", () => {
  let app: FastifyInstance;
  let stored: unknown[] = [];
  const saved = {
    get: settingRepository.get,
    findUser: userRepository.findById,
    createWish: wishRepository.createWish,
    findExpired: wishRepository.findExpired,
    deleteExpired: wishRepository.deleteExpired,
    findOwned: wishRepository.findOwnedActive,
    counts: reactionService.getCounts,
  };

  before(async () => {
    const { buildApp } = await import("../app.js");
    app = await buildApp();
    siteConfigService.clearCache();
    settingRepository.get = (async () => null) as typeof saved.get;
    const catalog = await siteConfigService.getCatalog();
    const enabled = {
      ...catalog,
      occasions: catalog.occasions.map((o) => (o.id === "custom" ? { ...o, enabled: true } : o)),
    };
    settingRepository.get = (async (key: string) =>
      key === "catalog" ? enabled : null) as typeof saved.get;
    siteConfigService.clearCache();
    userRepository.findById = (async (id: string) => ({
      id,
      email: "a@example.com",
      blockedAt: null,
    })) as unknown as typeof saved.findUser;
    wishRepository.createWish = (async (data: { content: { theme: unknown } }) => {
      stored.push(data.content.theme);
      return { ...data, id: "w1", createdAt: new Date() };
    }) as unknown as typeof saved.createWish;
    wishRepository.findExpired = (async () => []) as typeof saved.findExpired;
    wishRepository.deleteExpired = (async () => 0) as typeof saved.deleteExpired;
  });

  after(async () => {
    await app.close();
    settingRepository.get = saved.get;
    userRepository.findById = saved.findUser;
    wishRepository.createWish = saved.createWish;
    wishRepository.findExpired = saved.findExpired;
    wishRepository.deleteExpired = saved.deleteExpired;
    wishRepository.findOwnedActive = saved.findOwned;
    reactionService.getCounts = saved.counts;
    siteConfigService.clearCache();
  });

  const post = async (theme: unknown) =>
    app.inject({
      method: "POST",
      url: "/api/v1/wishes",
      headers: { authorization: `Bearer ${await signSessionToken("user")}` },
      payload: { templateId: "custom-canvas", occasion: "custom", content: { theme } },
    });

  test("POST stores old and new themes, and refuses bad ones with 400", async () => {
    stored = [];
    for (const theme of [old, full]) {
      assert.strictEqual((await post(theme)).statusCode, 201);
    }
    assert.deepStrictEqual(stored, [old, full]);
    for (const theme of [
      { ...old, palette: "own" },
      { ...old, closing: "own" },
      { ...old, amount: "3" },
    ]) {
      const res = await post(theme);
      assert.strictEqual(res.statusCode, 400);
      assert.strictEqual(res.json<{ error: string }>().error, "VALIDATION_ERROR");
    }
    assert.strictEqual(stored.length, 2);
  });

  test("My wishes returns old and new themes unchanged", async () => {
    wishRepository.findOwnedActive = (async () =>
      [old, full].map((theme) => ({
        id: "w",
        slug: "w",
        occasion: "custom",
        templateId: "custom-canvas",
        content: { theme },
        createdAt: new Date(),
        expiresAt: null,
        viewCount: 0,
      }))) as unknown as typeof saved.findOwned;
    reactionService.getCounts = (async () => ({
      heart: 0,
      moved: 0,
      party: 0,
      laugh: 0,
    })) as typeof saved.counts;
    const wishes = await meService.listWishes("user");
    assert.deepStrictEqual(
      wishes.map((w) => w.theme),
      [old, full],
    );
  });
});
