import { Queue, UnrecoverableError, Worker, type ConnectionOptions } from 'bullmq';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { reportJobFailure } from '../config/sentry';

export { UnrecoverableError };

export const QUEUE_NAME = 'keepwise-items';
export const MAX_ATTEMPTS = 3;
/** Delay before the in-process queue starts a newly queued job (0 in tests). */
const START_DELAY_MS = env.isTest ? 0 : 250;

/** process = fetch/extract content; enrich = Claude analysis + embedding; embed = embedding only. */
export type JobKind = 'process' | 'enrich' | 'embed';

export interface ProcessItemData {
  itemId: string;
  kind?: JobKind;
}

const jobKey = (d: ProcessItemData) => `${d.kind ?? 'process'}-${d.itemId}`;

export interface JobContext {
  attempt: number;
  isFinalAttempt: boolean;
}

export type JobHandler = (data: ProcessItemData, ctx: JobContext) => Promise<void>;

/** Queue counts for the health endpoint. `failed` = jobs that gave up (inline: since start). */
export interface QueueStats {
  waiting: number;
  active: number;
  failed: number;
}

export interface JobQueue {
  readonly driver: 'bullmq' | 'inline';
  stats(): Promise<QueueStats>;
  enqueue(data: ProcessItemData): Promise<void>;
  startWorker(handler: JobHandler): Promise<void>;
  /** Resolves once nothing is queued, running or waiting to retry (inline driver; used by tests). */
  drain(): Promise<void>;
  close(): Promise<void>;
}

/**
 * In-process queue used when Redis isn't configured (local dev, tests, single small
 * instance). Same semantics as the BullMQ setup: bounded concurrency, de-duplication,
 * exponential-backoff retries, unrecoverable errors skip retries. Jobs live in memory;
 * the stuck-item sweep re-queues anything lost on restart.
 */
class InlineQueue implements JobQueue {
  readonly driver = 'inline' as const;
  private pending: Array<{ data: ProcessItemData; attempt: number }> = [];
  private waitingIds = new Set<string>();
  private running = 0;
  private retryTimers = new Set<NodeJS.Timeout>();
  private handler?: JobHandler;
  private idleWaiters: Array<() => void> = [];
  private closed = false;
  private failedCount = 0;

  constructor(
    private readonly concurrency: number,
    private readonly backoffMs: (attempt: number) => number,
  ) {}

  async enqueue(data: ProcessItemData): Promise<void> {
    if (this.closed || this.waitingIds.has(jobKey(data))) return;
    this.waitingIds.add(jobKey(data));
    this.pending.push({ data, attempt: 1 });
    this.schedulePump();
  }

  /**
   * Starts queued work a moment later instead of inside the request that queued it.
   * Processing (HTML parsing, OCR, embeddings) is CPU-heavy; started immediately it
   * blocks the event loop before the HTTP response is written, so a "save" request
   * would wait for the whole page to be processed on a small instance.
   */
  private pumpTimer: NodeJS.Timeout | undefined;
  private schedulePump() {
    if (START_DELAY_MS === 0) return this.pump();
    if (this.pumpTimer) return;
    this.pumpTimer = setTimeout(() => {
      this.pumpTimer = undefined;
      this.pump();
    }, START_DELAY_MS);
  }

  async startWorker(handler: JobHandler): Promise<void> {
    this.handler = handler;
    this.pump();
  }

  async stats(): Promise<QueueStats> {
    return { waiting: this.pending.length + this.retryTimers.size, active: this.running, failed: this.failedCount };
  }

  private pump() {
    while (this.handler && !this.closed && this.running < this.concurrency && this.pending.length) {
      const job = this.pending.shift()!;
      this.waitingIds.delete(jobKey(job.data));
      this.running++;
      void this.run(job).finally(() => {
        this.running--;
        this.pump();
        this.settle();
      });
    }
  }

  private async run(job: { data: ProcessItemData; attempt: number }) {
    try {
      await this.handler!(job.data, { attempt: job.attempt, isFinalAttempt: job.attempt >= MAX_ATTEMPTS });
    } catch (err) {
      if (err instanceof UnrecoverableError || job.attempt >= MAX_ATTEMPTS || this.closed) {
        logger.warn({ itemId: job.data.itemId, attempt: job.attempt, err: (err as Error).message }, 'Item job failed');
        if (!this.closed) {
          this.failedCount++;
          // Expected permanent failures (bad URL, unsupported file) aren't bugs; don't report them.
          if (!(err instanceof UnrecoverableError)) reportJobFailure(job.data, err, job.attempt);
        }
        return;
      }
      const timer = setTimeout(() => {
        this.retryTimers.delete(timer);
        this.pending.push({ data: job.data, attempt: job.attempt + 1 });
        this.pump();
        this.settle();
      }, this.backoffMs(job.attempt));
      timer.unref();
      this.retryTimers.add(timer);
    }
  }

