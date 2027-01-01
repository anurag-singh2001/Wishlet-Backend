import type { FastifyInstance } from "fastify";
import { adminInsightsController as c } from "../controllers/admin-insights.controller.js";

export async function adminInsightsRoutes(app: FastifyInstance): Promise<void> {
  app.get("/overview", c.overview);
  app.get("/sources", c.sources);
  app.get("/likes", c.likes);
  app.get("/journey", c.journey);
  app.get("/festivals", c.festivals);
}
