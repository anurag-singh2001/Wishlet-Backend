import crypto from "node:crypto";
import { env } from "../config/env.js";

/** Recording needs both secrets; with either one missing nothing is stored. */
export function isRecordingOn(): boolean {
  return Boolean(env.EVENTS_KEY && env.INSIGHTS_SECRET);
}

const digest = (value: string): Buffer => crypto.createHash("sha256").update(value).digest();

/** Constant-time check of X-Events-Key. Hashing first makes both sides the same length. */
export function isValidEventsKey(given: unknown): boolean {
  if (!isRecordingOn() || typeof given !== "string") return false;
  return crypto.timingSafeEqual(digest(given), digest(env.EVENTS_KEY));
}

/** Identifies one wish without storing its link. */
export function wishKeyFor(slug: string): string {
  return crypto.createHmac("sha256", env.INSIGHTS_SECRET).update(slug).digest("hex");
}
