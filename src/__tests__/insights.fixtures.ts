import { env } from "../config/env.js";
import { insightsRepository, type EventRow } from "../repositories/insights.repository.js";

export const KEY = "test-events-key";
export const VISIT_ID = "3f0c8a52-1d5e-4b8a-9c1e-2a7d4e6f8b10";
export const VISITOR_ID = "7b2d9c14-6a3f-4e21-8d57-0c9b1a2e3f44";
export const EVENT_ID = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d";

export function recordingOn(): void {
  env.EVENTS_KEY = KEY;
  env.INSIGHTS_SECRET = "test-insights-secret";
}

export function batch(
  events: unknown[] = [],
  visit: Record<string, unknown> = {},
): { visit: Record<string, unknown>; events: unknown[] } {
  return {
    visit: { id: VISIT_ID, visitorId: VISITOR_ID, source: "direct", landing: "home", ...visit },
    events,
  };
}

export function event(
  name: string,
  props: Record<string, unknown> = {},
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return { id: EVENT_ID, name, at: new Date().toISOString(), props, ...extra };
}

type Repo = typeof insightsRepository;

/** Replaces every insights repository method and records what would have been written. */
export function mockInsightsRepository(): {
  visits: Parameters<Repo["saveVisit"]>[0][];
  events: EventRow[];
  restore: () => void;
} {
  const original = {
    saveVisit: insightsRepository.saveVisit,
    saveEvents: insightsRepository.saveEvents,
    insertEvent: insightsRepository.insertEvent,
    deleteOlderThan: insightsRepository.deleteOlderThan,
  };
  const visits: Parameters<Repo["saveVisit"]>[0][] = [];
  const events: EventRow[] = [];
  insightsRepository.saveVisit = async (visit) => {
    visits.push(visit);
  };
  insightsRepository.saveEvents = async (_visitId, rows) => {
    events.push(...rows);
  };
  insightsRepository.insertEvent = async (row) => {
    events.push(row);
  };
  return { visits, events, restore: () => void Object.assign(insightsRepository, original) };
}
