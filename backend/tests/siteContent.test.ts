// Admin-editable site content: footer and announcement bar.
import { createApp } from '../src/app';
import { UserModel } from '../src/modules/users/user.model';
import { AuditModel } from '../src/modules/admin/audit.model';
import { SiteContentModel } from '../src/modules/siteContent/siteContent.model';
import { DEFAULT_SITE_CONTENT } from '../src/modules/siteContent/siteContent.schema';
import { clearSiteContentCache } from '../src/modules/siteContent/siteContent.service';
import { browser, clearDb, signUp, startDb, stopDb } from './helpers';

const app = createApp();

beforeAll(startDb);
afterAll(stopDb);
beforeEach(async () => {
  await clearDb();
  clearSiteContentCache();
});

async function makeAdmin() {
  const admin = await signUp(app, 'Ada Admin');
  await UserModel.updateOne({ _id: admin.userId }, { $set: { role: 'admin' } });
  return admin;
}

const footer = {
  tagline: 'Your second brain.',
  columns: [{ title: 'Social', links: [{ label: 'GitHub', url: 'https://github.com/example/keepwise' }] }],
  links: [
    { label: 'Privacy', url: '/privacy' },
    { label: 'GitHub', url: 'https://github.com/example/keepwise' },
    { label: 'Contact', url: 'mailto:hello@example.com' },
  ],
  copyright: '© 2026 KeepWise',
};

describe('site content', () => {
  it('serves defaults to anyone, signed in or not', async () => {
    const res = await browser(app).get('/api/site-content').expect(200);
    expect(res.body.content).toEqual(DEFAULT_SITE_CONTENT);
  });

  it('lets only admins read or change it', async () => {
    const alice = await signUp(app, 'Alice');
    await alice.agent.get('/api/admin/site-content/footer').expect(403);
    await alice.agent.put('/api/admin/site-content/footer').send({ data: footer, expectedVersion: 0 }).expect(403);
    await browser(app).put('/api/admin/site-content/footer').send({ data: footer, expectedVersion: 0 }).expect(401);
    const res = await browser(app).get('/api/site-content').expect(200);
    expect(res.body.content.footer).toEqual(DEFAULT_SITE_CONTENT.footer);
  });

  it('saves a block, shows it publicly, keeps history and audits the change', async () => {
    const admin = await makeAdmin();
    const first = await admin.agent.get('/api/admin/site-content/footer').expect(200);
    expect(first.body.block).toMatchObject({ version: 0, isDefault: true });

    const saved = await admin.agent.put('/api/admin/site-content/footer').send({ data: footer, expectedVersion: 0 }).expect(200);
    expect(saved.body.block).toMatchObject({ version: 1, isDefault: false, data: footer });

    const pub = await browser(app).get('/api/site-content').expect(200);
    expect(pub.body.content.footer).toEqual(footer);
    expect(pub.body.content.announcement).toEqual(DEFAULT_SITE_CONTENT.announcement);

    const audit = await AuditModel.findOne({ action: 'admin.siteContent.update' }).lean();
    expect(audit).toMatchObject({ status: 200 });
  });

  it('rejects unsafe or malformed content', async () => {
    const admin = await makeAdmin();
    const put = (data: unknown) => admin.agent.put('/api/admin/site-content/footer').send({ data, expectedVersion: 0 });
    await put({ ...footer, links: [{ label: 'Evil', url: 'javascript:alert(1)' }] }).expect(400);
    await put({ ...footer, links: [{ label: 'Data', url: 'data:text/html,hi' }] }).expect(400);
    await put({ ...footer, links: [{ label: 'Proto', url: '//evil.example' }] }).expect(400);
    await put({ ...footer, links: [{ label: 'Plain', url: 'http://insecure.example' }] }).expect(400);
    await put({ ...footer, extra: 'nope' }).expect(400);
    await put({ ...footer, links: Array.from({ length: 9 }, () => ({ label: 'x', url: '/x' })) }).expect(400);
    await put({ ...footer, columns: [{ title: '', links: [] }] }).expect(400);
    await put({ ...footer, columns: [{ title: 'X', links: [{ label: 'Bad', url: 'javascript:x' }] }] }).expect(400);
    await put({ ...footer, columns: Array.from({ length: 5 }, () => ({ title: 'X', links: [] })) }).expect(400);
    await admin.agent.put('/api/admin/site-content/sidebar').send({ data: footer, expectedVersion: 0 }).expect(400);

    const bar = (data: Record<string, unknown>) =>
      admin.agent.put('/api/admin/site-content/announcement').send({ data: { enabled: true, message: 'Hi', tone: 'info', linkLabel: '', linkUrl: '', ...data }, expectedVersion: 0 });
    await bar({ message: '' }).expect(400);
    await bar({ linkLabel: 'Read more' }).expect(400);
    await bar({ tone: 'party' }).expect(400);
    await bar({}).expect(200);
  });

  it('fills fields added later (footer columns) from the default for older saves', async () => {
    const old = { tagline: 'Old save', links: [{ label: 'Privacy', url: '/privacy' }], copyright: 'C' };
    await SiteContentModel.create({ key: 'footer', data: old, version: 1 });
    const pub = await browser(app).get('/api/site-content').expect(200);
    expect(pub.body.content.footer).toEqual({ ...old, columns: DEFAULT_SITE_CONTENT.footer.columns });
  });

  it('refuses to overwrite a newer save (409)', async () => {
    const admin = await makeAdmin();
    await admin.agent.put('/api/admin/site-content/footer').send({ data: footer, expectedVersion: 0 }).expect(200);
    await admin.agent.put('/api/admin/site-content/footer').send({ data: { ...footer, tagline: 'Stale' }, expectedVersion: 0 }).expect(409);
    await admin.agent.put('/api/admin/site-content/footer').send({ data: { ...footer, tagline: 'Two' }, expectedVersion: 1 }).expect(200);
    await admin.agent.put('/api/admin/site-content/footer').send({ data: { ...footer, tagline: 'Stale' }, expectedVersion: 1 }).expect(409);
  });

  it('restores an earlier version as a new version', async () => {
    const admin = await makeAdmin();
    await admin.agent.put('/api/admin/site-content/footer').send({ data: footer, expectedVersion: 0 }).expect(200);
    await admin.agent.put('/api/admin/site-content/footer').send({ data: { ...footer, tagline: 'Second' }, expectedVersion: 1 }).expect(200);

    const view = await admin.agent.get('/api/admin/site-content/footer').expect(200);
    expect(view.body.history.map((h: { version: number }) => h.version)).toEqual([2, 1]);

    const restored = await admin.agent.post('/api/admin/site-content/footer/restore').send({ version: 1, expectedVersion: 2 }).expect(200);
    expect(restored.body.block).toMatchObject({ version: 3, data: footer });
    await admin.agent.post('/api/admin/site-content/footer/restore').send({ version: 99, expectedVersion: 3 }).expect(404);

    const pub = await browser(app).get('/api/site-content').expect(200);
    expect(pub.body.content.footer.tagline).toBe(footer.tagline);
  });
});
