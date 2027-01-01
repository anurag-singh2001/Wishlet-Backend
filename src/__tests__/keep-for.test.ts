import { test, describe } from "node:test";
import assert from "node:assert";
import { CreateWishSchema, SettingsBodySchema } from "../schemas/wish.schema.js";
import { resolveExpiresAt } from "../utils/keep-for.js";
import { env } from "../config/env.js";
import { ApiError } from "../plugins/error-handler.js";

const HOUR = 3600_000;
const DAY = 24 * HOUR;
const NOW = Date.parse("2027-01-01T12:00:00.000Z");
const MAX = NOW + env.MAX_WISH_DAYS * DAY + DAY;

const body = (extra: Record<string, unknown>) => ({
  templateId: "birthday-minimal",
  occasion: "birthday",
  content: {},
  ...extra,
});
const at = (ms: number) => ({ until: new Date(ms) });
const badRequest = (e: unknown): boolean =>
  e instanceof ApiError && e.statusCode === 400 && e.errorCode === "VALIDATION_ERROR";

describe("keepFor", () => {
  test("MAX_WISH_DAYS defaults to 90", () => {
    assert.strictEqual(env.MAX_WISH_DAYS, 90);
  });

  test("days are counted from the clock given; none keeps WISH_TTL_HOURS", () => {
    for (const days of [1, 7, 30] as const) {
      assert.strictEqual(resolveExpiresAt({ days }, NOW).getTime(), NOW + days * DAY);
    }
    assert.strictEqual(resolveExpiresAt(undefined, NOW).getTime(), NOW + env.WISH_TTL_HOURS * HOUR);
  });

  test("until is accepted from 1 hour to MAX_WISH_DAYS plus 24 hours, edges included", () => {
    for (const ms of [NOW + HOUR, MAX]) {
      assert.strictEqual(resolveExpiresAt(at(ms), NOW).getTime(), ms);
    }
    for (const ms of [NOW - DAY, NOW, NOW + HOUR - 1, MAX + 1]) {
      assert.throws(() => resolveExpiresAt(at(ms), NOW), badRequest);
    }
  });

  test("the schema reads each choice, with any time zone", () => {
    for (const days of [1, 7, 30]) {
      assert.deepStrictEqual(CreateWishSchema.parse(body({ keepFor: { days } })).keepFor, {
        days,
      });
    }
    for (const until of ["2027-01-08T15:20:00Z", "2027-01-08T20:50:00.000+05:30"]) {
      assert.deepStrictEqual(CreateWishSchema.parse(body({ keepFor: { until } })).keepFor, {
        until: new Date("2027-01-08T15:20:00Z"),
      });
    }
    assert.strictEqual(CreateWishSchema.parse(body({})).keepFor, undefined);
  });

  test("the schema refuses anything else with a clear message", () => {
    const until = "2027-01-08T15:20:00Z";
    const bad: unknown[] = [
      null,
      {},
      7,
      "7",
      [],
      { days: 2 },
      { days: 0 },
      { days: "7" },
      { days: null },
      { days: 7, until },
      { days: 7, extra: true },
      { until: null },
      { until: "soon" },
      { until: "2027-01-08" },
      { until: "2027-01-08T15:20:00" },
      { until: "2027-02-30T15:20:00Z" },
      { until: NOW },
    ];
    for (const keepFor of bad) {
      for (const result of [
        CreateWishSchema.safeParse(body({ keepFor })),
        SettingsBodySchema.safeParse({ keepFor }),
      ]) {
        assert.ok(!result.success, JSON.stringify(keepFor));
        assert.match(result.error.issues[0]?.message ?? "", /keepFor/);
      }
    }
  });

  test("keepFor inside content is dropped, for both kinds of wish", () => {
    const content = { message: "hi", keepFor: { days: 30 } };
    const parsed = CreateWishSchema.parse(body({ content }));
    assert.deepStrictEqual(parsed.content, { message: "hi" });
    assert.strictEqual(parsed.keepFor, undefined);
  });

  test("settings need at least one of the two", () => {
    assert.ok(!SettingsBodySchema.safeParse({}).success);
    assert.deepStrictEqual(SettingsBodySchema.parse({ reactionsEnabled: false }), {
      reactionsEnabled: false,
    });
    assert.deepStrictEqual(SettingsBodySchema.parse({ keepFor: { days: 1 } }), {
      keepFor: { days: 1 },
    });
  });
});
