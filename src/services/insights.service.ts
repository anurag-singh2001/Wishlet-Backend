import {
  KEEP_INSIGHTS_DAYS,
  MAX_CLOCK_SKEW_MS,
  MAX_EVENTS_PER_VISIT,
  MAX_QUEUED_JOBS,
  MAX_RECORDING_JOBS,
} from "../config/insights.js";
import { ApiError } from "../plugins/error-handler.js";
import { insightsRepository } from "../repositories/insights.repository.js";
import type { EventBatch } from "../schemas/insights.schema.js";
import { wishKeyFor } from "../utils/insights-keys.js";
import { createLimiter, QueueFullError } from "../utils/limiter.js";

const limitIngest = createLimiter(MAX_RECORDING_JOBS, MAX_QUEUED_JOBS);

function eventTime(at: string, now: Date): Date {
  const time = new Date(at);
  return Math.abs(time.getTime() - now.getTime()) > MAX_CLOCK_SKEW_MS ? now : time;
}

export class InsightsService {
  /** Stores one batch from the site. 503 BUSY when too many are already waiting. */
  async ingest(batch: EventBatch, now = new Date()): Promise<void> {
    try {
      await limitIngest(() => this.store(batch, now));
    } catch (error) {
      if (!(error instanceof QueueFullError)) throw error;
      throw new ApiError(503, "BUSY", "Too busy to record right now. Please try again.");
    }
  }

  private async store({ visit, events }: EventBatch, now: Date): Promise<void> {
    const { slug, ...fields } = visit;
    const rows = events.map((event) => {
      const { occasion, templateId, ...props } = event.props as Record<string, string>;
      return {
        id: event.id,
        visitId: visit.id,
        name: event.name,
        at: eventTime(event.at, now),
        occasion: occasion ?? null,
        templateId: templateId ?? null,
        props,
      };
    });
    const startedAt = new Date(Math.min(now.getTime(), ...rows.map((r) => r.at.getTime())));
    await insightsRepository.saveVisit({
      ...fields,
      startedAt,
      wishKey: slug ? wishKeyFor(slug) : null,
    });
    if (rows.length > 0) {
      await insightsRepository.saveEvents(visit.id, rows, MAX_EVENTS_PER_VISIT);
    }
  }

  async purgeOld(now = new Date()): Promise<{ visits: number; events: number }> {
    const cutoff = new Date(now.getTime() - KEEP_INSIGHTS_DAYS * 86_400_000);
    return insightsRepository.deleteOlderThan(cutoff);
  }
}

export const insightsService = new InsightsService();
