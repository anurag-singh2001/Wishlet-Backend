import { test } from "node:test";
import assert from "node:assert";
import { AnswerCache } from "../utils/answer-cache.js";

test("shares one load, keeps it for a while, then loads again", async () => {
  let now = 0;
  let loads = 0;
  const cache = new AnswerCache(1000, 10, () => now);
  const load = async (): Promise<number> => ++loads;
  assert.deepStrictEqual(await Promise.all([cache.get("a", load), cache.get("a", load)]), [1, 1]);
  now = 999;
  assert.strictEqual(await cache.get("a", load), 1);
  now = 1000;
  assert.strictEqual(await cache.get("a", load), 2);
});

test("never keeps a failure", async () => {
  const cache = new AnswerCache(1000, 10);
  const fail = (): Promise<string> => Promise.reject(new Error("down"));
  await assert.rejects(cache.get("a", fail), /down/);
  assert.strictEqual(cache.size, 0);
  assert.strictEqual(await cache.get("a", async () => "ok"), "ok");
});

test("drops the oldest answer when full", async () => {
  const cache = new AnswerCache(1000, 2);
  let loads = 0;
  const load = async (): Promise<number> => ++loads;
  for (const key of ["a", "b", "c"]) await cache.get(key, load);
  assert.strictEqual(cache.size, 2);
  assert.strictEqual(await cache.get("c", load), 3);
  assert.strictEqual(await cache.get("a", load), 4);
});
