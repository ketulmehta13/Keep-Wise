import { createApp } from '../src/app';
import { ItemModel } from '../src/modules/items/item.model';
import { CollectionModel } from '../src/modules/collections/collection.model';
import { HighlightModel } from '../src/modules/highlights/highlight.model';
import { detectFormat, parseBookmarksHtml, parseCsv, parseCsvEntries, parseJsonEntries, parseTextEntries } from '../src/modules/transfer/importers';
import { clearDb, signUp, startDb, stopDb } from './helpers';

const app = createApp();

beforeAll(startDb);
afterAll(stopDb);
afterEach(clearDb);

const BOOKMARKS = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">
<TITLE>Bookmarks</TITLE>
<H1>Bookmarks</H1>
<DL><p>
    <DT><H3 ADD_DATE="1700000000" PERSONAL_TOOLBAR_FOLDER="true">Bookmarks bar</H3>
    <DL><p>
        <DT><A HREF="https://react.dev/learn" ADD_DATE="1700000000" TAGS="react,docs">React docs</A>
        <DD>The new docs
        <DT><H3>Recipes</H3>
        <DL><p>
            <DT><A HREF="https://example.com/focaccia?utm_source=x">Focaccia</A>
            <DT><A HREF="javascript:alert(1)">Bookmarklet</A>
        </DL><p>
    </DL><p>
    <DT><A HREF="https://www.youtube.com/watch?v=dQw4w9WgXcQ">A video</A>
