// Loaded before every test file (see the "test" script). dotenv and Prisma never override values
// that are already set, so tests cannot reach the database or media account named in .env.
process.env["DATABASE_URL"] = "postgresql://test:test@127.0.0.1:1/test";
process.env["DIRECT_URL"] = process.env["DATABASE_URL"];
process.env["CLOUDINARY_CLOUD_NAME"] = "";
process.env["CLOUDINARY_API_KEY"] = "";
process.env["CLOUDINARY_API_SECRET"] = "";
// Recording is off unless a test turns it on.
process.env["EVENTS_KEY"] = "";
process.env["INSIGHTS_SECRET"] = "";
