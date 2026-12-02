// Network-facing services are mocked; everything else (API, queue, processor, DB) is real.
jest.mock('../src/services/scraper', () => ({ scrapeUrl: jest.fn() }));
jest.mock('../src/services/scraper/browser', () => ({ renderPage: jest.fn(), closeBrowser: jest.fn() }));
jest.mock('../src/services/youtube', () => ({ fetchYouTube: jest.fn() }));
jest.mock('../src/services/ocr', () => ({ recognizeImage: jest.fn(), closeOcr: jest.fn() }));
jest.mock('../src/services/pdf', () => ({ extractPdfText: jest.fn() }));

import { Types } from 'mongoose';
import { createApp } from '../src/app';
import { ItemModel } from '../src/modules/items/item.model';
import { scrapeUrl, type ScrapeResult } from '../src/services/scraper';
import { fetchYouTube } from '../src/services/youtube';
import { recognizeImage } from '../src/services/ocr';
import { extractPdfText } from '../src/services/pdf';
import { ScrapeError } from '../src/services/scraper/errors';
import { recoverStuckItems, startWorkers, stopWorkers, waitForQueueIdle } from '../src/jobs';
import { clearDb, signUp, startDb, stopDb } from './helpers';

const app = createApp();
const scrape = scrapeUrl as jest.MockedFunction<typeof scrapeUrl>;
const youtube = fetchYouTube as jest.MockedFunction<typeof fetchYouTube>;
const ocr = recognizeImage as jest.MockedFunction<typeof recognizeImage>;
const pdf = extractPdfText as jest.MockedFunction<typeof extractPdfText>;

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
const FAKE_PDF = Buffer.from('%PDF-1.4\n% fake body for upload type detection\n');

const page = (overrides: Partial<Extract<ScrapeResult, { kind: 'html' }>> = {}): ScrapeResult => ({
  kind: 'html',
  finalUrl: 'https://example.com/post',
  httpStatus: 200,
  title: 'The Real Article Title',
  description: 'What the article is about.',
  siteName: 'Example Blog',
  favicon: 'https://example.com/favicon.ico',
  coverImage: 'https://example.com/cover.png',
  author: 'Ada Lovelace',
  text: 'Spaced repetition beats cramming for long-term memory. '.repeat(40),
  contentHtml: '<p>Spaced repetition beats cramming.</p>',
  wordCount: 320,
  readingTimeMin: 2,
  ...overrides,
});

async function getItem(agent: Awaited<ReturnType<typeof signUp>>['agent'], id: string) {
  return (await agent.get(`/api/items/${id}`).expect(200)).body.item;
}

beforeAll(async () => {
  await startDb();
  await startWorkers();
});
afterAll(async () => {
  await stopWorkers();
  await stopDb();
});
afterEach(async () => {
  await waitForQueueIdle();
  await clearDb();
  jest.resetAllMocks();
});

describe('link processing', () => {
  it('fills title, metadata and article text, then marks the item ready', async () => {
    scrape.mockResolvedValue(page());
    const { agent } = await signUp(app);
    const created = (await agent.post('/api/items').send({ input: 'https://example.com/post' }).expect(201)).body.item;
    expect(created.status).toBe('pending');

    await waitForQueueIdle();
    const item = await getItem(agent, created.id);
    expect(item).toMatchObject({
      status: 'ready',
      title: 'The Real Article Title',
      description: 'What the article is about.',
      linkHealth: 'ok',
      meta: expect.objectContaining({
        siteName: 'Example Blog',
        favicon: 'https://example.com/favicon.ico',
        coverImage: 'https://example.com/cover.png',
        author: 'Ada Lovelace',
        readingTimeMin: 2,
      }),
    });
    expect(item.content).toContain('Spaced repetition');

    // Extracted text is searchable straight away.
    const found = (await agent.get('/api/items').query({ q: 'cramming' }).expect(200)).body.items;
    expect(found.map((i: { id: string }) => i.id)).toEqual([created.id]);
  });

  it('keeps a title the user typed', async () => {
    scrape.mockResolvedValue(page());
    const { agent } = await signUp(app);
    const created = (await agent.post('/api/items').send({ input: 'https://example.com/post', title: 'My own title' })).body.item;
    await waitForQueueIdle();
    expect((await getItem(agent, created.id)).title).toBe('My own title');
  });

  it('fails fast on permanent errors (no retries) and marks the link dead', async () => {
    scrape.mockRejectedValue(new ScrapeError('Page not found (HTTP 404)', true));
    const { agent } = await signUp(app);
    const created = (await agent.post('/api/items').send({ input: 'https://example.com/gone' })).body.item;
    await waitForQueueIdle();

    const item = await getItem(agent, created.id);
    expect(item).toMatchObject({ status: 'failed', processingError: 'Page not found (HTTP 404)', linkHealth: 'dead' });
    expect(scrape).toHaveBeenCalledTimes(1);
  });

  it('retries transient errors and succeeds', async () => {
    scrape.mockRejectedValueOnce(new ScrapeError('The page took too long to respond')).mockResolvedValueOnce(page());
    const { agent } = await signUp(app);
    const created = (await agent.post('/api/items').send({ input: 'https://example.com/slow' })).body.item;
    await waitForQueueIdle();

    expect((await getItem(agent, created.id)).status).toBe('ready');
    expect(scrape).toHaveBeenCalledTimes(2);
  });

  it('gives up after 3 attempts with a readable message', async () => {
    scrape.mockRejectedValue(new ScrapeError('Could not reach example.com'));
    const { agent } = await signUp(app);
    const created = (await agent.post('/api/items').send({ input: 'https://example.com/down' })).body.item;
    await waitForQueueIdle();

    expect(await getItem(agent, created.id)).toMatchObject({ status: 'failed', processingError: 'Could not reach example.com' });
    expect(scrape).toHaveBeenCalledTimes(3);
  });

  it('can be reprocessed after a failure', async () => {
    scrape.mockRejectedValueOnce(new ScrapeError('Page not found (HTTP 404)', true));
    const { agent } = await signUp(app);
    const created = (await agent.post('/api/items').send({ input: 'https://example.com/back' })).body.item;
    await waitForQueueIdle();
    expect((await getItem(agent, created.id)).status).toBe('failed');

    scrape.mockResolvedValueOnce(page());
    const res = await agent.post(`/api/items/${created.id}/reprocess`).expect(200);
    expect(res.body.item).toMatchObject({ status: 'pending', processingError: null });
    await waitForQueueIdle();
    expect((await getItem(agent, created.id)).status).toBe('ready');
  });

  it('extracts text when a link points at a PDF', async () => {
    scrape.mockResolvedValue({ kind: 'pdf', finalUrl: 'https://example.com/paper.pdf', httpStatus: 200, data: FAKE_PDF });
    pdf.mockResolvedValue({ text: 'Attention is all you need', pages: 15, title: 'Transformer paper' });
    const { agent } = await signUp(app);
    const created = (await agent.post('/api/items').send({ input: 'https://example.com/paper.pdf' })).body.item;
    await waitForQueueIdle();

    const item = await getItem(agent, created.id);
    expect(item).toMatchObject({ status: 'ready', title: 'Transformer paper', content: 'Attention is all you need' });
    expect(item.meta.pageCount).toBe(15);
  });

  it('does not reprocess notes', async () => {
    const { agent } = await signUp(app);
    const note = (await agent.post('/api/items').send({ input: 'just a note' })).body.item;
    await agent.post(`/api/items/${note.id}/reprocess`).expect(400);
  });
});

