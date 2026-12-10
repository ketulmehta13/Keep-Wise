// Bookmarklet and popup URL for saving from any page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bookmarkletCode, clipUrl } from '../src/lib/clip.ts';

test('popup URL carries url, title and selected text, trimmed', () => {
  const u = new URL(clipUrl('https://keep.example', { url: 'https://a.com/x?y=1&z=2', title: 'T', text: 'x'.repeat(5000) }));
  assert.equal(u.origin + u.pathname, 'https://keep.example/app/clip');
  assert.equal(u.searchParams.get('url'), 'https://a.com/x?y=1&z=2');
  assert.equal(u.searchParams.get('title'), 'T');
  assert.equal(u.searchParams.get('text')!.length, 4000);
  assert.equal(new URL(clipUrl('https://keep.example', {})).search, '');
});

test('bookmarklet opens the popup for the current page', () => {
  const code = bookmarkletCode('https://keep.example');
  assert.ok(code.startsWith('javascript:'));
  assert.ok(!code.includes('\n'));
  // Run it against a fake page.
  const opened: string[] = [];
  const fakeLocation = { href: 'https://news.example/story' };
  const run = new Function('location', 'document', 'getSelection', 'open', code.slice('javascript:'.length));
  run(fakeLocation, { title: 'A story' }, () => '  picked words ', (u: URL) => {
    opened.push(String(u));
    return {};
  });
  const u = new URL(opened[0]!);
  assert.equal(u.origin + u.pathname, 'https://keep.example/app/clip');
  assert.equal(u.searchParams.get('url'), 'https://news.example/story');
  assert.equal(u.searchParams.get('title'), 'A story');
  assert.equal(u.searchParams.get('text'), 'picked words');
});

test('blocked popups fall back to opening in the tab', () => {
  const code = bookmarkletCode('https://keep.example');
  const loc = { href: 'https://news.example/' };
  new Function('location', 'document', 'getSelection', 'open', code.slice('javascript:'.length))(loc, { title: '' }, () => '', () => null);
  assert.ok(String(loc.href).startsWith('https://keep.example/app/clip?url='));
});
