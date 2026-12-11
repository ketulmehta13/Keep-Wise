import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SITE_CONTENT,
  announcementErrors,
  announcementId,
  fillYear,
  footerErrors,
  isInternalUrl,
  isSafeUrl,
  normalizeSiteContent,
} from '../src/lib/siteContent.ts';

test('isSafeUrl allows https, mailto and site paths only', () => {
  for (const ok of ['https://github.com/x', 'mailto:hi@example.com', '/privacy', '/'])
    assert.equal(isSafeUrl(ok), true, ok);
  for (const bad of ['javascript:alert(1)', 'JavaScript:alert(1)', 'data:text/html,x', 'http://x.com', '//evil.com', 'privacy', '', 'https://a b'])
    assert.equal(isSafeUrl(bad), false, bad);
});

test('isInternalUrl tells site paths from outside links', () => {
  assert.equal(isInternalUrl('/privacy'), true);
  assert.equal(isInternalUrl('//evil.com'), false);
  assert.equal(isInternalUrl('https://x.com'), false);
});

test('fillYear replaces {year}', () => {
  assert.equal(fillYear('© {year} KeepWise', new Date('2026-05-01')), '© 2026 KeepWise');
});

test('normalizeSiteContent falls back to defaults and drops unsafe links', () => {
  assert.deepEqual(normalizeSiteContent(undefined), DEFAULT_SITE_CONTENT);
  assert.deepEqual(normalizeSiteContent({ footer: 'nope', announcement: null }), DEFAULT_SITE_CONTENT);
  const c = normalizeSiteContent({
    footer: { tagline: 'Hi', copyright: 'C', links: [{ label: 'Bad', url: 'javascript:x' }, { label: '', url: '/a' }, { label: 'Ok', url: '/ok' }] },
    announcement: { enabled: true, message: '  ', tone: 'loud', linkLabel: 'x', linkUrl: 'javascript:x' },
  });
  assert.deepEqual(c.footer.links, [{ label: 'Ok', url: '/ok' }]);
  assert.deepEqual(c.footer.columns, DEFAULT_SITE_CONTENT.footer.columns); // older saves have no columns
  const withCols = normalizeSiteContent({ footer: { columns: [{ title: '', links: [] }, { title: 'Social', links: [{ label: 'X', url: 'javascript:x' }] }] } });
  assert.deepEqual(withCols.footer.columns, [{ title: 'Social', links: [] }]);
  assert.equal(c.announcement.enabled, false); // empty message never shows
  assert.equal(c.announcement.tone, 'info');
  assert.equal(c.announcement.linkUrl, '');
  assert.equal(c.announcement.linkLabel, '');
});

test('announcementId changes when the message changes', () => {
  const a = announcementId({ message: 'Maintenance tonight', linkUrl: '' });
  assert.equal(a, announcementId({ message: 'Maintenance tonight', linkUrl: '' }));
  assert.notEqual(a, announcementId({ message: 'Maintenance tomorrow', linkUrl: '' }));
});

test('footerErrors flags bad rows by index', () => {
  assert.deepEqual(footerErrors(DEFAULT_SITE_CONTENT.footer), {});
  const e = footerErrors({
    tagline: '',
    copyright: '',
    links: [{ label: 'Ok', url: '/ok' }, { label: '', url: 'javascript:x' }],
    columns: [{ title: '', links: [{ label: 'X', url: 'http://insecure' }] }],
  });
  assert.deepEqual(Object.keys(e).sort(), ['columns.0.links.0.url', 'columns.0.title', 'links.1.label', 'links.1.url']);
});

test('announcementErrors needs a message to turn on and both link parts', () => {
  const base = DEFAULT_SITE_CONTENT.announcement;
  assert.deepEqual(announcementErrors(base), {});
  assert.ok(announcementErrors({ ...base, enabled: true }).message);
  assert.ok(announcementErrors({ ...base, message: 'Hi', linkLabel: 'More' }).linkUrl);
  assert.ok(announcementErrors({ ...base, message: 'Hi', linkUrl: '/x' }).linkLabel);
  assert.deepEqual(announcementErrors({ ...base, enabled: true, message: 'Hi', linkLabel: 'More', linkUrl: '/x' }), {});
});