describe('YouTube processing', () => {
  it('stores title, channel, duration and transcript', async () => {
    youtube.mockResolvedValue({
      title: 'But what is a neural network?',
      channel: '3Blue1Brown',
      durationSec: 1140,
      description: 'An introduction.',
      transcript: 'This is a three. Sloppily written and rendered at an extremely low resolution.',
      transcriptLang: 'en',
    });
    const { agent } = await signUp(app);
    const created = (await agent.post('/api/items').send({ input: 'https://youtu.be/aircAruvnKk' })).body.item;
    await waitForQueueIdle();

    const item = await getItem(agent, created.id);
    expect(item).toMatchObject({
      status: 'ready',
      title: 'But what is a neural network?',
      meta: expect.objectContaining({ author: '3Blue1Brown', durationSec: 1140, youtubeId: 'aircAruvnKk' }),
    });
    expect(item.content).toContain('Sloppily written');
    expect(youtube).toHaveBeenCalledWith('aircAruvnKk');
  });
});

describe('upload processing', () => {
  it('OCRs images, discarding low-confidence noise', async () => {
    const { agent } = await signUp(app);

    ocr.mockResolvedValueOnce({ text: 'Meeting at 5pm in room 204', confidence: 91 });
    const clear = (await agent.post('/api/items/upload').attach('file', PNG, 'note.png')).body.item;
    await waitForQueueIdle();
    expect(await getItem(agent, clear.id)).toMatchObject({ status: 'ready', content: 'Meeting at 5pm in room 204' });

    ocr.mockResolvedValueOnce({ text: '~~ ,; ..', confidence: 12 });
    const photo = (await agent.post('/api/items/upload').attach('file', PNG, 'photo.png')).body.item;
    await waitForQueueIdle();
    expect(await getItem(agent, photo.id)).toMatchObject({ status: 'ready', content: '' });
  });

  it('keeps the image ready even when OCR crashes', async () => {
    ocr.mockRejectedValue(new Error('tesseract exploded'));
    const { agent } = await signUp(app);
    const created = (await agent.post('/api/items/upload').attach('file', PNG, 'x.png')).body.item;
    await waitForQueueIdle();
    expect((await getItem(agent, created.id)).status).toBe('ready');
  });

  it('extracts PDF text and page count', async () => {
    pdf.mockResolvedValue({ text: 'Quarterly report: revenue grew 12%.', pages: 4 });
    const { agent } = await signUp(app);
    const created = (await agent.post('/api/items/upload').attach('file', FAKE_PDF, 'report.pdf')).body.item;
    expect(created.type).toBe('pdf');
    await waitForQueueIdle();

    const item = await getItem(agent, created.id);
    expect(item).toMatchObject({ status: 'ready', title: 'report', content: 'Quarterly report: revenue grew 12%.' });
    expect(item.meta.pageCount).toBe(4);
  });
});

describe('recoverStuckItems', () => {
  it('re-queues items left pending by a restart', async () => {
    scrape.mockResolvedValue(page());
    const { agent, userId } = await signUp(app);
    const stale = new Date(Date.now() - 5 * 60_000);
    const { insertedId } = await ItemModel.collection.insertOne({
      userId: new Types.ObjectId(userId),
      collectionId: null,
      type: 'link',
      url: 'https://example.com/post',
      title: 'example.com',
      status: 'pending',
      tags: [],
      isArchived: false,
      createdAt: stale,
      updatedAt: stale,
    });

    expect(await recoverStuckItems()).toBe(1);
    await waitForQueueIdle();
    expect((await getItem(agent, String(insertedId))).status).toBe('ready');
  });
});
