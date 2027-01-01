// The guard must stay the first import; it must run before Prisma loads.
import "./guard.js";
import { test, describe, beforeEach, after } from "node:test";
import assert from "node:assert";
import { prisma } from "../../utils/prisma.js";
import { wishRepository } from "../../repositories/wish.repository.js";
import { storageService } from "../../services/storage.service.js";
import { wishService } from "../../services/wish.service.js";
import { resolveExpiresAt } from "../../utils/keep-for.js";

const DAY = 86_400_000;
const PHOTO = "wishlet/wishes/keep";
const VOICE = "wishlet/voice/keep";

const makeWish = (expiresAt: Date) =>
  prisma.wish.create({
    data: {
      slug: "birthday-keep",
      templateId: "birthday-minimal",
      occasion: "birthday",
      photoPublicId: PHOTO,
      content: { voicePublicId: VOICE },
      expiresAt,
    },
  });

/** Stands in for time passing: moves the stored expiry back. */
async function passTime(id: string, ms: number): Promise<void> {
  const { expiresAt } = await prisma.wish.findUniqueOrThrow({ where: { id } });
  const earlier = new Date((expiresAt as Date).getTime() - ms);
  await prisma.wish.update({ where: { id }, data: { expiresAt: earlier } });
}

describe("Keeping a wish against Postgres", () => {
  const deleteMedia = storageService.deleteMedia;
  let destroyed: string[] = [];

  beforeEach(async () => {
    await prisma.wish.deleteMany();
    destroyed = [];
    storageService.deleteMedia = async (publicId: string) => {
      destroyed.push(publicId);
      return true;
    };
  });
  after(async () => {
    storageService.deleteMedia = deleteMedia;
    await prisma.$disconnect();
  });

  test("the clean-up leaves a 30-day wish after 2 days and deletes it after 30", async () => {
    const wish = await makeWish(resolveExpiresAt({ days: 30 }, Date.now()));

    await passTime(wish.id, 2 * DAY);
    assert.strictEqual(await wishService.purgeExpired(), 0);
    assert.strictEqual(await prisma.wish.count(), 1);
    assert.deepStrictEqual(destroyed, []);

    await passTime(wish.id, 28 * DAY + 1000);
    assert.strictEqual(await wishService.purgeExpired(), 1);
    assert.strictEqual(await prisma.wish.count(), 0);
    assert.deepStrictEqual(destroyed, [PHOTO, VOICE]);
  });

  test("only a wish that has not expired can be given more time", async () => {
    const now = new Date();
    const later = new Date(now.getTime() + 7 * DAY);
    const wish = await makeWish(new Date(now.getTime() - 1000));
    assert.strictEqual(
      await wishRepository.updateIfActive(wish.id, { expiresAt: later }, now),
      false,
    );
    const stored = await prisma.wish.findUniqueOrThrow({ where: { id: wish.id } });
    assert.deepStrictEqual(stored.expiresAt, wish.expiresAt);

    await prisma.wish.update({ where: { id: wish.id }, data: { expiresAt: now } });
    assert.strictEqual(
      await wishRepository.updateIfActive(wish.id, { expiresAt: later }, now),
      true,
    );
  });
});
