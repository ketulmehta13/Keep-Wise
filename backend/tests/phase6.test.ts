// Discovery (related / duplicates / resurface / smart collections) and Ask My Library.
// Claude and the embedding model are deterministic fakes; everything else is real.
const mockState: { llm: unknown; embedder: unknown } = { llm: null, embedder: null };
jest.mock('../src/services/ai', () => {
  const actual = jest.requireActual('../src/services/ai');
  return { ...actual, getLlm: () => mockState.llm, getEmbedder: () => mockState.embedder };
});

import { createApp } from '../src/app';
import { ItemModel } from '../src/modules/items/item.model';
import { startWorkers, stopWorkers, waitForQueueIdle } from '../src/jobs';
import { clearDb, signUp, startDb, stopDb } from './helpers';

const app = createApp();
type Agent = Awaited<ReturnType<typeof signUp>>['agent'];

const TOPICS = [
  ['react', 'render', 'component', 'components', 'frontend', 'hooks', 'jsx'],
  ['bread', 'baking', 'dough', 'oven', 'yeast', 'focaccia'],
];
function topicVector(text: string): number[] {
  const words = text.toLowerCase().split(/[^a-z]+/);
  const v = TOPICS.map((t) => words.filter((w) => t.includes(w)).length);
  v.push(0.1);
  const norm = Math.hypot(...v);
  return v.map((x) => x / norm);
}

const analyze = jest.fn();
const answerQuestion = jest.fn();
const fakeLlm = { id: 'fake-claude', analyzeItem: analyze, answerQuestion };
const fakeEmbedder = { id: 'fake:topics', minScore: 0.6, embed: jest.fn(async (texts: string[]) => texts.map(topicVector)) };

beforeAll(async () => {
  await startDb();
  await startWorkers();
});
afterAll(async () => {
  await stopWorkers();
  await stopDb();
});
beforeEach(() => {
  mockState.llm = null;
  mockState.embedder = null;
  analyze.mockResolvedValue({ summary: 'A saved item.', category: 'Programming', tags: [] });
});
afterEach(async () => {
  await waitForQueueIdle();
  await clearDb();
  analyze.mockReset();
  answerQuestion.mockReset();
});

function enableAi() {
  mockState.llm = fakeLlm;
  mockState.embedder = fakeEmbedder;
}

async function saveNote(agent: Agent, input: string, extra: Record<string, unknown> = {}) {
  const item = (await agent.post('/api/items').send({ input, ...extra }).expect(201)).body.item;
  await waitForQueueIdle();
  return (await agent.get(`/api/items/${item.id}`).expect(200)).body.item;
}

async function createCollection(agent: Agent, name: string) {
  return (await agent.post('/api/collections').send({ name }).expect(201)).body.collection;
}

