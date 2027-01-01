import type { FastifyReply, FastifyRequest } from "fastify";
import { RangeQuerySchema } from "../schemas/admin-insights.schema.js";
import { requireAdmin } from "../services/admin-auth.service.js";
import { adminInsightsService } from "../services/admin-insights.service.js";
import type { DateRange } from "../utils/india-date.js";

type Report = (range: DateRange) => Promise<object>;

/** Admin check, then the dates, then the report. */
const answer =
  (report: Report) =>
  async (request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> => {
    await requireAdmin(request);
    return reply.send(await report(RangeQuerySchema.parse(request.query)));
  };

export const adminInsightsController = {
  overview: answer((range) => adminInsightsService.overview(range)),
  sources: answer((range) => adminInsightsService.sources(range)),
  likes: answer((range) => adminInsightsService.likes(range)),
  journey: answer((range) => adminInsightsService.journey(range)),
  festivals: answer((range) => adminInsightsService.festivals(range)),
};
