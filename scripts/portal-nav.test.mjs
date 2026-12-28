/**
 * Rules behind the portal menus: what each reader is shown, that every entry
 * lands on a section the page draws, and which one is marked while reading.
 *   npm run portal:test
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';

import './support/site-modules.mjs';

const {
  ADMIN_TABS,
  CLIENT_TABS,
  adminNav,
  clientNav,
  sectionInView,
  setupNav,
  tabItems,
} = await import('../lib/portal/nav.ts');

const read = (path) =>
  fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const portal = fs
  .readdirSync(new URL('../components/portal/', import.meta.url))
  .filter((name) => name.endsWith('.tsx'));
const sourceOf = (names) =>
  names.map((name) => read(`components/portal/${name}`)).join('\n');
const clientSource = sourceOf(
  portal.filter((name) => !name.startsWith('Admin')),
);
const adminSource =
  sourceOf(portal.filter((name) => name.startsWith('Admin'))) +
  read('app/dashboard/admin/page.tsx');
const has = (source, id) => new RegExp(`\\sid="${id}"`).test(source);

const bare = {
  hasProject: false,
  newMessages: 0,
  openRequests: 0,
  openTasks: null,
  assistant: false,
  siteEditor: null,
  links: false,
  payments: false,
  plan: false,
  sharedFolder: false,
};
const full = {
  hasProject: true,
  newMessages: 2,
  openRequests: 3,
  openTasks: 4,
  assistant: true,
  siteEditor: { draft: true },
  links: true,
  payments: true,
  plan: true,
  sharedFolder: true,
};
const admin = {
  page: 'home',
  unread: 5,
  openRequests: 1,
  plans: true,
  files: true,
};
const items = (nav) => nav.flatMap((group) => group.items);
const ids = (nav) => items(nav).map((item) => item.id);

test('every client entry lands on a section of the dashboard', () => {
  for (const item of items(clientNav(full))) {
    assert.equal(item.href, `#${item.id}`);
    assert.ok(has(clientSource, item.id), `no section with id ${item.id}`);
  }
});

test('every admin entry lands on a section of studio admin', () => {
  for (const item of items(adminNav(admin))) {
    if (item.id === 'inbox') continue;
    assert.equal(item.href, `#${item.id}`);
    assert.ok(has(adminSource, item.id), `no section with id ${item.id}`);
  }
});

test('every section with an id on the admin page has an entry', () => {
  const listed = new Set(ids(adminNav(admin)));
  const sections = [...adminSource.matchAll(/<section\s+id="([^"]+)"/g)];
  assert.ok(sections.length >= 13);
  for (const [, id] of sections) assert.ok(listed.has(id), `${id} not listed`);
  // And no admin section is left without an id.
  assert.doesNotMatch(adminSource, /<section\s+aria-labelledby/);
});

test('every setup entry lands on a section', () => {
  const source = clientSource + read('app/dashboard/page.tsx');
  for (const item of setupNav({ forms: true, plan: true })) {
    assert.ok(has(source, item.id), `no section with id ${item.id}`);
  }
  assert.deepEqual(
    setupNav({ forms: false, plan: false }).map((item) => item.id),
    ['services', 'community'],
  );
});

test('a client is not shown what their dashboard does not have', () => {
  assert.deepEqual(ids(clientNav(bare)), [
    'overview',
    'messages',
    'book-time',
    'projects',
    'updates',
    'requests',
    'files',
    'services',
    'support',
  ]);
  // The website group is empty, so its title goes too.
  assert.ok(!clientNav(bare).some((group) => group.title === 'Your website'));
});

test('no client entry leads to studio admin', () => {
  for (const context of [bare, full]) {
    assert.doesNotMatch(JSON.stringify(clientNav(context)), /admin|inbox/i);
  }
});

test('ids are used once in each menu', () => {
  for (const nav of [clientNav(full), adminNav(admin)]) {
    const all = ids(nav);
    assert.equal(new Set(all).size, all.length);
  }
});

test('from the inbox, admin entries go back to the admin page', () => {
  for (const item of items(adminNav({ ...admin, page: 'inbox' }))) {
    assert.equal(
      item.href,
      item.id === 'inbox'
        ? '/dashboard/admin/inbox'
        : `/dashboard/admin#${item.id}`,
    );
  }
});

test('plans and recent files are listed only when the page draws them', () => {
  const nav = ids(adminNav({ ...admin, plans: false, files: false }));
  assert.ok(!nav.includes('plans'));
  assert.ok(!nav.includes('recent-files'));
});

test('badges count what waits, and stay away at zero', () => {
  const find = (nav, id) => items(nav).find((item) => item.id === id).badge;
  assert.deepEqual(find(clientNav(full), 'messages'), {
    text: '2',
    note: 'new',
    tone: 'new',
  });
  assert.equal(find(clientNav(full), 'requests').text, '3');
  assert.equal(find(clientNav(full), 'connections').text, '4');
  assert.equal(
    find(clientNav({ ...full, openTasks: 0 }), 'connections'),
    undefined,
  );
  assert.equal(find(clientNav(bare), 'messages'), undefined);
  assert.equal(
    find(adminNav({ ...admin, unread: 140 }), 'messages').text,
    '99+',
  );
});

test('the phone bars show four entries each, whatever is switched on', () => {
  for (const context of [bare, full]) {
    assert.deepEqual(
      tabItems(clientNav(context), CLIENT_TABS).map((item) => item.id),
      CLIENT_TABS,
    );
  }
  assert.deepEqual(
    tabItems(adminNav(admin), ADMIN_TABS).map((item) => item.id),
    ADMIN_TABS,
  );
});

test('the section being read is the last one to pass the top bar', () => {
  const boxes = [
    { id: 'projects', top: -900, bottom: -300 },
    { id: 'updates', top: -280, bottom: 400 },
    { id: 'requests', top: 420, bottom: 900 },
  ];
  assert.equal(sectionInView(boxes, 112, false), 'updates');
  // Above the first section, nothing is being read yet.
  assert.equal(
    sectionInView([{ id: 'projects', top: 300, bottom: 900 }], 112, false),
    null,
  );
  // In the gap after a section, it is still the one.
  assert.equal(
    sectionInView([{ id: 'files', top: -200, bottom: 100 }], 112, false),
    'files',
  );
  // Side by side, the one that started last.
  assert.equal(
    sectionInView(
      [
        { id: 'services', top: -500, bottom: 700 },
        { id: 'analytics', top: 40, bottom: 500 },
      ],
      112,
      false,
    ),
    'analytics',
  );
  // At the end of the page, the last section, though it is low in the window.
  assert.equal(sectionInView(boxes, 112, true), 'requests');
});
