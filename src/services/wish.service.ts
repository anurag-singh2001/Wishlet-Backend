import { wishRepository } from "../repositories/wish.repository.js";
import { storageService } from "./storage.service.js";
import { mediaService } from "./media.service.js";
import { areReactionsEnabled, reactionService } from "./reaction.service.js";
import { rejectIfExpired } from "../utils/expiry.js";
import type { CreateWishInput } from "../schemas/wish.schema.js";
import { ApiError } from "../plugins/error-handler.js";
import { Prisma } from "@prisma/client";
import crypto from "node:crypto";
import { hashDeleteToken } from "../utils/delete-token.js";
import { resolveExpiresAt } from "../utils/keep-for.js";
import { assertOwnerAccess, type OwnerAccess } from "../utils/owner-access.js";
import { slugPrefix } from "../utils/slug.js";
import { wishEventsService } from "./wish-events.service.js";

export class WishService {
  async createWish(data: CreateWishInput, ownerId?: string, visitId?: string) {
    const MAX_RETRIES = 3;
    const expiresAt = resolveExpiresAt(data.keepFor, Date.now());

    const { content, photoUrl, photoPublicId } = await mediaService.sanitize(
      (data.content || {}) as Record<string, unknown>,
    );

    // Returned once to the creator; only its hash is stored.
    const deleteToken = crypto.randomBytes(24).toString("base64url");
    const deleteTokenHash = hashDeleteToken(deleteToken);

    for (let i = 0; i < MAX_RETRIES; i++) {
      const randomId = crypto.randomBytes(4).toString("hex");
      const slug = `${slugPrefix(data.occasion, content)}-${randomId}`;

      try {
        const created = await wishRepository.createWish({
          templateId: data.templateId,
          occasion: data.occasion,
          photoUrl,
          photoPublicId,
          deleteTokenHash,
          ...(ownerId ? { owner: { connect: { id: ownerId } } } : {}),
          expiresAt,
          content: content as Prisma.InputJsonValue,
          slug,
        });

        wishEventsService.record("wish_created", created, visitId, {
          hasPhoto: Boolean(photoUrl),
          hasVoice: Boolean(content["voiceUrl"]),
          audience: content["audience"] === "group" ? "group" : "one",
        });
        void this.purgeExpired().catch((err: unknown) => console.error("purgeExpired failed", err));
        return { ...created, deleteToken };
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          if (i === MAX_RETRIES - 1) {
            throw new ApiError(
              500,
              "SLUG_GENERATION_FAILED",
              "Failed to generate a unique URL. Please try again.",
            );
          }
          continue;
        }
        throw error;
      }
    }
    throw new ApiError(500, "SLUG_GENERATION_FAILED", "Failed to generate a unique URL.");
  }

  async getWishBySlug(slug: string) {
    const wish = await wishRepository.findWishBySlug(slug);
    if (!wish) {
      throw new ApiError(404, "NOT_FOUND", "Wish not found");
    }
    rejectIfExpired(wish);
    return wish;
  }

  /** Destroys a wish's photo and voice assets unless a wish outside `excludeIds` still uses them. */
  private async destroyMedia(
    wish: { id: string; photoPublicId: string | null; content: unknown },
    excludeIds: string[],
  ): Promise<void> {
    const content = (wish.content || {}) as Record<string, unknown>;
    const photoId =
      wish.photoPublicId ||
      (typeof content["photoPublicId"] === "string" ? content["photoPublicId"] : null);
    const voiceId = typeof content["voicePublicId"] === "string" ? content["voicePublicId"] : null;
    const assets: [string | null, "image" | "video"][] = [
      [photoId, "image"],
      [voiceId, "video"],
    ];
    for (const [publicId, type] of assets) {
      if (!publicId) continue;
      try {
        if ((await wishRepository.countOtherReferences(publicId, excludeIds)) > 0) continue;
        await storageService.deleteMedia(publicId, type);
      } catch (err) {
        console.error("Failed to delete wish media", publicId, err);
      }
    }
  }

  /** Deletes all expired wishes and their media (best-effort). Returns the number removed. */
  async purgeExpired(): Promise<number> {
    const cutoff = new Date();
    const expired = await wishRepository.findExpired(cutoff);
    const expiredIds = expired.map((w) => w.id);
    for (const wish of expired) {
      await this.destroyMedia(wish, expiredIds);
    }
    return wishRepository.deleteExpired(cutoff);
  }

  async recordView(slug: string, visitId?: string): Promise<number> {
    const wish = await wishRepository.findWishBySlug(slug);
    if (!wish) {
      throw new ApiError(404, "NOT_FOUND", "Wish not found");
    }
    rejectIfExpired(wish);
    const viewCount = await wishRepository.incrementViewCount(slug);
    if (viewCount === null) {
      throw new ApiError(404, "NOT_FOUND", "Wish not found");
    }
    wishEventsService.record("wish_opened", wish, visitId);
    return viewCount;
  }

  async getWishStats(slug: string, access: OwnerAccess) {
    const wish = await wishRepository.findWishBySlug(slug);
    assertOwnerAccess(wish, access);
    return {
      viewCount: wish.viewCount,
      createdAt: wish.createdAt,
      expiresAt: wish.expiresAt,
      reactions: await reactionService.getCounts(wish.id),
      reactionsEnabled: areReactionsEnabled(wish.content),
    };
  }

  async deleteWish(id: string, access: OwnerAccess) {
    const wish =
      (await wishRepository.findWishById(id)) || (await wishRepository.findWishBySlug(id));
    assertOwnerAccess(wish, access);
    await this.destroyMedia(wish, [wish.id]);
    return wishRepository.deleteWish(wish.id);
  }

  /** Admin delete: no token/owner check, same media cleanup. 404 if missing. */
  async adminDelete(id: string) {
    const wish = await wishRepository.findWishById(id);
    if (!wish) throw new ApiError(404, "NOT_FOUND", "Wish not found");
    await this.destroyMedia(wish, [wish.id]);
    return wishRepository.deleteWish(wish.id);
  }
}

export const wishService = new WishService();