  private settle() {
    if (!this.pending.length && !this.running && !this.retryTimers.size) {
      this.idleWaiters.splice(0).forEach((resolve) => resolve());
    }
  }

  drain(): Promise<void> {
    return new Promise((resolve) => {
      this.idleWaiters.push(resolve);
      this.settle();
    });
  }

  async close(): Promise<void> {
    this.closed = true;
    clearTimeout(this.pumpTimer);
    this.retryTimers.forEach(clearTimeout);
    this.retryTimers.clear();
    this.pending = [];
    this.waitingIds.clear();
    this.settle();
  }
}

/** Parses redis:// or rediss:// (e.g. Upstash) into BullMQ connection options. */
export function connectionFromUrl(url: string): ConnectionOptions {
  const u = new URL(url);
  return {
    host: u.hostname,
    port: Number(u.port || 6379),
    username: u.username ? decodeURIComponent(u.username) : undefined,
    password: u.password ? decodeURIComponent(u.password) : undefined,
    db: u.pathname.length > 1 ? Number(u.pathname.slice(1)) : undefined,
    tls: u.protocol === 'rediss:' ? {} : undefined,
    maxRetriesPerRequest: null, // required by BullMQ workers
  };
}

const ACTIVE_STATES = new Set(['waiting', 'delayed', 'active', 'prioritized', 'waiting-children']);

/** Redis-backed queue for production: survives restarts, can run workers in a separate process. */
class BullQueue implements JobQueue {
  readonly driver = 'bullmq' as const;
  private readonly queue: Queue;
  private worker?: Worker;

  constructor(
    private readonly connection: ConnectionOptions,
    private readonly concurrency: number,
  ) {
    this.queue = new Queue(QUEUE_NAME, {
      connection,
      defaultJobOptions: {
        attempts: MAX_ATTEMPTS,
        backoff: { type: 'exponential', delay: 5_000 },
        removeOnComplete: true,
        removeOnFail: { age: 7 * 24 * 3600, count: 1000 },
      },
    });
  }

  async enqueue(data: ProcessItemData): Promise<void> {
    // One job per item: skip if already queued/running, replace a finished/failed one.
    const jobId = jobKey(data);
    const existing = await this.queue.getJob(jobId);
    if (existing) {
      if (ACTIVE_STATES.has(await existing.getState())) return;
      await existing.remove().catch(() => undefined);
    }
    await this.queue.add(data.kind ?? 'process', data, { jobId });
  }

  async startWorker(handler: JobHandler): Promise<void> {
    this.worker = new Worker<ProcessItemData>(
      QUEUE_NAME,
      (job) =>
        handler(job.data, {
          attempt: job.attemptsMade + 1,
          isFinalAttempt: job.attemptsMade + 1 >= (job.opts.attempts ?? 1),
        }),
      { connection: this.connection, concurrency: this.concurrency },
    );
    this.worker.on('failed', (job, err) => {
      logger.warn({ itemId: job?.data.itemId, attempts: job?.attemptsMade, err: err.message }, 'Item job failed');
      const gaveUp = job && job.attemptsMade >= (job.opts.attempts ?? 1);
      if (job && gaveUp && !(err instanceof UnrecoverableError) && err.name !== 'UnrecoverableError') {
        reportJobFailure(job.data, err, job.attemptsMade);
      }
    });
    this.worker.on('error', (err) => logger.error({ err }, 'Queue worker error'));
  }

  async stats(): Promise<QueueStats> {
    const c = await this.queue.getJobCounts('waiting', 'delayed', 'prioritized', 'active', 'failed');
    return { waiting: (c.waiting ?? 0) + (c.delayed ?? 0) + (c.prioritized ?? 0), active: c.active ?? 0, failed: c.failed ?? 0 };
  }

  async drain(): Promise<void> {
    // Not needed for Redis-backed queues.
  }

  async close(): Promise<void> {
    await this.worker?.close();
    await this.queue.close();
  }
}

let instance: JobQueue | null = null;

export function getQueue(): JobQueue {
  if (!instance) {
    instance =
      env.queueDriver === 'bullmq'
        ? new BullQueue(connectionFromUrl(env.REDIS_URL!), env.WORKER_CONCURRENCY)
        : new InlineQueue(env.WORKER_CONCURRENCY, (attempt) => (env.isTest ? 5 : 5_000 * 2 ** (attempt - 1)));
  }
  return instance;
}

export async function closeQueue(): Promise<void> {
  const q = instance;
  instance = null;
  await q?.close();
}
