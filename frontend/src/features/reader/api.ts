import { api, apiUrl } from '@/lib/api';

export type HighlightColor = 'yellow' | 'green' | 'blue' | 'pink' | 'orange';

export interface TextSelector {
  exact: string;
  prefix: string;
  suffix: string;
  start: number | null;
  end: number | null;
}

export interface Highlight {
  id: string;
  itemId: string;
  text: string;
  note: string;
  color: HighlightColor;
  selector: TextSelector;
  createdAt: string;
}

export interface ReaderContent {
  contentHtml: string | null;
  content: string;
  readingProgress: number;
  timeSpentSec: number;
}

export const getReader = (id: string) => api<ReaderContent>(`/items/${id}/reader`);

export const listHighlights = (itemId: string) =>
  api<{ highlights: Highlight[] }>(`/items/${itemId}/highlights`).then((r) => r.highlights);

export const createHighlight = (
  itemId: string,
  body: { color: HighlightColor; note?: string; selector: Omit<TextSelector, 'start' | 'end'> & { start: number; end: number } },
) => api<{ highlight: Highlight }>(`/items/${itemId}/highlights`, { method: 'POST', body }).then((r) => r.highlight);

export const updateHighlight = (id: string, body: { note?: string; color?: HighlightColor }) =>
  api<{ highlight: Highlight }>(`/highlights/${id}`, { method: 'PATCH', body }).then((r) => r.highlight);

export const deleteHighlight = (id: string) => api<void>(`/highlights/${id}`, { method: 'DELETE' });

export const saveProgress = (id: string, progress: number, seconds: number) =>
  api<{ readingProgress: number; isRead: boolean }>(`/items/${id}/progress`, { method: 'POST', body: { progress, seconds } });

/** Last-chance save when the tab closes (keepalive lets it outlive the page). */
export function saveProgressOnExit(id: string, progress: number, seconds: number) {
  void fetch(apiUrl(`/items/${id}/progress`), {
    method: 'POST',
    keepalive: true,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'KeepWise' },
    body: JSON.stringify({ progress, seconds: Math.min(seconds, 600) }),
  }).catch(() => undefined);
}
