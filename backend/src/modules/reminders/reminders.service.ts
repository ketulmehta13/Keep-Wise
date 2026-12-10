import { ItemModel, toItemDTO, type ItemDTO } from '../items/item.model';
import { UserModel } from '../users/user.model';
import { emailEnabled, escapeHtml, layout, sendEmail, type EmailMessage } from '../../services/email';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { toObjectId } from '../../utils/objectId';

const LIST_LIMIT = 20;
const asDTO = (d: unknown): ItemDTO => toItemDTO(d as Parameters<typeof toItemDTO>[0]);
const hidden = { embedding: 0, embeddingModel: 0, contentHtml: 0, content: 0 } as const;

/** "Remind me" items: the ones due now (oldest first) and the next upcoming ones. */
export async function listReminders(userId: string, now = new Date()): Promise<{ due: ItemDTO[]; upcoming: ItemDTO[] }> {
  const base = { userId: toObjectId(userId), isArchived: false };
  const [due, upcoming] = await Promise.all([
    ItemModel.find({ ...base, remindAt: { $lte: now } }, hidden).sort({ remindAt: 1 }).limit(LIST_LIMIT).lean(),
    ItemModel.find({ ...base, remindAt: { $gt: now } }, hidden).sort({ remindAt: 1 }).limit(LIST_LIMIT).lean(),
  ]);
  return { due: due.map(asDTO), upcoming: upcoming.map(asDTO) };
}

export function remindersEmail(name: string, items: Array<{ id: string; title: string }>): Omit<EmailMessage, 'to'> {
  const first = name.split(' ')[0] || 'there';
  const link = (id: string) => `${env.CLIENT_URL.replace(/\/$/, '')}/app/items/${id}`;
  const subject = items.length === 1 ? `Reminder: ${items[0]!.title}` : `${items.length} saved items you wanted to come back to`;
  return {
    subject,
    text: `Hi ${first},\n\nYou asked KeepWise to remind you about:\n\n${items.map((i) => `- ${i.title}: ${link(i.id)}`).join('\n')}\n`,
    html: layout(
      items.length === 1 ? 'Time to come back to this' : 'Time to come back to these',
      `<p style="line-height:1.6">Hi ${escapeHtml(first)}, you asked to be reminded about:</p>
<ul style="padding-left:20px;line-height:1.8">${items
        .map((i) => `<li><a href="${escapeHtml(link(i.id))}" style="color:#C2410C">${escapeHtml(i.title)}</a></li>`)
        .join('')}</ul>`,
    ),
  };
}

/**
 * Scheduler: emails reminders that have come due, one email per person. Each item is
 * claimed (reminderSentAt) before sending, so several workers never send twice. Without
 * email configured nothing is claimed: reminders still show in the app.
 */
export async function sendDueReminders(now = new Date()): Promise<number> {
  if (!emailEnabled()) return 0;
  const due = await ItemModel.find({ remindAt: { $lte: now }, reminderSentAt: { $exists: false }, isArchived: false }, { userId: 1, title: 1 })
    .sort({ remindAt: 1 })
    .limit(200)
    .lean();
  const byUser = new Map<string, Array<{ id: string; title: string }>>();
  for (const item of due) {
    const claimed = await ItemModel.updateOne({ _id: item._id, reminderSentAt: { $exists: false } }, { $set: { reminderSentAt: now } });
    if (!claimed.modifiedCount) continue;
    const key = String(item.userId);
    byUser.set(key, [...(byUser.get(key) ?? []), { id: String(item._id), title: item.title || 'Untitled' }]);
  }
  let sent = 0;
  for (const [userId, items] of byUser) {
    const user = await UserModel.findById(userId, { name: 1, email: 1, isDisabled: 1 }).lean();
    if (!user || user.isDisabled) continue;
    try {
      if ((await sendEmail({ to: user.email, ...remindersEmail(user.name, items) })).sent) sent += 1;
    } catch (err) {
      logger.error({ err, userId }, 'Reminder email failed');
    }
  }
  return sent;
}
