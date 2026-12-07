import { ItemModel } from '../items/item.model';
import { UserModel } from '../users/user.model';
import { resurfaceToday } from '../discover/discover.service';
import { pickDue } from '../review/review.service';
import { escapeHtml, sendEmail, type EmailMessage } from '../../services/email';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { toObjectId } from '../../utils/objectId';

const DAY = 86_400_000;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export interface Digest {
  savedCount: number;
  recent: Array<{ id: string; title: string; url: string | null; summary: string | null }>;
  topTags: string[];
  resurface: Array<{ id: string; title: string; url: string | null }>;
  /** A few highlights due for review: read-only here, answering happens in the app. */
  highlights: Array<{ id: string; text: string; itemId: string; itemTitle: string }>;
  unread: number;
  deadLinks: number;
}

/** What happened in the user's library over the last 7 days. */
export async function buildDigest(userId: string, now = Date.now()): Promise<Digest> {
  const uid = toObjectId(userId);
  const since = new Date(now - 7 * DAY);
  const tz = (await UserModel.findById(userId, { 'preferences.timezone': 1 }).lean())?.preferences?.timezone || 'UTC';
  const [recent, savedCount, tags, unread, deadLinks, resurface, highlights] = await Promise.all([
    ItemModel.find({ userId: uid, createdAt: { $gte: since }, isArchived: false }, { title: 1, url: 1, summary: 1, isPrivate: 1 })
      .sort({ createdAt: -1 })
      .limit(5)
      .lean(),
    ItemModel.countDocuments({ userId: uid, createdAt: { $gte: since } }),
    ItemModel.aggregate<{ _id: string; n: number }>([
      { $match: { userId: uid, createdAt: { $gte: since } } },
      { $unwind: '$tags' },
      { $group: { _id: '$tags', n: { $sum: 1 } } },
      { $sort: { n: -1, _id: 1 } },
      { $limit: 5 },
    ]),
    ItemModel.countDocuments({ userId: uid, isRead: false, isArchived: false }),
    ItemModel.countDocuments({ userId: uid, 'linkHealth.status': 'dead' }),
    resurfaceToday(userId, now),
    pickDue(userId, 3, now, tz),
  ]);
  return {
    savedCount,
    // Private notes appear by title only.
    recent: recent.map((i) => ({ id: String(i._id), title: i.title || 'Untitled', url: i.url ?? null, summary: i.isPrivate ? null : (i.summary ?? null) })),
    topTags: tags.map((t) => t._id),
    resurface: resurface.map((i) => ({ id: i.id, title: i.title || 'Untitled', url: i.url })),
    highlights: highlights.map((h) => ({ id: h.id, text: h.text, itemId: h.item.id, itemTitle: h.item.title })),
    unread,
    deadLinks,
  };
}

