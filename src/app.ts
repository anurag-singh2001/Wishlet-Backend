import Fastify from "fastify";
import cors from "@fastify/cors";
import multipart from "@fastify/multipart";
import rateLimit from "@fastify/rate-limit";
import { env } from "./config/env.js";
import { healthRoutes } from "./routes/health.routes.js";
import { wishRoutes } from "./routes/wish.routes.js";
import { templateRoutes } from "./routes/template.routes.js";
import { authRoutes } from "./routes/auth.routes.js";
import { adminRoutes } from "./routes/admin.routes.js";
import { adminInsightsRoutes } from "./routes/admin-insights.routes.js";
import { configRoutes } from "./routes/config.routes.js";
import { registerAuth } from "./plugins/auth.js";
import { uploadRoutes } from "./routes/upload.routes.js";
import { insightsRoutes } from "./routes/insights.routes.js";
import { isRecordingOn } from "./utils/insights-keys.js";
import { ApiError, setupErrorHandler } from "./plugins/error-handler.js";

export async function buildApp() {
  const app = Fastify({
    logger: {
      level: env.NODE_ENV === "production" ? "info" : "debug",
    },
    trustProxy: true, // real client IPs behind Render/Railway proxies
    bodyLimit: 1024 * 1024, // 1MB JSON limit; photos go direct to Cloudinary (multipart has its own limit)
  });

  // --- Setup Error Handler ---
  setupErrorHandler(app);
  if (!isRecordingOn()) {
    app.log.warn("EVENTS_KEY or INSIGHTS_SECRET is not set; visits and events are not recorded.");
  }
  await registerAuth(app);

  await app.register(rateLimit, {
    global: true,
    max: 100,
    timeWindow: "1 minute",
    errorResponseBuilder: () =>
      new ApiError(
        429,
        "RATE_LIMITED",
        "Too many requests. Please slow down and try again shortly.",
      ),
  });

  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin) return cb(null, true);
      if (env.CORS_ORIGIN === "*") return cb(null, true);

      const allowedOrigins = env.CORS_ORIGIN.split(",")
        .map((o) => o.trim().replace(/\/+$/, ""))
        .filter(Boolean);

      const cleanOrigin = origin.replace(/\/+$/, "");

      if (allowedOrigins.includes(cleanOrigin) || allowedOrigins.includes("*")) {
        return cb(null, true);
      }

      if (env.CORS_PREVIEW_SUFFIX && cleanOrigin.endsWith(env.CORS_PREVIEW_SUFFIX)) {
        return cb(null, true);
      }

      cb(new Error(`Not allowed by CORS: ${origin}`), false);
    },
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "X-Requested-With",
      "Accept",
      "X-Delete-Token",
    ],
    credentials: true,
  });
  await app.register(multipart, {
    limits: {
      fileSize: 10 * 1024 * 1024, // 10MB file size limit
    },
  });

  // --- Routes ---
  await app.register(healthRoutes, { prefix: "/" });
  await app.register(wishRoutes, { prefix: "/api/v1/wishes" });
  await app.register(templateRoutes, { prefix: "/api/v1/templates" });
  await app.register(uploadRoutes, { prefix: "/api/v1/uploads" });
  await app.register(configRoutes, { prefix: "/api/v1/config" });
  await app.register(adminRoutes, { prefix: "/api/v1/admin" });
  await app.register(adminInsightsRoutes, { prefix: "/api/v1/admin/insights" });
  await app.register(authRoutes, { prefix: "/api/v1" });
  await app.register(insightsRoutes, { prefix: "/api/v1/events" });

  return app;
}
