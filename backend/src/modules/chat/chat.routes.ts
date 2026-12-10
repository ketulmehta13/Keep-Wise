import { Router, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { env } from '../../config/env';
import { ApiError } from '../../utils/ApiError';
import { ItemModel } from '../items/item.model';
import { searchItems } from '../search/search.service';
import type { SearchQuery } from '../search/search.schema';
import { getLlm } from '../../services/ai';
import { markStep } from '../onboarding/onboarding.service';
import { aiEnabledForUser } from '../../services/ai/policy';
import { AiPermanentError, type ChatSource } from '../../services/ai/types';

const MAX_SOURCES = 8;
const SOURCE_CHARS = 8_000;

const chatSchema = z
  .object({
    question: z.string().trim().min(2).max(1000),
    history: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().max(4000) })).max(10).default([]),
  })
  .strict();
type ChatBody = z.infer<typeof chatSchema>;

const chatLimiter = rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false, skip: () => env.isTest });

export const chatRouter = Router();

/**
 * Ask My Library (RAG): hybrid search picks the most relevant saved items, then Claude
 * answers using only those items and cites them.
 */
chatRouter.post('/', requireAuth, chatLimiter, validate({ body: chatSchema }), async (req: Request<Record<string, string>, unknown, ChatBody>, res: Response) => {
  const llm = getLlm();
  if (!llm) throw new ApiError(503, 'Ask My Library needs Claude — add ANTHROPIC_API_KEY on the server.', 'AI_DISABLED');
  const userId = req.user!.id;
  if (!(await aiEnabledForUser(userId))) throw new ApiError(403, 'AI is turned off for your account (Settings → AI).', 'AI_OPTED_OUT');

  const found = await searchItems(userId, { q: req.body.question, mode: 'hybrid' } as SearchQuery);
  const ranked = found.items.slice(0, MAX_SOURCES);
  if (!ranked.length) {
    markStep(userId, 'asked');
    res.json({ answer: [{ text: 'I couldn’t find anything in your library about that yet.', citations: [] }], sources: [] });
    return;
  }

  const docs = await ItemModel.find(
    { _id: { $in: ranked.map((i) => i.id) } },
    { title: 1, url: 1, summary: 1, description: 1, note: 1, content: 1, createdAt: 1 },
  ).lean();
  const byId = new Map(docs.map((d) => [String(d._id), d]));
  const sources = ranked.flatMap((item) => {
    const d = byId.get(item.id);
    if (!d) return [];
    const text = [d.summary && `Summary: ${d.summary}`, d.description, d.note && `My note: ${d.note}`, d.content?.slice(0, SOURCE_CHARS)]
      .filter(Boolean)
      .join('\n\n')
      .trim();
    if (!text) return [];
    const source: ChatSource = { title: d.title || 'Untitled', text, url: d.url ?? null, savedAt: d.createdAt };
    return [{ item, source }];
  });

  try {
    const parts = await llm.answerQuestion(req.body.question, sources.map((s) => s.source), req.body.history, { userId });
    markStep(userId, 'asked');
    res.json({
      answer: parts.map((p) => ({
        text: p.text,
        citations: p.citations.flatMap((c) => {
          const s = sources[c.sourceIndex];
          return s ? [{ itemId: s.item.id, title: s.item.title, quote: c.quote }] : [];
        }),
      })),
      sources: sources.map((s) => s.item),
    });
  } catch (err) {
    if (err instanceof AiPermanentError) throw new ApiError(422, err.message, 'AI_DECLINED');
    throw err;
  }
});
