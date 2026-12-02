// Rules engine, discovery (related / duplicates / resurface / smart collections) and Ask My Library.
// Claude and the embedding model are deterministic fakes; everything else is real.
const mockState: { llm: unknown; embedder: unknown } = { llm: null, embedder: null };
jest.mock('../src/services/ai', () => {
  const actual = jest.requireActual('../src/services/ai');
  return { ...actual, getLlm: () => mockState.llm, getEmbedder: () => mockState.embedder };
});

import { createApp } from '../src/app';
import { ItemModel } from '../src/modules/items/item.model';
import { RuleModel } from '../src/modules/rules/rule.model';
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

describe('Rules engine', () => {
  it('applies matching rules to new items (tag, move, favourite) and counts them', async () => {
    const { agent } = await signUp(app);
    const bills = await createCollection(agent, 'Bills');
    const rule = (
      await agent
        .post('/api/rules')
        .send({
          name: 'Invoices',
          conditions: [{ field: 'title', operator: 'contains', value: 'invoice' }],
          actions: [{ type: 'addTag', value: 'Finance' }, { type: 'moveToCollection', value: bills.id }, { type: 'favourite' }],
        })
        .expect(201)
    ).body.rule;
    expect(rule).toMatchObject({ name: 'Invoices', enabled: true, match: 'all', timesApplied: 0 });

    const hit = await saveNote(agent, 'Invoice for March hosting\nPaid by card.');
    expect(hit).toMatchObject({ tags: ['finance'], collectionId: bills.id, isFavourite: true });
    const miss = await saveNote(agent, 'Grocery list\nmilk, eggs');
    expect(miss).toMatchObject({ tags: [], collectionId: null, isFavourite: false });

    const [stored] = (await agent.get('/api/rules').expect(200)).body.rules;
    expect(stored.timesApplied).toBe(1);
  });

  it('supports "any" matching, regex conditions and disabled rules', async () => {
    const { agent } = await signUp(app);
    await agent
      .post('/api/rules')
      .send({
        name: 'Code',
        match: 'any',
        conditions: [
          { field: 'title', operator: 'matches', value: '^ts\\d+' },
          { field: 'content', operator: 'contains', value: 'typescript' },
        ],
        actions: [{ type: 'addTag', value: 'code' }],
      })
      .expect(201);
    await agent
      .post('/api/rules')
      .send({ name: 'Off', enabled: false, conditions: [{ field: 'type', operator: 'equals', value: 'note' }], actions: [{ type: 'archive' }] })
      .expect(201);

    expect((await saveNote(agent, 'TS5 release notes\nnothing else')).tags).toEqual(['code']);
    const second = await saveNote(agent, 'Weekend thoughts\nlearning TypeScript generics');
    expect(second).toMatchObject({ tags: ['code'], isArchived: false });
  });

  it('runs after AI so rules can use the category Claude picked', async () => {
    enableAi();
    analyze.mockResolvedValue({ summary: 'About hooks.', category: 'Programming', tags: ['react'] });
    const { agent } = await signUp(app);
    await agent
      .post('/api/rules')
      .send({ name: 'Dev', conditions: [{ field: 'category', operator: 'equals', value: 'programming' }], actions: [{ type: 'addTag', value: 'dev' }] })
      .expect(201);
    const item = await saveNote(agent, 'Some React hooks notes\nuseEffect cleanup');
    expect(item.tags).toEqual(expect.arrayContaining(['react', 'dev']));
  });

  it('validates rules and blocks moves into collections you cannot edit', async () => {
    const { agent } = await signUp(app);
    const other = await signUp(app, 'Other');
    const theirs = await createCollection(other.agent, 'Private');

    await agent
      .post('/api/rules')
      .send({ name: 'Bad regex', conditions: [{ field: 'title', operator: 'matches', value: '([' }], actions: [{ type: 'favourite' }] })
      .expect(400);
    const res = await agent
      .post('/api/rules')
      .send({ name: 'Steal', conditions: [{ field: 'title', operator: 'contains', value: 'x' }], actions: [{ type: 'moveToCollection', value: theirs.id }] });
    expect([403, 404]).toContain(res.status);
    expect(await RuleModel.countDocuments()).toBe(0);
  });

  it('previews matches, updates and deletes (owner only)', async () => {
    const { agent } = await signUp(app);
    await saveNote(agent, 'Recipe: focaccia\nflour, water');
    await saveNote(agent, 'Recipe: ramen\nnoodles');
    await saveNote(agent, 'Meeting notes\nQ3 plans');
    const body = { name: 'Recipes', conditions: [{ field: 'title', operator: 'startsWith', value: 'recipe' }], actions: [{ type: 'addTag', value: 'food' }] };

    const preview = (await agent.post('/api/rules/preview').send(body).expect(200)).body;
    expect(preview.count).toBe(2);

    const rule = (await agent.post('/api/rules').send(body).expect(201)).body.rule;
    const updated = (await agent.put(`/api/rules/${rule.id}`).send({ ...body, enabled: false }).expect(200)).body.rule;
    expect(updated.enabled).toBe(false);

    const stranger = await signUp(app, 'Stranger');
    await stranger.agent.delete(`/api/rules/${rule.id}`).expect(404);
    await agent.delete(`/api/rules/${rule.id}`).expect(204);
  });
});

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
