import { ApiError } from "../plugins/error-handler.js";
import { isValidDeleteToken } from "./delete-token.js";

/** Proof of ownership: the creator's delete token and/or the signed-in owner's user id. */
export interface OwnerAccess {
  deleteToken?: string;
  userId?: string;
}

/** 404 for a missing wish, 403 unless the token or the session proves ownership. */
export function assertOwnerAccess<
  T extends { deleteTokenHash: string | null; ownerId: string | null },
>(wish: T | null, access: OwnerAccess): asserts wish is T {
  if (!wish) {
    throw new ApiError(404, "NOT_FOUND", "Wish not found");
  }
  const byToken =
    access.deleteToken !== undefined &&
    isValidDeleteToken(access.deleteToken, wish.deleteTokenHash);
  const byOwner = !!access.userId && wish.ownerId === access.userId;
  if (!byToken && !byOwner) {
    throw new ApiError(403, "FORBIDDEN", "Invalid delete token");
  }
}
