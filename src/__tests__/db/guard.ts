// Must run before anything imports Prisma or dotenv, so keep this file's imports free of both.
import { isThrowawayDatabase } from "./throwaway.js";

if (!isThrowawayDatabase(process.env)) {
  console.error("Database tests run only in CI, against a local database named `test`.");
  process.exit(1);
}

// Set values win over .env.
process.env["DIRECT_URL"] = process.env["DATABASE_URL"];
process.env["EVENTS_KEY"] = "test-events-key";
process.env["INSIGHTS_SECRET"] = "test-insights-secret";
process.env["CLOUDINARY_CLOUD_NAME"] = "";
process.env["CLOUDINARY_API_KEY"] = "";
process.env["CLOUDINARY_API_SECRET"] = "";
