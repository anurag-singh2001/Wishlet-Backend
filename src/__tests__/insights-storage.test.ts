import { test, describe } from "node:test";
import assert from "node:assert";
import { readFileSync } from "node:fs";
import path from "node:path";
import { insightsRepository } from "../repositories/insights.repository.js";
import { wishRepository } from "../repositories/wish.repository.js";
import { insightsService } from "../services/insights.service.js";
import { wishService } from "../services/wish.service.js";
import { eventsToInsert } from "../utils/event-limit.js";
import { isThrowawayDatabase } from "./db/throwaway.js";

describe("Insights storage", () => {
  const rows = (...ids: string[]): { id: string }[] => ids.map((id) => ({ id }));

  test("skips repeated ids and stops at the visit limit", () => {
    assert.deepStrictEqual(
      eventsToInsert(rows("a", "a", "b", "c", "d"), new Set(["b"]), 198, 200),
      rows("a", "c"),
    );
    assert.deepStrictEqual(eventsToInsert(rows("a"), new Set(), 200, 200), []);
    assert.deepStrictEqual(eventsToInsert(rows("a"), new Set(), 250, 200), []);
  });

  test("deletes visits and events older than 400 days", async () => {
    const original = insightsRepository.deleteOlderThan;
    let cutoff: Date | null = null;
    insightsRepository.deleteOlderThan = async (date) => {
      cutoff = date;
      return { visits: 1, events: 2 };
    };
    try {
      const now = new Date("2027-01-01T00:00:00Z");
      assert.deepStrictEqual(await insightsService.purgeOld(now), { visits: 1, events: 2 });
      assert.deepStrictEqual(cutoff, new Date("2025-11-27T00:00:00Z"));
    } finally {
      insightsRepository.deleteOlderThan = original;
    }
  });

  test("purging expired wishes leaves visits and events alone", async () => {
    const original = insightsRepository.deleteOlderThan;
    const { findExpired, deleteExpired } = wishRepository;
    insightsRepository.deleteOlderThan = async () => {
      throw new Error("must not be called");
    };
    wishRepository.findExpired = async () => [{ id: "w", photoPublicId: null, content: {} }];
    wishRepository.deleteExpired = async () => 1;
    try {
      assert.strictEqual(await wishService.purgeExpired(), 1);
    } finally {
      insightsRepository.deleteOlderThan = original;
      Object.assign(wishRepository, { findExpired, deleteExpired });
    }
  });

  test("the migration only adds tables and indexes, with no foreign keys", () => {
    const file = "prisma/migrations/20270101000000_add_visits_and_events/migration.sql";
    const sql = readFileSync(path.join(__dirname, "../..", file), "utf8");
    const statements = sql
      .replace(/--.*$/gm, "")
      .split(";")
      .map((s) => s.trim())
      .filter(Boolean);
    assert.ok(statements.length > 0);
    for (const statement of statements) assert.match(statement, /^CREATE (TABLE|INDEX) /);
    assert.doesNotMatch(sql, /REFERENCES|FOREIGN KEY/);
  });

  test("database tests only run against the throwaway database in CI", () => {
    const url = "postgresql://test:test@localhost:5432/test";
    assert.ok(isThrowawayDatabase({ CI: "true", DATABASE_URL: url }));
    assert.ok(
      isThrowawayDatabase({ CI: "true", DATABASE_URL: url.replace("localhost", "127.0.0.1") }),
    );
    for (const bad of [
      {},
      { CI: "true" },
      { DATABASE_URL: url },
      { CI: "true", DATABASE_URL: "not a url" },
      { CI: "true", DATABASE_URL: url.replace("localhost", "db.neon.tech") },
      { CI: "true", DATABASE_URL: url.replace(/test$/, "wishlet") },
      { CI: "true", DATABASE_URL: `${url}?host=db.neon.tech` },
    ]) {
      assert.ok(!isThrowawayDatabase(bad));
    }
  });
});
