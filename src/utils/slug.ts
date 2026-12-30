import { CUSTOM_OCCASION_ID } from "../config/catalog.js";

const MAX_NAME_LENGTH = 20;

function customPrefix(theme: unknown): string {
  const name =
    typeof theme === "object" && theme !== null && "occasionName" in theme
      ? theme.occasionName
      : null;
  if (typeof name !== "string") return CUSTOM_OCCASION_ID;
  // NFKD splits accents from their letters, so the filter drops only the accent.
  const clean = name
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, MAX_NAME_LENGTH);
  return /[a-z]/.test(clean) ? clean : CUSTOM_OCCASION_ID;
}

/** Readable start of a wish link: the occasion id, or the typed name for custom wishes. */
export function slugPrefix(occasion: string, content: Record<string, unknown>): string {
  if (occasion === CUSTOM_OCCASION_ID) return customPrefix(content["theme"]);
  return occasion.toLowerCase().replace(/[^a-z0-9]/g, "") || "wish";
}
