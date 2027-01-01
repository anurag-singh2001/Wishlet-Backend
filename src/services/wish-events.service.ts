import { CUSTOM_OCCASION_ID, CUSTOM_TEMPLATE_ID, OCCASIONS, TEMPLATES } from "../config/catalog.js";
import { insightsRepository } from "../repositories/insights.repository.js";
import { MAX_QUEUED_JOBS, MAX_RECORDING_JOBS } from "../config/insights.js";
import { isRecordingOn, wishKeyFor } from "../utils/insights-keys.js";
import { createLimiter } from "../utils/limiter.js";

// Separate from the site's batches, so those cannot block these.
const limitRecording = createLimiter(MAX_RECORDING_JOBS, MAX_QUEUED_JOBS);

interface RecordedWish {
  slug: string;
  templateId: string;
  occasion: string;
}

export type WishEventName = "wish_created" | "wish_opened" | "wish_reacted";

// Create accepts ids the catalog does not know, so only known ones are stored.
function knownIds(wish: RecordedWish): { occasion: string | null; templateId: string | null } {
  const templateId = TEMPLATES.find((t) => t.id === wish.templateId)?.id ?? null;
  const occasion =
    templateId === CUSTOM_TEMPLATE_ID
      ? CUSTOM_OCCASION_ID
      : (OCCASIONS.find((o) => o.id === wish.occasion)?.id ?? null);
  return { occasion, templateId };
}

// The error message can repeat query values, so only its kind is logged.
function logFailure(name: WishEventName, error: unknown): void {
  const { name: kind, code } = (error ?? {}) as { name?: string; code?: string };
  console.error(`Recording ${name} failed`, kind ?? "Error", code ?? "");
}

export class WishEventsService {
  /** Fire and forget: never delays or fails the action being recorded. */
  record(
    name: WishEventName,
    wish: RecordedWish,
    visitId: string | undefined,
    props: Record<string, string | boolean> = {},
  ): void {
    if (!isRecordingOn()) return;
    // A full queue rejects with QueueFullError: the event is dropped and logged.
    void limitRecording(async () =>
      insightsRepository.insertEvent({
        name,
        visitId: visitId ?? null,
        ...knownIds(wish),
        wishKey: wishKeyFor(wish.slug),
        props,
      }),
    ).catch((error: unknown) => logFailure(name, error));
  }
}

export const wishEventsService = new WishEventsService();
