export const MAX_EVENTS_PER_CALL = 20;
export const MAX_EVENTS_PER_VISIT = 200;
export const KEEP_INSIGHTS_DAYS = 400;
// Counting may use only a little of the Prisma pool; wishes need the rest.
export const MAX_RECORDING_JOBS = 2;
export const MAX_QUEUED_JOBS = 200;
export const MAX_CLOCK_SKEW_MS = 10 * 60 * 1000;

export const SHARE_METHODS = ["native", "whatsapp", "copy", "story", "qr"] as const;
export const PROBLEM_KINDS = [
  "photo_upload",
  "mic_blocked",
  "create_failed",
  "opened_expired",
] as const;
export const KEEP_CHOICES = ["1", "7", "30", "date"] as const;
export const LOOK_NAMES = [
  "mood",
  "palette",
  "hue",
  "strength",
  "dark",
  "heading",
  "font",
  "titleSize",
  "align",
  "closing",
  "pattern",
  "photoShape",
  "sticker",
  "stickerSize",
  "stickerPlace",
  "effect",
  "amount",
  "opening",
] as const;
export const LANDINGS = ["home", "wish", "build", "app", "other"] as const;
export const DEVICES = ["android", "iphone", "desktop", "other"] as const;
