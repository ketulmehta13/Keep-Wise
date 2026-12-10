// Navigation helpers: active section, More menu, old Search page URLs, onboarding checklist.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAIN_NAV,
  checklistStatus,
  LIBRARY_VIEWS,
  isActiveSection,
  isSidebarLibraryActive,
  isFooterActive,
  moreMenu,
  sidebarFooter,
  sidebarMore,
  searchPageRedirect,
  searchTarget,
} from '../src/lib/nav.ts';

test('main navigation is exactly Save, Library and Collections (no Search or Ask)', () => {
  assert.deepEqual(
    MAIN_NAV.map((n) => n.label),
    ['Save', 'Library', 'Collections'],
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

test('sidebar: Favourites, Archive and Tags are their own pages; Library highlights only its list and items', () => {
  assert.deepEqual(LIBRARY_VIEWS.map((v) => v.to), ['/app/favourites', '/app/archive', '/app/tags']);
  for (const p of ['/app', '/app/', '/app/items/abc', '/app/items/abc/read']) assert.equal(isSidebarLibraryActive(p), true, p);
  for (const p of ['/app/favourites', '/app/archive', '/app/tags', '/app/collections']) assert.equal(isSidebarLibraryActive(p), false, p);
});

test('More menu holds the moved features; Admin only for admins', () => {
  const user = moreMenu('user').map((i) => i.key);
  assert.deepEqual(user, ['review', 'offline', 'trash', 'import', 'sharing', 'privacy', 'settings']);
  assert.ok(!user.includes('admin'));
  assert.equal(moreMenu('admin').at(-1)?.to, '/app/admin');
  assert.ok(!moreMenu(undefined).some((i) => i.key === 'admin'));
});

test('sidebar More list: the account pages under Collections, without Settings or Admin', () => {
  assert.deepEqual(
    sidebarMore().map((i) => i.label),
    ['Highlight review', 'Offline reading', 'Trash', 'Import & export', 'Public & shared collections', 'Privacy'],
  );
});

test('sidebar footer: Settings for everyone, Admin only for admins', () => {
  assert.deepEqual(sidebarFooter('user').map((i) => i.label), ['Settings']);
  assert.deepEqual(sidebarFooter(undefined).map((i) => i.label), ['Settings']);
  assert.deepEqual(sidebarFooter('admin').map((i) => i.to), ['/app/settings', '/app/admin']);
  assert.equal(isFooterActive('/app/settings', '/app/settings'), true);
  assert.equal(isFooterActive('/app/admin', '/app/admin/users'), true);
  assert.equal(isFooterActive('/app/settings', '/app/settingsx'), false);
  assert.equal(isFooterActive('/app/admin', '/app'), false);
});

test('old Search page links open the Library filtered by the same words', () => {
  assert.equal(searchPageRedirect('?q=react&mode=keyword'), '/app?q=react');
  assert.equal(searchPageRedirect('?q=x&type=link'), '/app?q=x&type=link');
  assert.equal(searchPageRedirect(''), '/app');
});

test('top-bar search filters the current list on Library/favourites/archive/collections, otherwise the Library', () => {
  assert.equal(searchTarget('/app', '?type=link', 'sleep'), '/app?type=link&q=sleep');
  assert.equal(searchTarget('/app/', '', 'sleep'), '/app/?q=sleep');
  assert.equal(searchTarget('/app/ask', '?x=1', 'sleep'), '/app?q=sleep');
  assert.equal(searchTarget('/app/favourites', '?type=link', 'sleep'), '/app/favourites?type=link&q=sleep');
  assert.equal(searchTarget('/app/collections/42', '?q=old', ''), '/app/collections/42');
  assert.equal(searchTarget('/app/tags', '', ''), '/app');
  assert.equal(searchTarget('/app/items/9', '', 'bread'), '/app?q=bread');
});

test('checklist shows for active users until done or dismissed', () => {
  const base = { active: true, saved: false, dismissed: false };
  assert.deepEqual(checklistStatus(base), { show: true, done: 0, total: 1 });
  assert.equal(checklistStatus({ ...base, saved: true }).show, false);
  assert.equal(checklistStatus({ ...base, dismissed: true }).show, false);
  assert.equal(checklistStatus({ ...base, active: false }).show, false);
  assert.equal(checklistStatus(undefined).show, false);
});