export function digestEmail(name: string, d: Digest): Omit<EmailMessage, 'to'> {
  const app = env.CLIENT_URL.replace(/\/$/, '');
  const link = (id: string) => `${app}/app/items/${id}`;
  const li = (i: { id: string; title: string; summary?: string | null }) =>
    `<li style="margin:0 0 10px"><a href="${link(i.id)}" style="color:#C2410C;font-weight:600;text-decoration:none">${escapeHtml(i.title)}</a>${
      i.summary ? `<br><span style="color:#5C564E;font-size:14px">${escapeHtml(i.summary)}</span>` : ''
    }</li>`;
  const p = (s: string) => `<p style="margin:0 0 14px;line-height:1.5">${s}</p>`;
  const h2 = (s: string) => `<h2 style="font-family:Georgia,serif;font-size:18px;margin:24px 0 10px">${s}</h2>`;
  const first = escapeHtml(name.split(' ')[0] || name);

  const html = [
    p(`Hi ${first}, here’s your week in KeepWise.`),
    p(
      `You saved <strong>${d.savedCount}</strong> ${d.savedCount === 1 ? 'thing' : 'things'}${
        d.topTags.length ? `, mostly about ${d.topTags.map(escapeHtml).join(', ')}` : ''
      }. ${d.unread} unread in your library.`,
    ),
    d.recent.length ? `${h2('New this week')}<ul style="padding-left:18px;margin:0">${d.recent.map(li).join('')}</ul>` : '',
    d.resurface.length
      ? `${h2('From your library')}<p style="margin:0 0 10px;color:#5C564E">Saved a while ago and still unread:</p><ul style="padding-left:18px;margin:0">${d.resurface.map(li).join('')}</ul>`
      : '',
    d.highlights.length
      ? `${h2('Worth remembering')}${d.highlights
          .map(
            (h) =>
              `<blockquote style="margin:0 0 12px;padding:8px 14px;border-left:3px solid #C2410C;background:#F3EEE6;border-radius:4px">${escapeHtml(
                h.text.length > 400 ? `${h.text.slice(0, 400)}…` : h.text,
              )}<br><a href="${link(h.itemId)}" style="color:#5C564E;font-size:13px;text-decoration:none">— ${escapeHtml(h.itemTitle)}</a></blockquote>`,
          )
          .join('')}${p(`<a href="${app}/app/review" style="color:#C2410C">Review today’s highlights</a>`)}`
      : '',
    d.deadLinks
      ? p(`${d.deadLinks} saved ${d.deadLinks === 1 ? 'link no longer works' : 'links no longer work'} — they’re marked <em>Broken link</em> in <a href="${app}/app" style="color:#C2410C">your library</a>.`)
      : '',
    `<p style="margin:28px 0 0"><a href="${app}/app" style="background:#C2410C;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600">Open KeepWise</a></p>`,
  ].join('');

  const text = [
    `Your week in KeepWise: ${d.savedCount} saved, ${d.unread} unread.`,
    ...d.recent.map((i) => `- ${i.title}: ${link(i.id)}`),
    d.resurface.length ? '\nFrom your library:' : '',
    ...d.resurface.map((i) => `- ${i.title}: ${link(i.id)}`),
    d.highlights.length ? '\nWorth remembering:' : '',
    ...d.highlights.map((h) => `> ${h.text.length > 400 ? `${h.text.slice(0, 400)}…` : h.text}\n  — ${h.itemTitle}`),
    d.highlights.length ? `Review today’s highlights: ${app}/app/review` : '',
    `\nTurn this email off: ${app}/app/settings`,
  ]
    .filter(Boolean)
    .join('\n');

  return {
    subject: d.savedCount ? `Your week: ${d.savedCount} new ${d.savedCount === 1 ? 'save' : 'saves'}` : 'Your KeepWise week',
    text,
    html: `<!doctype html><html><body style="margin:0;background:#FAF7F2;font-family:Inter,Arial,sans-serif;color:#1F1D1A">
<div style="max-width:560px;margin:0 auto;padding:32px 24px">
<p style="font-size:20px;font-weight:800;letter-spacing:-0.5px;margin:0 0 24px">Keep<span style="color:#C2410C">Wise</span></p>
${html}
<p style="color:#8A8278;font-size:12px;margin-top:32px">You get this weekly digest because it’s on in your settings. <a href="${app}/app/settings" style="color:#8A8278">Turn it off</a>.</p>
</div></body></html>`,
  };
}

/** Local weekday (0 = Sunday) and hour for a timezone, falling back to UTC. */
export function localTime(now: number, timeZone: string): { weekday: number; hour: number } {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short', hour: 'numeric', hourCycle: 'h23' }).formatToParts(new Date(now));
    return {
      weekday: WEEKDAYS.indexOf(parts.find((p) => p.type === 'weekday')!.value),
      hour: Number(parts.find((p) => p.type === 'hour')!.value),
    };
  } catch {
    const d = new Date(now);
    return { weekday: d.getUTCDay(), hour: d.getUTCHours() };
  }
}

const notSentRecently = (now: number) => ({
  $or: [{ lastDigestAt: { $exists: false } }, { lastDigestAt: null }, { lastDigestAt: { $lt: new Date(now - 6 * DAY) } }],
});

/**
 * Sends digests that are due: digest on, it's the user's chosen day after 8am local
 * time, and none was sent in the last 6 days. Each user is claimed atomically first so
 * several workers never send twice. Weeks with nothing new or forgotten are skipped.
 */
export async function sendDueDigests(now = Date.now()): Promise<number> {
  const candidates = await UserModel.find(
    { isDisabled: { $ne: true }, 'preferences.digestEnabled': { $ne: false }, ...notSentRecently(now) },
    { name: 1, email: 1, preferences: 1 },
  )
    .limit(500)
    .lean();

  let sent = 0;
  for (const u of candidates) {
    const { weekday, hour } = localTime(now, u.preferences?.timezone ?? 'UTC');
    if (weekday !== (u.preferences?.digestDay ?? 0) || hour < 8) continue;
    const claimed = await UserModel.updateOne({ _id: u._id, ...notSentRecently(now) }, { $set: { lastDigestAt: new Date(now) } });
    if (!claimed.modifiedCount) continue;
    try {
      const digest = await buildDigest(String(u._id), now);
      if (!digest.savedCount && !digest.resurface.length && !digest.highlights.length) continue;
      const result = await sendEmail({ to: u.email, ...digestEmail(u.name, digest) });
      if (result.sent) sent += 1;
    } catch (err) {
      logger.error({ err, userId: String(u._id) }, 'Digest failed');
    }
  }
  return sent;
}
