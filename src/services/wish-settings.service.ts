import type { Prisma } from "@prisma/client";
import { wishRepository } from "../repositories/wish.repository.js";
import { ApiError } from "../plugins/error-handler.js";
import type { SettingsInput } from "../schemas/wish.schema.js";
import { rejectIfExpired } from "../utils/expiry.js";
import { resolveExpiresAt } from "../utils/keep-for.js";
import { assertOwnerAccess, type OwnerAccess } from "../utils/owner-access.js";

/** In its last minute a wish can no longer be extended: the clean-up may already be taking its media. */
const LAST_CHANCE_MS = 60_000;

/** Only the settings that were sent. */
export interface ChangedSettings {
  reactionsEnabled?: boolean;
  expiresAt?: Date;
}

export class WishSettingsService {
  async updateSettings(
    slug: string,
    access: OwnerAccess,
    { reactionsEnabled, keepFor }: SettingsInput,
  ): Promise<ChangedSettings> {
    const wish = await wishRepository.findWishBySlug(slug);
    assertOwnerAccess(wish, access);
    const changed: ChangedSettings = {};
    let content: Prisma.InputJsonValue | undefined;
    if (reactionsEnabled !== undefined) {
      changed.reactionsEnabled = reactionsEnabled;
      content = {
        ...((wish.content || {}) as Record<string, unknown>),
        reactionsEnabled,
      } as Prisma.InputJsonValue;
    }

    if (!keepFor) {
      if (content !== undefined) await wishRepository.updateContent(wish.id, content);
      return changed;
    }

    // An expired wish cannot come back: its photo and voice may already be gone.
    rejectIfExpired(wish);
    const now = new Date();
    const expiresAt = resolveExpiresAt(keepFor, now.getTime());
    const data = { expiresAt, ...(content !== undefined ? { content } : {}) };
    const lastChance = new Date(now.getTime() + LAST_CHANCE_MS);
    if (!(await wishRepository.updateIfActive(wish.id, data, lastChance))) {
      throw new ApiError(410, "EXPIRED", "This wish has expired.");
    }
    return { ...changed, expiresAt };
  }
}

export const wishSettingsService = new WishSettingsService();
