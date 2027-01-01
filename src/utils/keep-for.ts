import { env } from "../config/env.js";
import { ApiError } from "../plugins/error-handler.js";
import type { KeepFor } from "../schemas/keep-for.schema.js";

const HOUR = 3600_000;
const DAY = 24 * HOUR;

/** When a wish ends, counted from `now` on the server. Without a choice: WISH_TTL_HOURS. */
export function resolveExpiresAt(keepFor: KeepFor | undefined, now: number): Date {
  if (!keepFor) return new Date(now + env.WISH_TTL_HOURS * HOUR);
  if (keepFor.days !== undefined) return new Date(now + keepFor.days * DAY);
  const until = keepFor.until.getTime();
  // The extra day covers "the end of that day" in any time zone.
  if (until < now + HOUR || until > now + env.MAX_WISH_DAYS * DAY + DAY) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      `keepFor.until must be at least 1 hour and at most ${env.MAX_WISH_DAYS} days ahead.`,
    );
  }
  return keepFor.until;
}
