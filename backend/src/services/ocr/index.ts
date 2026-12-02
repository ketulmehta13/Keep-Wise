import path from 'node:path';
import { createWorker, type Worker } from 'tesseract.js';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { normalizeText } from '../scraper/extract';

let workerPromise: Promise<Worker> | null = null;

/** One long-lived Tesseract worker; language data is downloaded once and cached on disk. */
function getWorker(): Promise<Worker> {
  if (!workerPromise) {
    workerPromise = createWorker(env.OCR_LANG, 1, {
      cachePath: path.resolve(env.OCR_CACHE_DIR ?? '.cache/tesseract'),
    });
    workerPromise.catch(() => {
      workerPromise = null;
    });
  }
  return workerPromise;
}

export interface OcrResult {
  text: string;
  /** Mean confidence 0–100. */
  confidence: number;
}

export async function recognizeImage(data: Buffer): Promise<OcrResult> {
  const worker = await getWorker();
  const { data: result } = await worker.recognize(data);
  return { text: normalizeText(result.text ?? ''), confidence: result.confidence ?? 0 };
}

export async function closeOcr(): Promise<void> {
  if (!workerPromise) return;
  try {
    await (await workerPromise).terminate();
  } catch (err) {
    logger.debug({ err }, 'OCR worker terminate failed');
  } finally {
    workerPromise = null;
  }
}
