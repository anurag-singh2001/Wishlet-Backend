import { AnswerCache } from "../utils/answer-cache.js";
import type { DateRange } from "../utils/india-date.js";
import { festivalsReport, type FestivalsReport } from "./report-festivals.js";
import { journeyReport, type JourneyReport } from "./report-journey.js";
import { likesReport, type LikesReport } from "./report-likes.js";
import { overviewReport, type OverviewReport } from "./report-overview.js";
import { sourcesReport, type SourcesReport } from "./report-sources.js";
import { siteConfigService } from "./site-config.service.js";

const CACHE_MS = 5 * 60_000;
const CACHE_ENTRIES = 100;

export class AdminInsightsService {
  private cache = new AnswerCache(CACHE_MS, CACHE_ENTRIES);

  private cached<T>(call: string, { from, to }: DateRange, load: () => Promise<T>): Promise<T> {
    return this.cache.get(`${call}:${from}:${to}`, load);
  }

  overview(range: DateRange): Promise<OverviewReport> {
    return this.cached("overview", range, () => overviewReport(range));
  }

  sources(range: DateRange): Promise<SourcesReport> {
    return this.cached("sources", range, () => sourcesReport(range));
  }

  likes(range: DateRange): Promise<LikesReport> {
    return this.cached("likes", range, () => likesReport(range));
  }

  journey(range: DateRange): Promise<JourneyReport> {
    return this.cached("journey", range, () => journeyReport(range));
  }

  /** The festivals' dates are part of the key, so editing them shows at once. */
  async festivals(range: DateRange, now = new Date()): Promise<FestivalsReport> {
    const { occasions } = await siteConfigService.getAdminCatalog(now);
    const festivals = occasions.filter((o) => o.kind === "festival");
    const settings = JSON.stringify(
      festivals.map((f) => [f.id, f.label, f.startsAt, f.endsAt, f.status]),
    );
    return this.cached(`festivals:${settings}`, range, () => festivalsReport(range, festivals));
  }

  clearCache(): void {
    this.cache.clear();
  }
}

export const adminInsightsService = new AdminInsightsService();
