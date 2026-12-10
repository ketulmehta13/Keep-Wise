// Navigation helpers: active section, More menu, old search URLs, onboarding checklist.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAIN_NAV,
  checklistStatus,
  isActiveSection,
  legacySearchRedirect,
  moreMenu,
  searchTarget,
} from '../src/lib/nav.ts';

test('main navigation is exactly the five sections, in order', () => {
  assert.deepEqual(
    MAIN_NAV.map((n) => n.label),
    ['Save', 'Library', 'Search', 'Ask', 'Collections'],
  );
});

test('Library stays active on its tabs and item pages, not elsewhere', () => {
  for (const p of ['/app', '/app/', '/app/favourites', '/app/archive', '/app/tags', '/app/items/abc', '/app/items/abc/read']) {
    assert.equal(isActiveSection('library', p), true, p);
  }
  for (const p of ['/app/search', '/app/ask', '/app/collections', '/app/settings']) {
    assert.equal(isActiveSection('library', p), false, p);
  }
  assert.equal(isActiveSection('collections', '/app/collections'), true);
  assert.equal(isActiveSection('collections', '/app/collections/123'), true);
  assert.equal(isActiveSection('save', '/app'), false);
});

test('More menu holds the moved features; Admin only for admins', () => {
  const user = moreMenu('user').map((i) => i.key);
  assert.deepEqual(user, ['review', 'offline', 'import', 'sharing', 'privacy', 'settings']);
  assert.ok(!user.includes('admin'));
  assert.equal(moreMenu('admin').at(-1)?.to, '/app/admin');
  assert.ok(!moreMenu(undefined).some((i) => i.key === 'admin'));
});

test('old /app?q= links redirect to the search page, keeping other params', () => {
  assert.equal(legacySearchRedirect('/app', '?q=react&mode=keyword'), '/app/search?q=react&mode=keyword');
  assert.equal(legacySearchRedirect('/app/', '?q=x'), '/app/search?q=x');
  assert.equal(legacySearchRedirect('/app', '?tag=dev'), null);
  assert.equal(legacySearchRedirect('/app', ''), null);
  assert.equal(legacySearchRedirect('/app/favourites', '?q=x'), null);
});

test('top-bar search stays scoped on favourites/archive/collections, otherwise opens /app/search', () => {
  assert.equal(searchTarget('/app', '', 'sleep'), '/app/search?q=sleep');
  assert.equal(searchTarget('/app/ask', '?x=1', 'sleep'), '/app/search?q=sleep');
  assert.equal(searchTarget('/app/favourites', '?type=link', 'sleep'), '/app/favourites?type=link&q=sleep');
  assert.equal(searchTarget('/app/collections/42', '?q=old', ''), '/app/collections/42');
  assert.equal(searchTarget('/app/search', '?q=a&mode=keyword', 'b'), '/app/search?q=b&mode=keyword');
  assert.equal(searchTarget('/app/tags', '', ''), '/app/search');
});

test('checklist shows for active users until done or dismissed', () => {
  const base = { active: true, saved: false, searched: false, asked: false, dismissed: false };
  assert.deepEqual(checklistStatus(base), { show: true, done: 0, total: 3 });
  assert.equal(checklistStatus({ ...base, saved: true, searched: true }).done, 2);
  assert.equal(checklistStatus({ ...base, saved: true, searched: true, asked: true }).show, false);
  assert.equal(checklistStatus({ ...base, dismissed: true }).show, false);
  assert.equal(checklistStatus({ ...base, active: false }).show, false);
  assert.equal(checklistStatus(undefined).show, false);
});