</DL><p>`;

describe('import parsers', () => {
  it('reads browser bookmark files with folders, tags, dates and descriptions', () => {
    const entries = parseBookmarksHtml(BOOKMARKS);
    expect(entries).toHaveLength(3); // bookmarklet skipped
    expect(entries[0]).toMatchObject({ url: 'https://react.dev/learn', title: 'React docs', tags: ['react', 'docs'], note: 'The new docs', folder: undefined });
    expect(entries[0]!.addedAt?.toISOString()).toBe('2023-11-14T22:13:20.000Z');
    expect(entries[1]).toMatchObject({ title: 'Focaccia', folder: 'Recipes' });
    expect(entries[2]).toMatchObject({ title: 'A video', folder: undefined });
  });

  it('parses quoted CSV and Pocket exports', () => {
    expect(parseCsv('a,"b, ""c"""\r\n"multi\nline",d\n')).toEqual([
      ['a', 'b, "c"'],
      ['multi\nline', 'd'],
    ]);
    const pocket = 'title,url,time_added,tags,status\n"Hello, world",https://a.com/x,1700000000,dev|go,archive\nNo tags,https://b.com,,,unread\n';
    const entries = parseCsvEntries(pocket);
    expect(entries[0]).toMatchObject({ url: 'https://a.com/x', title: 'Hello, world', tags: ['dev', 'go'], isRead: true });
    expect(entries[1]).toMatchObject({ url: 'https://b.com', tags: [], isRead: false });
  });

  it('reads JSON arrays and finds URLs in plain text', () => {
    expect(parseJsonEntries('[{"href":"https://x.dev","name":"X","tags":"a,b"}]')[0]).toMatchObject({ url: 'https://x.dev', title: 'X', tags: ['a', 'b'] });
    expect(parseJsonEntries('not json')).toEqual([]);
    expect(parseTextEntries('See https://a.com/page). and (https://b.org/x, then done').map((e) => e.url)).toEqual(['https://a.com/page', 'https://b.org/x']);
  });

  it('detects formats', () => {
    expect(detectFormat('bookmarks.html', BOOKMARKS)).toBe('bookmarks');
    expect(detectFormat('x.txt', 'url,title\nhttps://a.com,A')).toBe('csv');
    expect(detectFormat('export', '{"items":[]}')).toBe('json');
    expect(detectFormat('links.txt', 'https://a.com')).toBe('text');
  });
});

describe('POST /api/import', () => {
  it('imports bookmarks into collections, keeps dates and skips duplicates', async () => {
    const { agent, userId } = await signUp(app);
    // Already saved → skipped as a duplicate.
    await ItemModel.create({ userId, type: 'link', url: 'https://react.dev/learn', normalizedUrl: 'https://react.dev/learn', title: 'Old', status: 'ready' });

    const res = await agent.post('/api/import').attach('file', Buffer.from(BOOKMARKS), 'bookmarks.html').expect(201);
    expect(res.body.report).toMatchObject({ format: 'bookmarks', found: 3, imported: 2, duplicates: 1, collectionsCreated: 1, truncated: false });

    const recipes = await CollectionModel.findOne({ name: 'Recipes' }).lean();
    const focaccia = await ItemModel.findOne({ title: 'Focaccia' }).lean();
    expect(focaccia).toMatchObject({ source: 'import', status: 'pending', normalizedUrl: 'https://example.com/focaccia' });
    expect(String(focaccia?.collectionId)).toBe(String(recipes?._id));
    const video = await ItemModel.findOne({ title: 'A video' }).lean();
    expect(video?.type).toBe('youtube');

    // Importing the same file again adds nothing and reuses the collection.
    const again = (await agent.post('/api/import').attach('file', Buffer.from(BOOKMARKS), 'bookmarks.html').expect(201)).body.report;
    expect(again).toMatchObject({ imported: 0, duplicates: 3, collectionsCreated: 0 });
    expect(await CollectionModel.countDocuments({ name: 'Recipes' })).toBe(1);
  });

  it('can put everything into a chosen collection (editor access required)', async () => {
    const { agent } = await signUp(app);
    const mine = (await agent.post('/api/collections').send({ name: 'Inbox' }).expect(201)).body.collection;
    const res = await agent
      .post('/api/import')
      .field('collectionId', mine.id)
      .attach('file', Buffer.from('https://a.com\nhttps://b.com\n'), 'links.txt')
      .expect(201);
    expect(res.body.report.imported).toBe(2);
    expect(await ItemModel.countDocuments({ collectionId: mine.id })).toBe(2);

    const other = await signUp(app, 'Other');
    const r = await other.agent.post('/api/import').field('collectionId', mine.id).attach('file', Buffer.from('https://c.com'), 'l.txt');
    expect([403, 404]).toContain(r.status);
  });

  it('rejects files with nothing to import', async () => {
    const { agent } = await signUp(app);
    await agent.post('/api/import').attach('file', Buffer.from('just some words'), 'notes.txt').expect(400);
    await agent.post('/api/import').expect(400);
  });
});

describe('GET /api/export', () => {
  async function seed() {
    const { agent, userId } = await signUp(app);
    const col = (await agent.post('/api/collections').send({ name: 'Reading' }).expect(201)).body.collection;
    const link = await ItemModel.create({
      userId,
      collectionId: col.id,
      type: 'link',
      url: 'https://example.com/a',
      normalizedUrl: 'https://example.com/a',
      title: 'Article <A>',
      tags: ['dev'],
      note: '=HYPERLINK("http://evil")',
      status: 'ready',
    });
    await ItemModel.create({ userId, type: 'note', title: 'A note', content: 'A note\nbody text', status: 'ready' });
    await HighlightModel.create({ userId, itemId: link._id, text: 'Important line', note: 'remember', selector: { exact: 'Important line' } });
    return { agent };
  }

  it('exports JSON that imports back into another account', async () => {
    const { agent } = await seed();
    const res = await agent.get('/api/export?format=json').expect(200);
    expect(res.headers['content-disposition']).toMatch(/attachment; filename="keepwise-\d{4}-\d{2}-\d{2}\.json"/);
    const data = JSON.parse(res.text);
    expect(data).toMatchObject({ app: 'KeepWise', version: 1 });
    expect(data.items).toHaveLength(2);
    expect(data.highlights).toHaveLength(1);

    const other = await signUp(app, 'Other');
    const report = (await other.agent.post('/api/import').attach('file', Buffer.from(res.text), 'keepwise.json').expect(201)).body.report;
    expect(report).toMatchObject({ format: 'json', imported: 2, collectionsCreated: 1 });
    const note = await ItemModel.findOne({ userId: other.userId, type: 'note' }).lean();
    expect(note?.content).toContain('body text');
  });

  it('exports CSV with formula cells defused', async () => {
    const { agent } = await seed();
    const res = await agent.get('/api/export?format=csv').expect(200);
    expect(res.headers['content-type']).toMatch(/text\/csv/);
    expect(res.text).toContain(`"'=HYPERLINK(""http://evil"")"`);
    expect(res.text).toContain('Reading');
  });

  it('exports browser bookmarks (escaped, with folders) and highlights as Markdown', async () => {
    const { agent } = await seed();
    const html = (await agent.get('/api/export?format=html').expect(200)).text;
    expect(html).toContain('<DT><H3>Reading</H3>');
    expect(html).toContain('Article &lt;A&gt;');
    expect(parseBookmarksHtml(html)).toHaveLength(1); // the note has no URL

    const md = (await agent.get('/api/export?format=markdown').expect(200)).text;
    expect(md).toContain('## [Article <A>](https://example.com/a)');
    expect(md).toContain('> Important line');
    expect(md).toContain('**Note:** remember');
  });

  it('rejects unknown formats', async () => {
    const { agent } = await signUp(app);
    await agent.get('/api/export?format=pdf').expect(400);
  });
});
