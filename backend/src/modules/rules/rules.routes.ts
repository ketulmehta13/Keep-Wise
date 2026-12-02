import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { idParams, objectId } from '../../utils/objectId';
import { ApiError } from '../../utils/ApiError';
import { requireCollectionRole } from '../collections/access';
import { ItemModel } from '../items/item.model';
import { RULE_ACTIONS, RULE_FIELDS, RULE_OPERATORS, RuleModel } from './rule.model';
import { ruleMatches } from './rules.engine';

const ruleSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    enabled: z.boolean().default(true),
    priority: z.number().int().min(-100).max(100).default(0),
    match: z.enum(['all', 'any']).default('all'),
    conditions: z
      .array(
        z.object({ field: z.enum(RULE_FIELDS), operator: z.enum(RULE_OPERATORS), value: z.string().trim().min(1).max(200) }).refine(
          (c) => {
            if (c.operator !== 'matches') return true;
            try {
              new RegExp(c.value);
              return true;
            } catch {
              return false;
            }
          },
          { message: 'Invalid regular expression', path: ['value'] },
        ),
      )
      .min(1)
      .max(10),
    actions: z.array(z.object({ type: z.enum(RULE_ACTIONS), value: z.string().trim().max(100).optional() })).min(1).max(10),
  })
  .strict();
type RuleInput = z.infer<typeof ruleSchema>;

async function validateActions(userId: string, actions: RuleInput['actions']) {
  for (const a of actions) {
    if (a.type === 'addTag' && !a.value) throw ApiError.badRequest('Choose a tag to add');
    if (a.type === 'moveToCollection') {
      if (!a.value || !objectId.safeParse(a.value).success) throw ApiError.badRequest('Choose a collection');
      await requireCollectionRole(a.value, userId, 'editor');
    }
  }
}

interface RuleRow {
  _id: unknown;
  name: string;
  enabled: boolean;
  priority: number;
  match: 'all' | 'any';
  conditions: ReadonlyArray<{ field: string; operator: string; value: string }>;
  actions: ReadonlyArray<{ type: string; value?: string | null }>;
  timesApplied: number;
  lastAppliedAt?: Date | null;
}

const dto = (r: RuleRow) => ({
  id: String(r._id),
  name: r.name,
  enabled: r.enabled,
  priority: r.priority,
  match: r.match,
  conditions: r.conditions.map((c) => ({ field: c.field, operator: c.operator, value: c.value })),
  actions: r.actions.map((a) => ({ type: a.type, value: a.value ?? null })),
  timesApplied: r.timesApplied,
  lastAppliedAt: r.lastAppliedAt ?? null,
});

type P<B = unknown> = Request<Record<string, string>, unknown, B>;

export const rulesRouter = Router();
rulesRouter.use(requireAuth);

rulesRouter.get('/', async (req: P, res: Response) => {
  const rules = await RuleModel.find({ userId: req.user!.id }).sort({ priority: -1, createdAt: 1 }).lean();
  res.json({ rules: rules.map((r) => dto(r as unknown as RuleRow)) });
});

rulesRouter.post('/', validate({ body: ruleSchema }), async (req: P<RuleInput>, res: Response) => {
  if ((await RuleModel.countDocuments({ userId: req.user!.id })) >= 50) throw ApiError.badRequest('You can have up to 50 rules');
  await validateActions(req.user!.id, req.body.actions);
  const rule = await RuleModel.create({ ...req.body, userId: req.user!.id });
  res.status(201).json({ rule: dto(rule.toObject() as unknown as RuleRow) });
});

rulesRouter.put('/:id', validate({ params: idParams, body: ruleSchema }), async (req: P<RuleInput>, res: Response) => {
  await validateActions(req.user!.id, req.body.actions);
  const rule = await RuleModel.findOneAndUpdate({ _id: req.params.id, userId: req.user!.id }, { $set: req.body }, { new: true }).lean();
  if (!rule) throw ApiError.notFound('Rule not found');
  res.json({ rule: dto(rule as unknown as RuleRow) });
});

rulesRouter.delete('/:id', validate({ params: idParams }), async (req: P, res: Response) => {
  const r = await RuleModel.deleteOne({ _id: req.params.id, userId: req.user!.id });
  if (!r.deletedCount) throw ApiError.notFound('Rule not found');
  res.status(204).end();
});

/** Dry run: which of your 200 most recent items would this rule match? */
rulesRouter.post('/preview', validate({ body: ruleSchema }), async (req: P<RuleInput>, res: Response) => {
  const items = await ItemModel.find({ userId: req.user!.id }).sort({ createdAt: -1 }).limit(200);
  const matches = items.filter((i) => ruleMatches(i, req.body));
  res.json({ count: matches.length, sample: matches.slice(0, 5).map((i) => ({ id: String(i._id), title: i.title })) });
});
