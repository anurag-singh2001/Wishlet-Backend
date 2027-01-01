process.env["DATABASE_URL"] ??= "postgresql://test:test@localhost:5432/test";
process.env["JWT_SECRET"] = "test-secret-test-secret-test-secret";

import { test, describe, before, after } from "node:test";
import assert from "node:assert";
import type { FastifyInstance } from "fastify";
import { wishRepository } from "../repositories/wish.repository.js";
import { userRepository } from "../repositories/user.repository.js";
import { settingRepository } from "../repositories/setting.repository.js";
import { reactionService } from "../services/reaction.service.js";
import { signSessionToken } from "../utils/session-token.js";
import { siteConfigService } from "../services/site-config.service.js";
import { meService } from "../services/me.service.js";

const theme = {
  occasionName: "Farewell",
  title: "We will miss you",
  palette: "sunset",
  effect: "petals",
  font: "handwritten",
  opening: "envelope",
  sticker: "flower",
};

describe("custom wishes", () => {
  let app: FastifyInstance;
  let store: Record<string, unknown>;
  let slugs: string[];
  const saved = {
    get: settingRepository.get,
    upsert: settingRepository.upsert,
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
    settingRepository.get = (async (key: string) => store[key] ?? null) as typeof saved.get;
    settingRepository.upsert = (async (key: string, value: unknown) => {
      store[key] = value;
    }) as typeof saved.upsert;
    userRepository.findById = (async (id: string) => ({
      id,
      email: "a@example.com",
      blockedAt: null,
    })) as unknown as typeof saved.findUser;
    wishRepository.createWish = (async (data: { slug: string }) => {
      slugs.push(data.slug);
      return { ...data, id: "w1", createdAt: new Date() };
    }) as unknown as typeof saved.createWish;
    wishRepository.findExpired = (async () => []) as typeof saved.findExpired;
    wishRepository.deleteExpired = (async () => 0) as typeof saved.deleteExpired;
  });

  after(async () => {
    await app.close();
    settingRepository.get = saved.get;
    settingRepository.upsert = saved.upsert;
    userRepository.findById = saved.findUser;
    wishRepository.createWish = saved.createWish;
    wishRepository.findExpired = saved.findExpired;
    wishRepository.deleteExpired = saved.deleteExpired;
    wishRepository.findOwnedActive = saved.findOwned;
    reactionService.getCounts = saved.counts;
  });

  const reset = (): void => {
    store = {};
    slugs = [];
    siteConfigService.clearCache();
  };
  const create = async (t: unknown = theme) =>
    app.inject({
      method: "POST",
      url: "/api/v1/wishes",
      headers: { authorization: `Bearer ${await signSessionToken("user")}` },
      payload: { templateId: "custom-canvas", occasion: "custom", content: { theme: t } },
    });
  const isPublic = async (): Promise<boolean> => {
    const { occasions, templates } = await siteConfigService.getPublicConfig(new Date());
    const occasion = occasions.some((o) => o.id === "custom");
    assert.strictEqual(
      templates.some((t) => t.id === "custom-canvas"),
      occasion,
    );
    return occasion;
  };
  const setCustom = async (enabled: boolean): Promise<void> => {
    const catalog = await siteConfigService.getCatalog();
    await siteConfigService.setCatalog({
      occasions: catalog.occasions.map((o) => (o.id === "custom" ? { ...o, enabled } : o)),
    });
  };

  test("hidden with no saved settings, last in the list", async () => {
    reset();
    const { occasions, templates } = await siteConfigService.getCatalog();
    assert.strictEqual(occasions.at(-1)?.id, "custom");
    assert.strictEqual(occasions.at(-1)?.enabled, false);
    assert.strictEqual(occasions.at(-1)?.kind, "core");
    assert.strictEqual(templates.at(-1)?.id, "custom-canvas");
    assert.strictEqual(await isPublic(), false);
    assert.ok(
      occasions.filter((o) => o.kind === "core" && o.id !== "custom").every((o) => o.enabled),
    );
  });

  test("hidden when added to old saved settings", async () => {
    reset();
    const current = await siteConfigService.getCatalog();
    store = {
      catalog: {
        occasions: current.occasions.filter((o) => o.id !== "custom"),
        templates: current.templates.filter((t) => t.id !== "custom-canvas"),
      },
    };
    siteConfigService.clearCache();
    const added = (await siteConfigService.getCatalog()).occasions.at(-1);
    assert.strictEqual(added?.id, "custom");
    assert.strictEqual(added?.enabled, false);
    assert.strictEqual(await isPublic(), false);
  });

  test("refused while hidden, accepted when switched on", async () => {
    reset();
    const refused = await create();
    assert.strictEqual(refused.statusCode, 400);
    assert.strictEqual(refused.json<{ error: string }>().error, "UNAVAILABLE");
    assert.deepStrictEqual(slugs, []);
    await setCustom(true);
    assert.strictEqual(await isPublic(), true);
    const res = await create();
    assert.strictEqual(res.statusCode, 201);
    assert.match(slugs[0] ?? "", /^farewell-[0-9a-f]{8}$/);
    assert.deepStrictEqual(res.json<{ occasion: string }>().occasion, "custom");
  });

  test("a bad theme is a 400 VALIDATION_ERROR", async () => {
    reset();
    await setCustom(true);
    const res = await create({ ...theme, title: "a".repeat(41) });
    assert.strictEqual(res.statusCode, 400);
    assert.strictEqual(res.json<{ error: string }>().error, "VALIDATION_ERROR");
    assert.deepStrictEqual(slugs, []);
  });

  test("My wishes includes theme for custom wishes only", async () => {
    const wish = (occasion: string, content: unknown) => ({
      id: occasion,
      slug: occasion,
      occasion,
      templateId: "t",
      content,
      createdAt: new Date(),
      expiresAt: null,
      viewCount: 0,
    });
    wishRepository.findOwnedActive = (async () => [
      wish("custom", { theme }),
      wish("birthday", { theme }),
      wish("custom", { theme: "broken" }),
      wish("custom", null),
    ]) as unknown as typeof saved.findOwned;
    reactionService.getCounts = (async () => ({
      heart: 0,
      moved: 0,
      party: 0,
      laugh: 0,
    })) as typeof saved.counts;
    const [first, ...rest] = await meService.listWishes("user");
    assert.deepStrictEqual(first?.theme, theme);
    assert.ok(rest.every((w) => !("theme" in w)));
  });
});
