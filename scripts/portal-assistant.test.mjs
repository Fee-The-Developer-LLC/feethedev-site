/**
 * Rules behind the assistant: which guide answers a question, the steps for
 * each task, and what is suggested next.
 *   npm run portal:test
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import './support/site-modules.mjs';

const { answer, guideById, nextUp, suggestions, taskGuide, ASSISTANT_LIMITS } =
  await import('../lib/portal/assistant.ts');
const { appGuides } = await import('../lib/portal/ai-app-steps.ts');
const { WORKSPACE_ADMIN, WORKSPACE_TASKS } =
  await import('../lib/portal/connections.ts');
const { AI_APPS, SITE_EDITOR_LIMITS } =
  await import('../lib/portal/site-editor.ts');

const task = (preset, extra = {}) => ({
  id: `task-${preset}`,
  topic: 'google-workspace',
  preset,
  title: WORKSPACE_TASKS.find((item) => item.key === preset)?.title ?? 'Task',
  details: null,
  link: null,
  doneAt: null,
  doneBy: null,
  ...extra,
});
const own = {
  id: 'own',
  name: 'Company MCP server',
  address: 'https://client.example.com/mcp',
  signIn: true,
};
const studio = {
  id: 'ftd-mcp',
  name: 'Fee The Developer MCP',
  address: 'https://studio.example.com/mcp',
  signIn: false,
};
const editor = {
  ready: true,
  publishMode: 'client',
  autoDeploy: false,
  draft: null,
};
const full = {
  hasProject: true,
  messages: true,
  unread: 0,
  tasks: WORKSPACE_TASKS.map((item) => task(item.key)),
  connectors: [studio, own],
  apps: ['chatgpt', 'muse'],
  siteEditor: editor,
  links: true,
  payments: true,
  plan: false,
  siteAnswered: true,
};
const bare = {
  hasProject: false,
  messages: false,
  unread: 0,
  tasks: null,
  connectors: [],
  apps: [],
  siteEditor: null,
  links: false,
  payments: false,
  plan: false,
  siteAnswered: null,
};
const idFor = (question, context = full) =>
  answer(question, context).guide?.id ?? null;
const words = (guide) =>
  guide.steps
    .flatMap((step) => step.parts)
    .map((part) => (typeof part === 'string' ? part : part.text))
    .join(' ');

test('plain questions reach the right guide', () => {
  const cases = {
    'connect-chatgpt:own': [
      'How do I connect ChatGPT?',
      'how do i set up chat gpt',
      'add my connector to chatgtp',
    ],
    'connect-muse:own': ['connect muse', 'link meta ai to my business'],
    'connect-grok:own': ['hook up gronk'],
    'connector-trouble': ['my chatgpt connector is not working'],
    connectors: ['what is a connector', 'how do I connect my AI apps'],
    'editor-colors': [
      'How do I change a color on my site?',
      'I want different colours on my website',
    ],
    'editor-pictures': [
      'swap the picture on my homepage',
      'replace my logo',
      'upload a new photo to my site',
    ],
    'editor-publish': ['how do I publish my draft', 'make my changes go live'],
    'editor-undo': ['undo the last change', 'I made a mistake, put it back'],
    'request-change': [
      'change the hours on my contact page',
      'update my phone number on the website',
      'I need a new page',
    ],
    'bigger-change': [
      'move my domain',
      'where do I put an api key',
      'I need a backend change',
      'redesign my whole site',
    ],
    'ask-person': [
      'I want a refund',
      'how do I cancel',
      'how much does a new page cost',
    ],
    payments: [
      'When is my next payment?',
      'how much do I owe',
      'what is my balance',
    ],
    'site-trouble': ['my website is down', 'my site is not loading'],
    'track-request': ['what is the status of my request'],
    upload: ['send you some files', 'where do I upload documents'],
    download: ['where are my files', 'download my contract pdf'],
    book: ['book a call', 'can we schedule a call'],
    todo: ['what do I need to do next', 'show my to do list'],
    'gw-sign-in': ['sign in to google', 'log into my google workspace'],
    'gw-gmail': ['where is my business email', 'open gmail'],
    'gw-calendar': ['google calender', 'accept a calendar invite'],
    'gw-drive': ['open the shared drive', 'find my google drive folder'],
    'gw-chat': ['how do I use google chat'],
    'gw-tasks': ['open google tasks'],
    'gw-password': ['I forgot my google password'],
    'gw-phone': ['get my email on my iphone'],
    'gw-2sv': ['turn on two factor authentication'],
    social: ['where is my instagram', 'post to facebook'],
    links: ['open my links'],
    analytics: ['how many people visit my site', 'site traffic'],
    message: ['send a message', 'how do I contact you'],
    account: ['sign out', 'change my profile'],
    updates: ['any news'],
    help: ['help', 'what can you do'],
  };
  const wrong = [];
  for (const [id, questions] of Object.entries(cases)) {
    for (const question of questions) {
      const got = idFor(question);
      if (got !== id) wrong.push(`${question} -> ${got}, not ${id}`);
    }
  }
  assert.deepEqual(wrong, []);
});

test('a question with no guide says so and guesses nothing', () => {
  for (const question of [
    '',
    '   ',
    '???',
    'what is the weather tomorrow',
    'write me a poem',
    'who won the game last night',
    'hello',
    '<script>alert(1)</script>',
    'constructor toString valueOf',
  ]) {
    assert.deepEqual(answer(question, full), { guide: null, related: [] });
  }
});

test('guides only cover what this dashboard has', () => {
  assert.equal(idFor('connect chatgpt', bare), null);
  assert.equal(idFor('when is my next payment', bare), null);
  assert.equal(idFor('see my to do list', bare), null);
  assert.equal(
    idFor('change a color on my site', { ...full, siteEditor: null }),
    'request-change',
  );
  assert.equal(
    idFor('change a color on my site', {
      ...full,
      siteEditor: { ...editor, ready: false },
    }),
    'editor-not-ready',
  );
});

test('the site editor steps follow who publishes and the draft', () => {
  const client = guideById('editor-colors', full);
  assert.match(words(client), /Publish to my site/);
  assert.match(client.note, /Fee The Developer then puts it live/);
  const waits = guideById('editor-colors', {
    ...full,
    siteEditor: { ...editor, publishMode: 'studio', draft: 'waiting' },
  });
  assert.doesNotMatch(words(waits), /Publish to my site/);
  assert.match(waits.note, /one draft at a time/);
  assert.match(
    guideById('editor-publish', {
      ...full,
      siteEditor: { ...editor, autoDeploy: true },
    }).note,
    /updates by itself/,
  );
  const limit = `${SITE_EDITOR_LIMITS.imageBytes / 1024 / 1024} MB`;
  assert.ok(words(guideById('editor-pictures', full)).includes(limit));
});

test('a connector guide gives that connector its own address and sign-in', () => {
  const mine = answer('connect chatgpt', full).guide;
  assert.equal(mine.steps[0].copy.text, own.address);
  assert.match(words(mine), /OAuth/);
  const named = answer('connect chatgpt to fee the developer', full).guide;
  assert.equal(named.steps[0].copy.text, studio.address);
  assert.match(words(named), /No authentication/);
  assert.deepEqual(
    appGuides(own).map((app) => app.id),
    AI_APPS.map((app) => app.id),
  );
});

test('every ready-made task has its own steps, ending in Mark done', () => {
  for (const item of WORKSPACE_TASKS) {
    const guide = taskGuide(task(item.key));
    assert.equal(guide.id, item.key);
    assert.ok(guide.steps.length >= 3, item.key);
    assert.match(words(guide), /Mark done/);
    const links = guide.steps.flatMap((step) =>
      step.parts.filter((part) => typeof part !== 'string'),
    );
    assert.ok(
      links.some((link) => link.href === item.link),
      `${item.key} opens the same address as the task`,
    );
  }
});

test('a task the studio typed uses its own words, never a guess', () => {
  const guide = taskGuide(
    task(null, {
      title: 'Connect ChatGPT and Gmail',
      details: 'Call us first.',
      link: 'https://client.example.com/a',
    }),
  );
  assert.equal(guide.id, 'task');
  assert.match(words(guide), /^Call us first\./);
  assert.equal(
    guide.steps[1].parts.find((part) => part.href).href,
    'https://client.example.com/a',
  );
  assert.equal(taskGuide(task('gone')).id, 'task');
});

test('what is next: trouble, messages, a draft, then open tasks', () => {
  const busy = {
    ...full,
    siteAnswered: false,
    unread: 2,
    siteEditor: { ...editor, draft: 'open' },
    tasks: [
      task('gw-sign-in', { doneAt: '2026-12-27T00:00:00.000Z' }),
      task('gw-gmail'),
      task('gw-drive'),
    ],
  };
  assert.deepEqual(
    nextUp(busy).map((item) => item.id),
    ['site-trouble', 'message', 'editor-publish', 'task-gw-gmail'],
  );
  assert.equal(nextUp(full).length, ASSISTANT_LIMITS.next);
  assert.deepEqual(nextUp(bare), []);
  // Not checked is not the same as down.
  assert.deepEqual(nextUp({ ...full, tasks: [], siteAnswered: null }), []);
});

test('each suggested question has a guide', () => {
  for (const context of [full, bare, { ...full, siteEditor: null }]) {
    for (const question of suggestions(context)) {
      assert.ok(answer(question, context).guide, question);
    }
  }
  assert.deepEqual(suggestions(bare), []);
});

test('a very long question is read quickly', () => {
  const started = performance.now();
  answer('google chat not working '.repeat(20_000), full);
  answer('a'.repeat(500_000), full);
  assert.ok(performance.now() - started < 500);
});

test('Google sign-in and password help name the Workspace administrator', () => {
  for (const id of ['gw-sign-in', 'gw-password']) {
    const guide = guideById(id, full);
    assert.ok(JSON.stringify(guide).includes(WORKSPACE_ADMIN), id);
  }
});