describe('Discover', () => {
  it('finds related items by meaning', async () => {
    enableAi();
    const { agent } = await signUp(app);
    const a = await saveNote(agent, 'React components\nrender and hooks');
    const b = await saveNote(agent, 'Frontend JSX tips\ncomponent patterns');
    await saveNote(agent, 'Bread baking\ndough and yeast in the oven');

    const related = (await agent.get(`/api/discover/related/${a.id}`).expect(200)).body.items;
    expect(related.map((i: { id: string }) => i.id)).toEqual([b.id]);
  });

  it('flags duplicate URLs', async () => {
    const { agent, userId } = await signUp(app);
    const saved = await ItemModel.create({ userId, type: 'link', url: 'https://example.com/post', normalizedUrl: 'https://example.com/post', title: 'Post', status: 'ready' });
    const res = (await agent.get('/api/discover/duplicates').query({ url: 'https://EXAMPLE.com/post/?utm_source=x' }).expect(200)).body;
    expect(res.items.map((i: { id: string }) => i.id)).toEqual([String(saved._id)]);
    const excluded = (await agent.get('/api/discover/duplicates').query({ url: 'https://example.com/post', exclude: String(saved._id) }).expect(200)).body;
    expect(excluded.items).toEqual([]);
  });

  it('resurfaces forgotten unread items and respects "later" / "read"', async () => {
    const { agent, userId } = await signUp(app);
    const old = new Date(Date.now() - 40 * 86_400_000);
    const docs = await ItemModel.insertMany(
      ['One', 'Two', 'Three', 'Four'].map((title) => ({ userId, type: 'note' as const, title, content: title, status: 'ready' as const })),
    );
    await ItemModel.create({ userId, type: 'note', title: 'Fresh', content: 'new', status: 'ready' });
    await ItemModel.collection.updateMany({ _id: { $in: docs.map((d) => d._id) } }, { $set: { createdAt: old } });

    const first = (await agent.get('/api/discover/resurface').expect(200)).body.items;
    expect(first).toHaveLength(3);
    expect(first.map((i: { title: string }) => i.title)).not.toContain('Fresh');

    const [later, read] = first;
    await agent.post(`/api/discover/resurface/${later.id}`).send({ action: 'later' }).expect(204);
    await agent.post(`/api/discover/resurface/${read.id}`).send({ action: 'read' }).expect(204);
    const next = (await agent.get('/api/discover/resurface').expect(200)).body.items.map((i: { id: string }) => i.id);
    expect(next).not.toContain(later.id);
    expect(next).not.toContain(read.id);
    expect((await ItemModel.findById(read.id).lean())?.isRead).toBe(true);
  });

  it('suggests a collection for unfiled items, and accepting files it', async () => {
    enableAi();
    const { agent } = await signUp(app);
    const frontend = await createCollection(agent, 'Frontend');
    await saveNote(agent, 'React hooks\ncomponent render', { collectionId: frontend.id });
    await saveNote(agent, 'JSX components\nfrontend tips', { collectionId: frontend.id });
    await saveNote(agent, 'Bread\ndough yeast oven');

    const item = await saveNote(agent, 'More React\nhooks and components');
    expect(item.aiSuggestion).toMatchObject({ collectionId: frontend.id });
    const bread = await saveNote(agent, 'Focaccia baking\ndough');
    expect(bread.aiSuggestion).toBeNull();

    const accepted = (await agent.post(`/api/discover/suggestion/${item.id}`).send({ accept: true }).expect(200)).body.item;
    expect(accepted).toMatchObject({ collectionId: frontend.id, aiSuggestion: null });
    await agent.post(`/api/discover/suggestion/${bread.id}`).send({ accept: true }).expect(400);
  });

  it('proposes new collections from clusters of unfiled items', async () => {
    enableAi();
    analyze.mockResolvedValue({ summary: 'x', category: 'Programming', tags: ['react'] });
    const { agent } = await signUp(app);
    // Long enough that enrichment calls Claude (very short notes are only embedded).
    for (const t of ['React hooks guide\nhow hooks work in react components', 'React component patterns\ncomposition of components', 'React render cycle\nwhen jsx components render'])
      await saveNote(agent, t);
    const { suggestions } = (await agent.get('/api/discover/collection-suggestions').expect(200)).body;
    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]).toMatchObject({ name: 'React' });
    expect(suggestions[0].itemIds).toHaveLength(3);
  });
});

describe('Ask My Library', () => {
  it('needs AI to be configured', async () => {
    const { agent } = await signUp(app);
    await agent.post('/api/chat').send({ question: 'what did I save?' }).expect(503);
  });

  it('answers from retrieved items and maps citations back to them', async () => {
    enableAi();
    const { agent } = await signUp(app);
    const react = await saveNote(agent, 'React render tips\nUse memo to avoid wasted component renders.');
    await saveNote(agent, 'Bread baking\ndough and yeast');
    answerQuestion.mockImplementation(async (_q: string, sources: Array<{ title: string }>) => [
      { text: 'Use memo.', citations: [{ sourceIndex: sources.findIndex((s) => s.title === react.title), quote: 'Use memo' }] },
    ]);

    const res = (await agent.post('/api/chat').send({ question: 'how do I speed up react components?' }).expect(200)).body;
    expect(res.answer[0]).toEqual({ text: 'Use memo.', citations: [{ itemId: react.id, title: react.title, quote: 'Use memo' }] });
    expect(res.sources[0].id).toBe(react.id);
    const [, sources] = answerQuestion.mock.calls[0];
    expect(sources[0].text).toContain('Use memo to avoid wasted component renders.');
  });

  it('does not call Claude when nothing relevant is saved', async () => {
    enableAi();
    const { agent } = await signUp(app);
    const res = (await agent.post('/api/chat').send({ question: 'quantum chromodynamics' }).expect(200)).body;
    expect(res.sources).toEqual([]);
    expect(answerQuestion).not.toHaveBeenCalled();
  });
});

describe('without Claude on the server', () => {
  it('never shows an AI error when only the on-server embedding step fails', async () => {
    const { AiPermanentError } = jest.requireActual('../src/services/ai/types');
    mockState.llm = null;
    mockState.embedder = { id: 'broken', minScore: 0.6, embed: jest.fn(async () => { throw new AiPermanentError('model download failed'); }) };
    const { agent } = await signUp(app);
    const item = await saveNote(agent, 'A note saved while embeddings are broken\nstill fine');
    expect(item).toMatchObject({ status: 'ready', aiStatus: 'skipped', aiError: null });
    // Keyword search still finds it, and Ask is unavailable (503) rather than erroring.
    expect((await agent.get('/api/search?q=embeddings').expect(200)).body.items).toHaveLength(1);
    await agent.post('/api/chat').send({ question: 'anything?' }).expect(503);
  });
});
