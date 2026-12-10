/** Transient provider trouble (rate limit, overload, timeout) that may clear on its own. */
export class AiUnavailableError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    /** Server-suggested wait before retrying, in ms. */
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = 'AiUnavailableError';
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Retries `fn` on AiUnavailableError with exponential backoff and jitter (honours the
 * provider's Retry-After, capped). Other errors are thrown at once. The job queue adds
 * its own, slower retries on top, so this only smooths over short bursts.
 */
export async function withBackoff<T>(fn: () => Promise<T>, opts: { attempts?: number; baseMs?: number; maxMs?: number } = {}): Promise<T> {
  const attempts = opts.attempts ?? 3;
  const base = opts.baseMs ?? 1_000;
  const max = opts.maxMs ?? 20_000;
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (err) {
      if (!(err instanceof AiUnavailableError) || i >= attempts) throw err;
      const backoff = base * 2 ** (i - 1) * (0.75 + Math.random() * 0.5);
      await sleep(Math.min(max, Math.max(err.retryAfterMs ?? 0, backoff)));
    }
  }
}
