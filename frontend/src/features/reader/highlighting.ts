import type { Highlight, TextSelector } from './api';

const CONTEXT = 32;

/** Text offsets of the current selection inside `root`, plus quote context for re-anchoring. */
export function selectionToSelector(root: HTMLElement): (Omit<TextSelector, 'start' | 'end'> & { start: number; end: number }) | null {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
  const range = sel.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return null;
  const exact = range.toString();
  if (!exact.trim() || exact.length > 5000) return null;

  const before = document.createRange();
  before.setStart(root, 0);
  before.setEnd(range.startContainer, range.startOffset);
  const start = before.toString().length;
  const end = start + exact.length;
  const full = root.textContent ?? '';
  return { exact, start, end, prefix: full.slice(Math.max(0, start - CONTEXT), start), suffix: full.slice(end, end + CONTEXT) };
}

/** Finds where a highlight lives now: prefer the occurrence whose surrounding text matches. */
function locate(full: string, s: TextSelector): [number, number] | null {
  const candidates: number[] = [];
  for (let i = full.indexOf(s.exact); i !== -1 && candidates.length < 200; i = full.indexOf(s.exact, i + 1)) candidates.push(i);
  if (!candidates.length) return null;
  const score = (i: number) =>
    (s.prefix && full.slice(0, i).endsWith(s.prefix) ? 2 : 0) +
    (s.suffix && full.slice(i + s.exact.length).startsWith(s.suffix) ? 2 : 0) -
    (s.start != null ? Math.abs(i - s.start) / 1e6 : 0);
  const best = candidates.reduce((a, b) => (score(b) > score(a) ? b : a));
  return [best, best + s.exact.length];
}

/** Wraps each highlight's text in <mark data-hid> (splitting text nodes as needed). */
export function applyHighlights(root: HTMLElement, highlights: Highlight[]): void {
  const full = root.textContent ?? '';
  const ranges = highlights
    .map((h) => ({ h, at: locate(full, h.selector) }))
    .filter((x): x is { h: Highlight; at: [number, number] } => Boolean(x.at))
    .sort((a, b) => b.at[0] - a.at[0]); // back to front keeps earlier offsets valid

  for (const { h, at } of ranges) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const segments: Array<[Text, number, number]> = [];
    let pos = 0;
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
      const len = node.data.length;
      const s = Math.max(at[0], pos);
      const e = Math.min(at[1], pos + len);
      if (s < e) segments.push([node, s - pos, e - pos]);
      pos += len;
      if (pos >= at[1]) break;
    }
    for (const [node, s, e] of segments) {
      const middle = node.splitText(s);
      middle.splitText(e - s);
      const mark = document.createElement('mark');
      mark.dataset.hid = h.id;
      mark.className = `kw-hl kw-hl-${h.color}${h.note ? ' kw-hl-note' : ''}`;
      mark.tabIndex = 0;
      mark.setAttribute('role', 'button');
      mark.setAttribute('aria-label', `Highlight${h.note ? ' with note' : ''}: ${h.text.slice(0, 60)}`);
      middle.replaceWith(mark);
      mark.appendChild(middle);
    }
  }
}

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Plain text (notes, transcripts, PDF/OCR text) → paragraphs. */
export function textToHtml(text: string): string {
  return text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${escape(p).replace(/\n/g, '<br>')}</p>`)
    .join('');
}
