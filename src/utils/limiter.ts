/** Thrown when a limiter's queue has no room left. */
export class QueueFullError extends Error {
  constructor() {
    super("The queue is full.");
    this.name = "QueueFullError";
  }
}

export type Limiter = <T>(job: () => Promise<T>) => Promise<T>;

/** Runs at most `maxRunning` jobs at once; up to `maxQueued` more wait their turn. */
export function createLimiter(maxRunning: number, maxQueued: number): Limiter {
  let running = 0;
  const waiting: (() => void)[] = [];

  return async <T>(job: () => Promise<T>): Promise<T> => {
    if (running < maxRunning) {
      running += 1;
    } else {
      if (waiting.length >= maxQueued) throw new QueueFullError();
      // The finishing job hands its slot over, so `running` does not change.
      await new Promise<void>((resolve) => waiting.push(resolve));
    }
    try {
      return await job();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else running -= 1;
    }
  };
}
