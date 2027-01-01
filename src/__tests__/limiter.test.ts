import { test, describe } from "node:test";
import assert from "node:assert";
import { createLimiter, QueueFullError } from "../utils/limiter.js";

const tick = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

/** Jobs that stay running until the test finishes or fails them. */
function manualJobs(): {
  started: { finish: () => void; fail: () => void }[];
  job: () => Promise<void>;
} {
  const started: { finish: () => void; fail: () => void }[] = [];
  const job = (): Promise<void> =>
    new Promise<void>((resolve, reject) => {
      started.push({ finish: resolve, fail: () => reject(new Error("boom")) });
    });
  return { started, job };
}

describe("Limiter", () => {
  test("never runs more than the max at once", async () => {
    const limit = createLimiter(2, 10);
    const { started, job } = manualJobs();
    const all = Array.from({ length: 5 }, () => limit(job));
    for (let done = 0; done < 5; done++) {
      await tick();
      assert.strictEqual(started.length, Math.min(done + 2, 5));
      started[done]?.finish();
    }
    await Promise.all(all);
  });

  test("a failed job frees its slot", async () => {
    const limit = createLimiter(1, 10);
    const { started, job } = manualJobs();
    const first = limit(job);
    const second = limit(job);
    await tick();
    started[0]?.fail();
    await assert.rejects(first, /boom/);
    await tick();
    assert.strictEqual(started.length, 2);
    started[1]?.finish();
    await second;
    await limit(async () => {});
  });

  test("refuses a job when the queue is full, then accepts again", async () => {
    const limit = createLimiter(2, 2);
    const { started, job } = manualJobs();
    const all = Array.from({ length: 4 }, () => limit(job));
    await assert.rejects(limit(job), QueueFullError);
    for (let i = 0; i < 4; i++) {
      await tick();
      started[i]?.finish();
    }
    await Promise.all(all);
    assert.strictEqual(started.length, 4);
    await limit(async () => {});
  });
});
