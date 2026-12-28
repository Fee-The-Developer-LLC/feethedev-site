/**
 * Rules behind "Client site tools": the site address, what a site may report,
 * which tools can be turned on, the signed list and what admin shows.
 *   npm run portal:test
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import './support/site-modules.mjs';

const {
  SITE_SYNC_CONTRACT,
  chooseTools,
  everyTool,
  manifestBody,
  maySendAgain,
  parseSiteOrigin,
  parseSiteReport,
  signatureHeader,
  siteToolsView,
  storedReport,
  toolsOn,
} = await import('../lib/portal/site-tools.ts');

const ORIGIN = 'https://example.com';

const tool = (key, extra = {}) => ({
  key,
  name: key,
  group: 'Added services',
  about: `About ${key}.`,
  baseline: false,
  on: false,
  ready: true,
  needs: null,
  ...extra,
});

const answer = (extra = {}) => ({
  contract: SITE_SYNC_CONTRACT,
  site: ORIGIN,
  template: 'local-service',
  version: '0.1.0',
  seq: 0,
  unknown: [],
  tools: [
    tool('google-workspace', { group: 'Workspace', baseline: true, on: true }),
    tool('email', { needs: 'RESEND_API_KEY', ready: false }),
    tool('payments'),
    tool('idea-board', { group: 'Owner dashboards' }),
  ],
  ...extra,
});

const row = (extra = {}) => ({
  client_id: 'client-1',
  origin: ORIGIN,
  tools_on: '[]',
  seq: 0,
  report: null,
  reported_at: null,
  sent_at: null,
  send_error: null,
  created_at: '2026-12-27T00:00:00.000Z',
  updated_at: '2026-12-27T00:00:00.000Z',
  ...extra,
});

test('a site address is https, a real host, and nothing after it', () => {
  assert.deepEqual(parseSiteOrigin(' https://Example.com/ '), {
    ok: true,
    value: ORIGIN,
  });
  for (const bad of [
    '',
    'http://example.com',
    'example.com',
    'https://localhost',
    'https://user:pass@example.com',
    'https://example.com:8443',
    'https://example.com/admin',
    'https://example.com/?key=1',
    'https://example.com/#top',
    `https://${'a'.repeat(200)}.com`,
  ]) {
    assert.equal(parseSiteOrigin(bad).ok, false, bad);
  }
});

test('a report is taken only from the site that was asked, in this format', () => {
  assert.equal(parseSiteReport(answer(), ORIGIN).ok, true);
  assert.equal(parseSiteReport(answer({ contract: 2 }), ORIGIN).ok, false);
  assert.equal(
    parseSiteReport(answer({ site: 'https://other.example' }), ORIGIN).ok,
    false,
  );
  assert.equal(parseSiteReport(answer({ tools: 'all' }), ORIGIN).ok, false);
  assert.equal(parseSiteReport(null, ORIGIN).ok, false);
  assert.equal(parseSiteReport('<html>', ORIGIN).ok, false);
});

test('a report keeps only well-formed tools and cuts long text', () => {
  const parsed = parseSiteReport(
    answer({
      seq: 7,
      unknown: ['teleporter', 'Not A Key', 5],
      tools: [
        tool('email', { name: 'x'.repeat(500), about: 'y'.repeat(900) }),
        tool('email'),
        tool('Bad Key'),
        { name: 'no key' },
        null,
        tool('plain', { name: '', group: '', baseline: 'yes', on: 1 }),
      ],
    }),
    ORIGIN,
  );
  assert.equal(parsed.ok, true);
  const { tools, seq, unknown } = parsed.value;
  assert.deepEqual(
    tools.map((item) => item.key),
    ['email', 'plain'],
  );
  assert.equal(tools[0].name.length, 80);
  assert.equal(tools[0].about.length, 300);
  assert.deepEqual(
    [tools[1].name, tools[1].group, tools[1].baseline, tools[1].on],
    ['plain', 'Other', false, false],
  );
  assert.equal(seq, 7);
  assert.deepEqual(unknown, ['teleporter']);
});

test('only add-ons the site has can be turned on', () => {
  const report = parseSiteReport(answer(), ORIGIN).value;
  assert.deepEqual(
    chooseTools(report, [
      'payments',
      'email',
      'email',
      'google-workspace',
      'teleporter',
    ]),
    ['email', 'payments'],
  );
  assert.deepEqual(chooseTools(report, []), []);
  assert.deepEqual(everyTool(report), ['email', 'idea-board', 'payments']);
});

test('the signed text names the site, the number and the tools', () => {
  const body = JSON.parse(
    manifestBody({
      origin: ORIGIN,
      seq: 4,
      plan: ' Lifetime ',
      tools: ['email'],
    }),
  );
  assert.deepEqual(body, {
    contract: 1,
    site: ORIGIN,
    seq: 4,
    plan: 'Lifetime',
    tools: ['email'],
  });
  const ask = JSON.parse(
    manifestBody({ origin: ORIGIN, seq: 0, plan: '', tools: null }),
  );
  assert.deepEqual([ask.plan, ask.tools], [null, null]);
});

test('the signature checks out with the public key, and only for that text', async () => {
  const pair = await crypto.subtle.generateKey('Ed25519', true, [
    'sign',
    'verify',
  ]);
  const privateKey = Buffer.from(
    await crypto.subtle.exportKey('pkcs8', pair.privateKey),
  ).toString('base64');
  const body = manifestBody({
    origin: ORIGIN,
    seq: 1,
    plan: null,
    tools: ['email'],
  });
  const now = Date.UTC(2026, 11, 27, 12);
  const header = await signatureHeader(body, privateKey, now);
  const [, t, v1] = /^t=(\d+),v1=([A-Za-z0-9_-]+)$/.exec(header);
  assert.equal(Number(t), now / 1000);
  const verify = (text) =>
    crypto.subtle.verify(
      'Ed25519',
      pair.publicKey,
      Buffer.from(v1, 'base64url'),
      new TextEncoder().encode(text),
    );
  assert.equal(await verify(`${t}.${body}`), true);
  assert.equal(
    await verify(`${t}.${body.replace('example.com', 'other.example')}`),
    false,
  );
  assert.equal(await verify(`${Number(t) + 1}.${body}`), false);
});

test('admin shows what is ticked beside what the site says', () => {
  const stored = JSON.stringify(
    answer({
      seq: 3,
      tools: [
        tool('google-workspace', {
          group: 'Workspace',
          baseline: true,
          on: true,
        }),
        tool('email', { on: true, needs: 'RESEND_API_KEY', ready: false }),
        tool('payments'),
        tool('idea-board', { group: 'Owner dashboards', on: true }),
      ],
    }),
  );
  const site = row({
    tools_on: '["email","idea-board"]',
    seq: 3,
    report: stored,
  });
  const view = siteToolsView(site, storedReport(site));
  assert.deepEqual(
    view.groups.map((group) => group.label),
    ['Workspace', 'Added services', 'Owner dashboards'],
  );
  assert.deepEqual(
    [view.onCount, view.addOnCount, view.waiting, view.delivered],
    [2, 3, 1, true],
  );
  assert.equal(view.groups[0].items[0].ticked, true, 'baseline counts as on');

  const behind = row({
    tools_on: '["email","idea-board","payments"]',
    seq: 4,
    report: stored,
  });
  assert.equal(siteToolsView(behind, storedReport(behind)).delivered, false);
  const failed = { ...site, send_error: 'The site could not be reached.' };
  assert.equal(siteToolsView(failed, storedReport(failed)).delivered, false);
  const never = row({ report: JSON.stringify(answer()) });
  assert.equal(siteToolsView(never, storedReport(never)).delivered, false);
});

test('a stored report or list that no longer reads counts as none', () => {
  assert.equal(storedReport(row()), null);
  assert.equal(storedReport(row({ report: '{' })), null);
  assert.equal(
    storedReport(
      row({
        origin: 'https://moved.example',
        report: JSON.stringify(answer()),
      }),
    ),
    null,
  );
  assert.deepEqual(toolsOn(row({ tools_on: '{' })), []);
  assert.deepEqual(toolsOn(row({ tools_on: '"email"' })), []);
  assert.deepEqual(toolsOn(row({ tools_on: '["email",5]' })), ['email']);
});

test('a site can ask for its list again once a minute', () => {
  const now = Date.UTC(2026, 11, 27, 12);
  assert.equal(maySendAgain(null, now), true);
  assert.equal(maySendAgain(new Date(now - 59_000).toISOString(), now), false);
  assert.equal(maySendAgain(new Date(now - 60_000).toISOString(), now), true);
  assert.equal(maySendAgain('not a date', now), true);
});
