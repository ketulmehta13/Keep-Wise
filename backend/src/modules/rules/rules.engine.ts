import type { ItemDoc } from '../items/item.model';
import { normalizeTags, MAX_TAGS_PER_ITEM } from '../tags/tag.model';
import { ensureTags } from '../tags/tags.service';
import { CollectionModel } from '../collections/collection.model';
import { roleOf, hasRole } from '../collections/access';
import { hostnameOf } from '../../utils/url';
import { logger } from '../../config/logger';
import { RuleModel, type RULE_FIELDS, type RULE_OPERATORS } from './rule.model';

export interface Condition {
  field: (typeof RULE_FIELDS)[number];
  operator: (typeof RULE_OPERATORS)[number];
  value: string;
}
export interface RuleShape {
  match: 'all' | 'any';
  conditions: readonly Condition[];
}

function fieldValues(item: ItemDoc, field: Condition['field']): string[] {
  switch (field) {
    case 'url':
      return [item.url ?? ''];
    case 'domain':
      return [hostnameOf(item.url) ?? ''];
    case 'title':
      return [item.title ?? ''];
    case 'type':
      return [item.type];
    case 'category':
      return [item.category ?? ''];
    case 'tag':
      return item.tags ?? [];
    case 'content':
      return [`${item.description ?? ''}\n${(item.content ?? '').slice(0, 20_000)}`];
  }
}

export function conditionMatches(item: ItemDoc, c: Condition): boolean {
  const needle = c.value.toLowerCase();
  return fieldValues(item, c.field).some((raw) => {
    const v = raw.toLowerCase();
    switch (c.operator) {
      case 'contains':
        return v.includes(needle);
      case 'equals':
        return v === needle;
      case 'startsWith':
        return v.startsWith(needle);
      case 'endsWith':
        return v.endsWith(needle);
      case 'matches':
        try {
          // Patterns are length-limited (200) and run on bounded text.
          return new RegExp(c.value, 'i').test(raw.slice(0, 20_000));
        } catch {
          return false;
        }
    }
  });
}

export function ruleMatches(item: ItemDoc, rule: RuleShape): boolean {
  if (!rule.conditions.length) return false;
  return rule.match === 'any' ? rule.conditions.some((c) => conditionMatches(item, c)) : rule.conditions.every((c) => conditionMatches(item, c));
}

/**
 * Runs the owner's enabled rules against an item (mutates it; caller saves).
 * Moves only into collections the owner can still edit. Returns the rule names applied.
 */
export async function applyRules(item: ItemDoc): Promise<string[]> {
  const userId = String(item.userId);
  const rules = await RuleModel.find({ userId, enabled: true }).sort({ priority: -1, createdAt: 1 }).lean();
  const applied: string[] = [];
  for (const rule of rules) {
    if (!ruleMatches(item, rule)) continue;
    for (const action of rule.actions) {
      if (action.type === 'addTag' && action.value) {
        const tags = normalizeTags([action.value]);
        item.tags = normalizeTags([...item.tags, ...tags]).slice(0, MAX_TAGS_PER_ITEM);
        await ensureTags(userId, tags);
      } else if (action.type === 'moveToCollection' && action.value && !item.isPrivate) {
        // Private notes never join collections.
        const col = await CollectionModel.findById(action.value, { members: 1 }).lean();
        if (col && hasRole(roleOf(col, userId), 'editor')) item.set('collectionId', col._id);
      } else if (action.type === 'favourite') {
        item.isFavourite = true;
      } else if (action.type === 'archive') {
        item.isArchived = true;
      }
    }
    applied.push(rule.name);
    await RuleModel.updateOne({ _id: rule._id }, { $inc: { timesApplied: 1 }, $set: { lastAppliedAt: new Date() } });
  }
  if (applied.length) logger.debug({ itemId: String(item._id), applied }, 'Rules applied');
  return applied;
}
