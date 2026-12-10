import { Types } from 'mongoose';
import { env } from '../../config/env';
import { AiUsageModel } from '../../modules/ai/aiUsage.model';
import { UserModel } from '../../modules/users/user.model';

/**
 * Daily AI limits, counted from AIUsageLog (every text-model call, success or not, is a
 * row there). Per-user limits reset at midnight in the user's time zone; the global cap
 * resets at midnight UTC. Cached results (unchanged items) make no call and cost nothing.
 */
export type LimitedFeature = 'enrich' | 'chat';

export interface Quota {
  allowed: boolean;
  used: number;
  /** 0 = unlimited. */
  limit: number;
  /** When the user's count resets. */
  resetsAt: Date;
  /** Which limit was hit, if any. */
  reason?: 'user' | 'global';
  /** When the blocking limit resets (the global cap resets at UTC midnight). */
  retryAt?: Date;
}

const userLimit = (feature: LimitedFeature) => (feature === 'enrich' ? env.AI_DAILY_ENRICH_LIMIT : env.AI_DAILY_ASK_LIMIT);

function validZone(tz: string | undefined | null): string {
  if (!tz) return 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return tz;
  } catch {
    return 'UTC';
  }
}

/** Offset of `tz` from UTC at instant `t`, in ms (positive east of Greenwich). */
function zoneOffset(t: number, tz: string): number {
  const p: Record<string, number> = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })
      .formatToParts(new Date(t))
      .map((x) => [x.type, Number(x.value)]),
  );
  const n = (k: string) => p[k] ?? 0;
  return Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'), n('second')) - Math.floor(t / 1000) * 1000;
}

/** Start of the local day containing `now` in `tz`, and the start of the next one. Handles DST. */
export function localDay(now: Date, tz: string): { start: Date; end: Date } {
  const zone = validZone(tz);
  const t = now.getTime();
  const local = new Date(t + zoneOffset(t, zone));
  const midnight = (y: number, m: number, d: number) => {
    const guess = Date.UTC(y, m, d);
    // Two passes settle the offset even when midnight falls next to a DST change.
    let utc = guess - zoneOffset(guess, zone);
    utc = guess - zoneOffset(utc, zone);
    return new Date(utc);
  };
  const [y, m, d] = [local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()];
  return { start: midnight(y, m, d), end: midnight(y, m, d + 1) };
}

async function userZone(userId: string): Promise<string> {
  const user = await UserModel.findById(userId, { 'preferences.timezone': 1 }).lean();
  return validZone(user?.preferences?.timezone);
}

/** How much of today's allowance the user has used, and whether one more call is allowed. */
export async function checkQuota(userId: string, feature: LimitedFeature, now = new Date()): Promise<Quota> {
  const day = localDay(now, await userZone(userId));
  const limit = userLimit(feature);
  const used = await AiUsageModel.countDocuments({ userId: new Types.ObjectId(userId), feature, createdAt: { $gte: day.start } });
  const quota: Quota = { allowed: true, used, limit, resetsAt: day.end };
  if (limit > 0 && used >= limit) return { ...quota, allowed: false, reason: 'user', retryAt: day.end };

  if (env.AI_GLOBAL_DAILY_LIMIT > 0) {
    const utc = localDay(now, 'UTC');
    const all = await AiUsageModel.countDocuments({ feature: { $in: ['enrich', 'chat'] }, createdAt: { $gte: utc.start } });
    if (all >= env.AI_GLOBAL_DAILY_LIMIT) return { ...quota, allowed: false, reason: 'global', retryAt: utc.end };
  }
  return quota;
}

/** For Settings: "AI used today: X of Y". */
export async function usageToday(userId: string, now = new Date()) {
  const [enrich, ask] = await Promise.all([checkQuota(userId, 'enrich', now), checkQuota(userId, 'chat', now)]);
  const view = (q: Quota) => ({ used: q.used, limit: q.limit, blocked: !q.allowed, reason: q.reason ?? null });
  return { summaries: view(enrich), questions: view(ask), resetsAt: enrich.resetsAt };
}
