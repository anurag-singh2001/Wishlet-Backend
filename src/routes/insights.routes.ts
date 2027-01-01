import type { FastifyInstance, FastifyRequest } from "fastify";
import { insightsController } from "../controllers/insights.controller.js";
import { ApiError } from "../plugins/error-handler.js";
import { isRecordingOn, isValidEventsKey } from "../utils/insights-keys.js";

const hasKey = (request: FastifyRequest): boolean =>
  isValidEventsKey(request.headers["x-events-key"]);

export async function insightsRoutes(app: FastifyInstance): Promise<void> {
  app.post(
    "/",
    {
      bodyLimit: 64 * 1024,
      // Every visitor arrives through the site's servers, so calls with the key are not limited.
      config: { rateLimit: { max: 100, timeWindow: "1 minute", allowList: hasKey } },
      // preParsing runs after the limiter, so wrong keys are still counted against it.
      preParsing: async (request) => {
        if (!isRecordingOn()) {
          throw new ApiError(503, "RECORDING_OFF", "Recording is turned off.");
        }
        if (!hasKey(request)) throw new ApiError(401, "UNAUTHORIZED", "Invalid events key.");
      },
    },
    insightsController.record,
  );
}
