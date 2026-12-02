import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

export const FIELD_LABELS = {
  domain: 'Domain',
  url: 'URL',
  title: 'Title',
  content: 'Text',
  type: 'Type',
  category: 'Category',
  tag: 'Tag',
} as const;

export const OPERATOR_LABELS = {
  contains: 'contains',
  equals: 'is',
  startsWith: 'starts with',
  endsWith: 'ends with',
  matches: 'matches regex',
} as const;

export const ACTION_LABELS = {
  addTag: 'Add tag',
  moveToCollection: 'Move to collection',
  favourite: 'Favourite',
  archive: 'Archive',
} as const;

export interface RuleCondition {
  field: keyof typeof FIELD_LABELS;
  operator: keyof typeof OPERATOR_LABELS;
  value: string;
}

export interface RuleAction {
  type: keyof typeof ACTION_LABELS;
  value?: string | null;
}

export interface RuleInput {
  name: string;
  enabled: boolean;
  priority: number;
  match: 'all' | 'any';
  conditions: RuleCondition[];
  actions: RuleAction[];
}

export interface Rule extends RuleInput {
  id: string;
  timesApplied: number;
  lastAppliedAt: string | null;
}

const KEY = ['rules'] as const;

export function useRules() {
  return useQuery({ queryKey: KEY, queryFn: () => api<{ rules: Rule[] }>('/rules').then((r) => r.rules) });
}

export function useSaveRule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: RuleInput }) =>
      api<{ rule: Rule }>(id ? `/rules/${id}` : '/rules', { method: id ? 'PUT' : 'POST', body }).then((r) => r.rule),
    onSettled: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

export function useDeleteRule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<void>(`/rules/${id}`, { method: 'DELETE' }),
    onSettled: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

export const previewRule = (body: RuleInput) =>
  api<{ count: number; sample: Array<{ id: string; title: string }> }>('/rules/preview', { method: 'POST', body });
