import type { FastifyReply, FastifyRequest } from "fastify";
import { EventBatchSchema } from "../schemas/insights.schema.js";
import { insightsService } from "../services/insights.service.js";

export class InsightsController {
  async record(request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
    await insightsService.ingest(EventBatchSchema.parse(request.body));
    return reply.status(202).send();
  }
}

export const insightsController = new InsightsController();
