import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scrubEvent, stripQuery } from '../src/lib/sentryScrub.ts';

test('stripQuery removes search text and fragments', () => {
  assert.equal(stripQuery('https://app.test/app/search?q=my%20secret'), 'https://app.test/app/search');
  assert.equal(stripQuery('/reset-password#token'), '/reset-password');
  assert.equal(stripQuery('/app'), '/app');
});

test('scrubEvent keeps only the user id, page path and user agent', () => {
  const out = scrubEvent({
    request: {
      url: 'https://app.test/app/search?q=private',
      headers: { 'User-Agent': 'Firefox', Cookie: 'kw=1', Referer: 'https://app.test/?q=x' },
      cookies: { kw: '1' },
      data: 'body',
      query_string: 'q=private',
    },
    user: { id: 'u1', email: 'me@example.com', ip_address: '1.2.3.4' },
    breadcrumbs: [
      { category: 'console', message: 'note text' },
      { category: 'ui.click', message: 'button "Delete my diary"' },
      { category: 'navigation', data: { from: '/app?q=a', to: '/app/search?q=b' } },
      { category: 'fetch', data: { url: '/api/search?q=c', method: 'GET', body: 'x' } },
    ],
    transaction: '/app/search?q=private',
  });
  assert.deepEqual(out.user, { id: 'u1' });
  assert.deepEqual(out.request, { url: 'https://app.test/app/search', headers: { 'User-Agent': 'Firefox' } });
  assert.deepEqual(out.breadcrumbs, [
    { category: 'navigation', data: { from: '/app', to: '/app/search' } },
    { category: 'fetch', data: { url: '/api/search', method: 'GET' } },
  ]);
  assert.equal(out.transaction, '/app/search');
  const json = JSON.stringify(out);
  for (const leak of ['private', 'me@example.com', 'diary', 'note text', 'kw=1', '1.2.3.4']) assert.ok(!json.includes(leak), leak);
});

test('scrubEvent drops a user without an id', () => {
  assert.equal(scrubEvent({ user: { email: 'me@example.com' } }).user, undefined);
});
