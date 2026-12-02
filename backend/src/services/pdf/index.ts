import { normalizeText } from '../scraper/extract';
import { ScrapeError } from '../scraper/errors';

export interface PdfText {
  text: string;
  pages: number;
  title?: string;
}

/** Extracts plain text from a PDF with pdf.js (via unpdf; ESM-only, so loaded dynamically). */
export async function extractPdfText(data: Buffer): Promise<PdfText> {
  const { getDocumentProxy, extractText, getMeta } = await import('unpdf');
  let pdf;
  try {
    pdf = await getDocumentProxy(new Uint8Array(data));
  } catch {
    throw new ScrapeError('This PDF could not be read (it may be damaged or password-protected)', true);
  }
  try {
    const { totalPages, text } = await extractText(pdf, { mergePages: true });
    let title: string | undefined;
    try {
      const meta = await getMeta(pdf);
      const raw = (meta.info as unknown as Record<string, unknown> | undefined)?.Title;
      title = typeof raw === 'string' && raw.trim() ? raw.trim().slice(0, 500) : undefined;
    } catch {
      // metadata is optional
    }
    return { text: normalizeText(text), pages: totalPages, title };
  } finally {
    // Free worker memory; not present in every pdf.js build's typings.
    await (pdf as unknown as { destroy?: () => Promise<void> }).destroy?.().catch(() => undefined);
  }
}
