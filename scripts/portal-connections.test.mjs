/**
 * Rules behind the Links and Connections boxes: which links and tasks the
 * admin forms accept, and what a client is shown.
 *   npm run portal:test
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import './support/site-modules.mjs';

const {
  CONNECTION_LIMITS,
  LINK_KINDS,
  TASK_TOPICS,
  WORKSPACE_ADMIN,
  WORKSPACE_TASKS,
  linksView,
  parseLink,
  parseLinkInput,
  parseTaskInput,
  shownLink,
  tasksView,
  workspaceTask,
} = await import('../lib/portal/connections.ts');
const { CLIENT_BOXES } = await import('../lib/portal/balance.ts');

let next = 0;
const link = (kind, url, extra = {}) => {
  next += 1;
  return {
    id: `link-${next}`,
    submission_id: `sub-${next}`,
    client_id: 'client-1',
    kind,
    label: null,
    url,
    removed_at: null,
    created_at: `2026-12-27T00:00:${String(next).padStart(2, '0')}.000Z`,
    ...extra,
  };
};
const task = (title, extra = {}) => {
  next += 1;
  return {
    id: `task-${next}`,
    submission_id: `sub-${next}`,
    client_id: 'client-1',
    topic: 'google-workspace',
    preset: null,
    title,
    details: null,
    link_url: null,
    done_at: null,
    done_by: null,
    removed_at: null,
    created_at: `2026-12-27T00:00:${String(next).padStart(2, '0')}.000Z`,
    ...extra,
  };
};
const project = (id, site_url, name = `Project ${id}`) => ({
  id,
  name,
  site_url,
});

test('both boxes are on the list King Fee can switch on', () => {
  const ids = CLIENT_BOXES.map((box) => box.id);
  assert.ok(ids.includes('links'));
  assert.ok(ids.includes('connections'));
});

test('a link has to be a plain https address', () => {
  assert.deepEqual(parseLink(' https://www.instagram.com/example '), {
    ok: true,
    value: 'https://www.instagram.com/example',
  });
  // The browser's own reading of the address is what gets stored.
  assert.equal(parseLink('HTTPS://Example.com').value, 'https://example.com/');
  for (const bad of [
    '',
    'instagram.com/example',
    'http://example.com',
    'javascript:alert(1)',
    'https://',
    'https://localhost',
    'https://user:secret@example.com/',
    `https://example.com/${'a'.repeat(CONNECTION_LIMITS.url)}`,
  ]) {
    const result = parseLink(bad);
    assert.equal(result.ok, false, bad);
    assert.ok(result.message.length > 0);
  }
});

test('the add-a-link form: kind from the list, name optional and capped', () => {
  assert.deepEqual(
    parseLinkInput({
      kind: 'instagram',
      label: '  Shop account ',
      url: 'https://www.instagram.com/example/',
    }),
    {
      ok: true,
      value: {
        kind: 'instagram',
        label: 'Shop account',
        url: 'https://www.instagram.com/example/',
      },
    },
  );
  assert.equal(
    parseLinkInput({ kind: 'yelp', label: '', url: 'https://yelp.com/biz/x' })
      .value.label,
    null,
  );
  assert.equal(
    parseLinkInput({ kind: 'myspace', label: '', url: 'https://a.example' }).ok,
    false,
  );
  assert.equal(
    parseLinkInput({
      kind: 'other',
      label: 'x'.repeat(CONNECTION_LIMITS.linkLabel + 1),
      url: 'https://a.example',
    }).ok,
    false,
  );
  assert.equal(
    parseLinkInput({ kind: 'other', label: '', url: 'ftp://a.example' }).ok,
    false,
  );
});

test('shown link drops the scheme, www, query and last slash', () => {
  assert.equal(
    shownLink('https://www.instagram.com/example/?hl=en#top'),
    'instagram.com/example',
  );
  assert.equal(shownLink('https://example.com/'), 'example.com');
});

test('links box: live sites first, then added links in list order', () => {
  const view = linksView(
    [
      link('yelp', 'https://www.yelp.com/biz/example'),
      link('other', 'https://book.example.com/', { label: 'Booking page' }),
      link('instagram', 'https://www.instagram.com/example/'),
      link('facebook', 'https://www.facebook.com/example', {
        removed_at: '2026-12-27T01:00:00.000Z',
      }),
    ],
    [project('p1', 'https://example.com'), project('p2', null)],
  );
  assert.equal(view.count, 4);
  assert.deepEqual(
    view.groups.map((group) => [
      group.id,
      group.items.map((item) => item.name),
    ]),
    [
      ['site', ['Website']],
      ['social', ['Instagram', 'Yelp']],
      ['other', ['Booking page']],
    ],
  );
  assert.equal(view.groups[0].items[0].shown, 'example.com');
  assert.equal(view.groups[0].items[0].id, 'site-p1');
});

test('links box: several sites are named, and a repeat of one is left out', () => {
  const view = linksView(
    [
      link('website', 'https://www.example.com/'),
      link('website', 'https://shop.example.com/', { label: 'Shop' }),
    ],
    [
      project('p1', 'https://example.com', 'Main site'),
      project('p2', 'https://second.example.com', 'Second site'),
    ],
  );
  assert.deepEqual(
    view.groups[0].items.map((item) => item.name),
    ['Main site', 'Second site', 'Shop'],
  );
});

test('links box: a site shows once however many projects were done on it', () => {
  const view = linksView(
    [],
    [
      project('p1', 'https://example.com', 'Website build'),
      project('p2', 'https://www.example.com/', 'Spring redesign'),
      project('p3', 'https://example.com', 'Care plan'),
    ],
  );
  assert.equal(view.count, 1);
  assert.equal(view.groups[0].items[0].name, 'Website');
  assert.equal(view.groups[0].items[0].id, 'site-p1');
  assert.equal(view.groups[0].items[0].url, 'https://example.com/');
});

test('links box: a site address that breaks the link rules is left out', () => {
  const view = linksView(
    [],
    [
      project('p1', 'https://user:secret@staging.example.com/'),
      project('p2', 'https://'),
      project('p3', 'http://example.com'),
      project('p4', 'https://example.com'),
    ],
  );
  assert.deepEqual(
    view.groups.flatMap((group) => group.items.map((item) => item.url)),
    ['https://example.com/'],
  );
});

test('links box: a website link to another page of the site still shows', () => {
  const view = linksView(
    [
      link('website', 'https://example.com/#book', { label: 'Booking' }),
      link('website', 'https://example.com/?page=menu', { label: 'Menu' }),
      link('website', 'https://example.com/Menu', { label: 'Menu page' }),
      link('website', 'https://www.example.com', { label: 'Same page' }),
      link('other', 'https://example.com/', { label: 'Kept as typed' }),
    ],
    [project('p1', 'https://example.com')],
  );
  assert.deepEqual(
    view.groups.map((group) => group.items.map((item) => item.name)),
    [['Website', 'Booking', 'Menu', 'Menu page'], ['Kept as typed']],
  );
});

test('links box: nothing to show gives no groups', () => {
  assert.deepEqual(linksView([], [project('p1', null)]), {
    groups: [],
    count: 0,
  });
});

test('links box: a kind that left the list still shows under more links', () => {
  const view = linksView([link('myspace', 'https://myspace.example/x')], []);
  assert.equal(view.groups[0].id, 'other');
  assert.equal(view.groups[0].items[0].name, 'Link');
});

test('the add-a-task form', () => {
  assert.deepEqual(
    parseTaskInput({
      topic: 'google-workspace',
      title: ' Accept the shared drive invite ',
      details: '',
      link: '',
    }),
    {
      ok: true,
      value: {
        topic: 'google-workspace',
        title: 'Accept the shared drive invite',
        details: null,
        link: null,
      },
    },
  );
  const withLink = parseTaskInput({
    topic: 'other',
    title: 'Read the guide',
    details: 'Ten minutes.',
    link: 'https://example.com/guide',
  });
  assert.equal(withLink.value.link, 'https://example.com/guide');
  assert.equal(withLink.value.details, 'Ten minutes.');

  const bad = [
    { topic: 'nope', title: 'Do the thing', details: '', link: '' },
    { topic: 'other', title: 'ab', details: '', link: '' },
    // Two characters to the database, though four units to JavaScript.
    { topic: 'other', title: '👍👍', details: '', link: '' },
    {
      topic: 'other',
      title: 'x'.repeat(CONNECTION_LIMITS.taskTitle + 1),
      details: '',
      link: '',
    },
    {
      topic: 'other',
      title: 'Do the thing',
      details: 'x'.repeat(CONNECTION_LIMITS.taskDetails + 1),
      link: '',
    },
    { topic: 'other', title: 'Do the thing', details: '', link: 'example.com' },
  ];
  for (const input of bad) assert.equal(parseTaskInput(input).ok, false);
});

test('tasks: to do under its topic, done newest first, removed left out', () => {
  const view = tasksView([
    task('Sign in'),
    task('Add the connector', { topic: 'ai-apps' }),
    task('Open the drive', {
      done_at: '2026-12-28T10:00:00.000Z',
      done_by: 'client',
    }),
    task('Open Gmail', {
      done_at: '2026-12-29T10:00:00.000Z',
      done_by: 'studio',
    }),
    task('Old task', { removed_at: '2026-12-27T02:00:00.000Z' }),
    task('From an old topic', { topic: 'retired-topic' }),
  ]);
  assert.equal(view.total, 5);
  assert.equal(view.doneCount, 2);
  assert.deepEqual(
    view.groups.map((group) => [
      group.label,
      group.items.map((item) => item.title),
    ]),
    [
      ['Google Workspace', ['Sign in']],
      ['AI apps', ['Add the connector']],
      ['Other', ['From an old topic']],
    ],
  );
  assert.deepEqual(
    view.done.map((item) => [item.title, item.doneBy]),
    [
      ['Open Gmail', 'studio'],
      ['Open the drive', 'client'],
    ],
  );
});

test('tasks: none gives an empty view', () => {
  assert.deepEqual(tasksView([]), {
    groups: [],
    done: [],
    total: 0,
    doneCount: 0,
  });
});

test('the ready-made Google Workspace tasks pass the same rules as typed ones', () => {
  const keys = WORKSPACE_TASKS.map((item) => item.key);
  assert.equal(new Set(keys).size, keys.length);
  for (const item of WORKSPACE_TASKS) {
    const parsed = parseTaskInput({
      topic: 'google-workspace',
      title: item.title,
      details: item.details,
      link: item.link,
    });
    assert.equal(parsed.ok, true, item.key);
    assert.equal(parsed.value.link, item.link, item.key);
    assert.match(new URL(item.link).hostname, /(^|\.)google\.com$/, item.key);
    assert.equal(workspaceTask(item.key), item);
  }
  assert.equal(workspaceTask('gw-nope'), undefined);
});

test('the sign-in task names the Google Workspace administrator', () => {
  assert.match(WORKSPACE_ADMIN, /^[^\s@]+@[^\s@]+\.[^\s@]+$/);
  const { details } = workspaceTask('gw-sign-in');
  assert.ok(details.includes(WORKSPACE_ADMIN));
  assert.match(details, /Never send anyone your password/);
});

test('kind and topic ids fit the database columns', () => {
  for (const item of [...LINK_KINDS, ...TASK_TOPICS]) {
    assert.match(item.id, /^[a-z0-9-]{1,40}$/);
  }
});
