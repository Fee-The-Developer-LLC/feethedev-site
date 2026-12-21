/**
 * Rules behind "Your services" on the client dashboard, run against the real
 * price list and artwork manifest.
 *   npm run portal:test
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import {
  ASSIGNABLE_LINES,
  FTD_MCP_URL,
  MCP_SERVICES,
  buildServiceCards,
  parseServiceInput,
  serviceArt,
  suggestServices,
} from '../lib/portal/services.ts';

const json = (path) =>
  JSON.parse(fs.readFileSync(new URL(path, import.meta.url)));
const catalog = json('../lib/pricing-catalog.json');
const assets = json('../lib/asset-library.json');
const active = catalog.items.filter((item) => item.status === 'active');

const factsFor = (key) => {
  const item = active.find((entry) => entry.slug === key);
  return (
    item && {
      name: item.name,
      line: item.line,
      description: item.description,
      includes: item.includes,
      price: `$${item.amountCents / 100}`,
      upkeep: item.requires ? `+ ${item.requires}` : null,
      href: `/services/${item.slug}`,
    }
  );
};

let next = 0;
const row = (service_key, extra = {}) => ({
  id: `row-${++next}`,
  submission_id: `sub-${next}`,
  client_id: 'c1',
  service_key,
  service_name: 'Saved name',
  title: null,
  status: 'active',
  link_url: null,
  features: null,
  note: null,
  created_at: '',
  updated_at: '',
  ...extra,
});
const project = (site_url, status = 'live') => ({ site_url, status });
const cards = (rows, projects = []) =>
  buildServiceCards(rows, projects, factsFor);
const suggested = (rows, projects = []) =>
  suggestServices(rows, projects, factsFor).map((s) => s.key);
const input = (extra = {}) => ({
  serviceKey: 'ai-plugin-claude',
  title: '',
  status: 'active',
  link: '',
  features: '',
  note: '',
  ...extra,
});

test('cards run assigned services, then the MCP, then the website', () => {
  const list = cards(
    [row('ai-plugin-claude'), row('cloud-management')],
    [project('https://a.test')],
  );
  assert.deepEqual(
    list.map((c) => c.name),
    [
      'Claude Plugin Package',
      'Cloud Management',
      'Fee The Developer MCP',
      'Website',
    ],
  );
});

test('everyone gets the MCP card, marked Included and never Connected', () => {
  const [mcp] = cards([]);
  assert.equal(mcp.status.label, 'Included');
  assert.deepEqual(mcp.action, {
    kind: 'connect',
    address: FTD_MCP_URL,
    signIn: false,
  });
});

test('ended services are hidden and the other statuses use plain words', () => {
  const list = cards([
    row('ai-plugin-claude', { status: 'setup' }),
    row('ai-plugin-gemini', { status: 'active' }),
    row('cloud-management', { status: 'paused' }),
    row('ai-plugin-github', { status: 'ended' }),
  ]);
  assert.deepEqual(
    list.slice(0, -1).map((c) => c.status.label),
    ['Being set up', 'Active', 'Paused'],
  );
});

test('features fall back from typed, to included, to the description', () => {
  const [typed, included, described] = cards([
    row('ai-plugin-claude', { features: 'Quote skill\nBrand voice' }),
    row('ai-plugin-claude'),
    row('cloud-management'),
  ]);
  assert.deepEqual(typed.features, ['Quote skill', 'Brand voice']);
  assert.equal(typed.description, null);
  assert.equal(included.features.length, 4);
  assert.deepEqual(described.features, []);
  assert.equal(described.description, factsFor('cloud-management').description);
});

test('the button matches the service and whether it has a link', () => {
  const link_url = 'https://a.test/mcp';
  const actions = cards([
    row('mcp-public', { link_url }),
    row('mcp-private', { link_url }),
    row('mcp-private', { status: 'setup' }),
    row('ai-plugin-claude', { link_url }),
    row('ai-plugin-claude'),
  ]).map((c) => c.action);
  assert.deepEqual(actions.slice(0, 5), [
    { kind: 'connect', address: link_url, signIn: false },
    { kind: 'connect', address: link_url, signIn: true },
    { kind: 'ask' },
    { kind: 'open', href: link_url, label: 'Open' },
    { kind: 'ask' },
  ]);
});

test('a custom title wins, and a retired service keeps its saved name', () => {
  const [custom, retired] = cards([
    row('ai-plugin-claude', { title: 'Quote plugin' }),
    row('no-longer-sold'),
  ]);
  assert.equal(custom.name, 'Quote plugin');
  assert.equal(retired.name, 'Saved name');
  assert.deepEqual(retired.features, []);
});

test('one website shows its address, with an honest status', () => {
  const site = (status) =>
    cards([], [project('https://www.a.test/', status)]).at(-1);
  assert.equal(site('live').status.label, 'Live');
  assert.equal(site('care').status.label, 'Live');
  assert.equal(site('build').status.label, 'In progress');
  assert.equal(site('live').description, 'a.test');
  assert.deepEqual(site('live').action, {
    kind: 'open',
    href: 'https://www.a.test/',
    label: 'Visit',
  });
});

test('several websites become one card with a count', () => {
  const card = cards(
    [],
    [
      project('https://a.test'),
      project('https://b.test', 'build'),
      project(null),
    ],
  ).at(-1);
  assert.equal(card.name, 'Websites');
  assert.equal(card.description, '2 websites');
  assert.equal(card.status.label, '1 of 2 live');
  assert.deepEqual(card.action, { kind: 'projects' });
});

test('two projects for the same website count once', () => {
  const list = cards(
    [],
    [project('https://a.test', 'build'), project('https://www.a.test/')],
  );
  assert.equal(list.length, 2);
  assert.equal(list[1].name, 'Website');
  assert.equal(list[1].status.label, 'Live');
});

test('no usable site link means no website card', () => {
  assert.equal(cards([], [project(null), project('https://')]).length, 1);
  assert.equal(cards([], [project('javascript:alert(1)')]).length, 1);
});

test('suggests the first three, in order, with price and upkeep', () => {
  const list = suggestServices([], [], factsFor);
  assert.deepEqual(
    list.map((s) => s.key),
    [
      'ai-plugin-claude',
      'ai-plugin-chatgpt',
      'website-maintenance-and-support',
    ],
  );
  assert.equal(list[0].price, '$150');
  assert.equal(list[0].upkeep, '+ ai-plugin-claude-maintenance');
  assert.equal(list[0].href, '/services/ai-plugin-claude');
});

test('skips what the client has, unless it ended', () => {
  for (const status of ['setup', 'active', 'paused']) {
    assert.ok(
      !suggested([row('ai-plugin-claude', { status })]).includes(
        'ai-plugin-claude',
      ),
    );
  }
  assert.ok(
    suggested([row('ai-plugin-claude', { status: 'ended' })]).includes(
      'ai-plugin-claude',
    ),
  );
});

test('All-Platform covers the single plugins', () => {
  assert.deepEqual(suggested([row('ai-plugin-all-platforms')]), [
    'website-maintenance-and-support',
    'google-business-profile-setup',
    'business-analytics-dashboard',
  ]);
});

test('any care plan or an ongoing care project covers maintenance', () => {
  const key = 'website-maintenance-and-support';
  assert.ok(!suggested([row('fee-developer-protection')]).includes(key));
  assert.ok(!suggested([], [project(null, 'care')]).includes(key));
  assert.ok(suggested([], [project(null, 'live')]).includes(key));
  assert.ok(
    suggested([row('fee-developer-protection', { status: 'ended' })]).includes(
      key,
    ),
  );
});

test('offers nothing when services or projects could not be read', () => {
  assert.deepEqual(suggestServices(null, [], factsFor), []);
  assert.deepEqual(suggestServices([], null, factsFor), []);
  assert.deepEqual(
    buildServiceCards(null, null, factsFor).map((c) => c.id),
    ['ftd-mcp'],
  );
});

test('never suggests something that is not on the price list', () => {
  assert.deepEqual(
    suggestServices([], [], () => undefined),
    [],
  );
});

test('accepts a full form and tidies the features', () => {
  const result = parseServiceInput(
    input({
      title: ' Quote plugin ',
      link: 'https://a.test/x?tab=1',
      features: ' One \r\n\r\nTwo\n',
      note: 'Hi',
    }),
  );
  assert.deepEqual(result, {
    ok: true,
    value: {
      title: 'Quote plugin',
      status: 'active',
      link: 'https://a.test/x?tab=1',
      features: 'One\nTwo',
      note: 'Hi',
    },
  });
});

test('blank optional fields are stored as nothing', () => {
  const { value } = parseServiceInput(input());
  assert.deepEqual(value, {
    title: null,
    status: 'active',
    link: null,
    features: null,
    note: null,
  });
});

test('refuses links that are not https or that carry a login', () => {
  for (const link of [
    'http://a.test',
    'javascript:alert(1)',
    'a.test',
    'https:a.test',
    'https:/a.test/mcp',
    'https://user:pass@a.test',
    'https://user@a.test',
  ]) {
    assert.equal(parseServiceInput(input({ link })).ok, false, link);
  }
});

test('refuses an MCP address that could carry a key', () => {
  for (const link of ['https://a.test/mcp?key=1', 'https://a.test/mcp#tok']) {
    const result = parseServiceInput(input({ serviceKey: 'mcp-public', link }));
    assert.equal(result.ok, false, link);
    assert.ok(!result.message.includes('a.test'));
  }
});

test('an MCP server needs its address once it is active', () => {
  const mcp = (extra) =>
    parseServiceInput(input({ serviceKey: 'mcp-private', ...extra }));
  assert.equal(mcp().ok, false);
  assert.equal(mcp({ status: 'setup' }).ok, true);
  assert.equal(mcp({ status: 'ended' }).ok, true);
  assert.equal(mcp({ link: 'https://a.test/mcp' }).ok, true);
});

test('refuses anything over the limits instead of cutting it', () => {
  const lines = (count, length = 5) =>
    Array.from({ length: count }, () => 'x'.repeat(length)).join('\n');
  const ok = (extra) => parseServiceInput(input(extra)).ok;
  assert.ok(ok({ title: 'x'.repeat(120), note: 'x'.repeat(300) }));
  assert.ok(ok({ features: lines(12, 120) }));
  assert.ok(!ok({ title: 'x'.repeat(121) }));
  assert.ok(!ok({ note: 'x'.repeat(301) }));
  assert.ok(!ok({ features: lines(13) }));
  assert.ok(!ok({ features: lines(1, 121) }));
  assert.ok(!ok({ link: `https://a.test/${'x'.repeat(500)}` }));
  assert.ok(!ok({ status: 'live' }));
});

test('every service King Fee can assign has artwork without people', () => {
  const keys = [
    ...active
      .filter((item) => ASSIGNABLE_LINES.includes(item.line))
      .map((item) => [item.slug, item.line]),
    ...MCP_SERVICES.map((service) => [service.key, undefined]),
    ['no-longer-sold', undefined],
  ];
  assert.equal(keys.length, 29 + 2 + 1);
  for (const [key, line] of keys) {
    const asset = assets.find((entry) => entry.id === serviceArt(key, line));
    assert.ok(asset, key);
    assert.equal(asset.category, 'graphics', key);
  }
  for (const card of cards([], [project('https://a.test')])) {
    const asset = assets.find((entry) => entry.id === card.art);
    assert.equal(asset?.category, 'graphics', card.name);
  }
});
