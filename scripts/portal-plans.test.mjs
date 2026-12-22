/**
 * Rules behind the plan panel, plugin upkeep and "Needs attention", run against
 * the real price list.
 *   npm run portal:test
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import './support/site-modules.mjs';

const {
  attention,
  buildPlanView,
  careRows,
  currentPlan,
  eliteAction,
  formatRecurring,
  itemState,
  paidMessage,
  upkeepViews,
} = await import('../lib/portal/plans.ts');
const { monthlyFacts } = await import('../lib/portal/billing.ts');

const NOW = Date.parse('2026-12-21T12:00:00Z');
const CLAUDE = 'ai-plugin-claude-maintenance';
const CHATGPT = 'ai-plugin-chatgpt-maintenance';
const CARE = 'website-maintenance-and-support';
const PROTECTION = 'fee-developer-protection';

let next = 0;
const item = (service_key, extra = {}) => {
  next += 1;
  return {
    stripe_item_id: `si_${next}`,
    stripe_subscription_id: `sub_${next}`,
    stripe_customer_id: 'cus_1',
    service_key,
    studio_service_key: null,
    service_name: 'Saved name',
    status: 'active',
    paid_once: 1,
    collection_paused: 0,
    amount_cents: monthlyFacts(service_key ?? '')?.amountCents ?? 5000,
    currency: 'usd',
    billing_interval: 'month',
    interval_count: 1,
    discounted: 0,
    current_period_end: '2027-01-21T12:00:00.000Z',
    ends_at: null,
    client_service_id: null,
    read_at: NOW,
    created_at: '',
    client_id: 'c1',
    clerk_user_id: 'u1',
    ...extra,
  };
};
const service = (service_key, extra = {}) => ({
  id: `svc-${++next}`,
  submission_id: '',
  client_id: 'c1',
  service_key,
  service_name: 'Saved',
  title: null,
  status: 'active',
  link_url: null,
  features: null,
  note: null,
  created_at: '',
  updated_at: '',
  ...extra,
});
const direct = (service_key) => ({
  id: `d-${++next}`,
  client_id: 'c1',
  service_key,
  started_at: '',
  ended_at: null,
});
const context = (extra = {}) => ({
  now: NOW,
  items: [],
  direct: [],
  services: [],
  projects: [],
  canBuy: true,
  monthly: monthlyFacts,
  ...extra,
});
const offer = (view, plan) => view.offers.find((entry) => entry.plan === plan);

test('each Stripe state means what the design says', () => {
  const cases = [
    [{}, 'paid'],
    [{ ends_at: '2027-01-21T12:00:00.000Z' }, 'ending'],
    [{ ends_at: '2026-12-20T12:00:00.000Z' }, 'gone'],
    [{ status: 'past_due' }, 'overdue'],
    [{ status: 'incomplete', paid_once: 0 }, 'waiting'],
    // A bank debit still clearing, or an emailed invoice nobody has paid.
    [{ paid_once: 0 }, 'waiting'],
    [{ status: 'past_due', paid_once: 0 }, 'waiting'],
    [{ collection_paused: 1 }, 'paused'],
    [{ status: 'paused' }, 'paused'],
    [{ status: 'unpaid' }, 'gone'],
    [{ status: 'canceled', collection_paused: 1 }, 'gone'],
    [{ status: 'incomplete_expired', paid_once: 0 }, 'gone'],
  ];
  for (const [fields, expected] of cases) {
    assert.equal(
      itemState(item(CARE, fields), NOW),
      expected,
      JSON.stringify(fields),
    );
  }
});

test('the plan is the highest one being paid for', () => {
  const plan = (...items) => currentPlan(context({ items }));
  assert.equal(plan(), 'Free');
  assert.equal(plan(item(CLAUDE)), 'Premium');
  assert.equal(plan(item(CLAUDE), item(CARE)), 'Elite');
  assert.equal(plan(item('cloud-management'), item(CARE)), 'Enterprise');
  assert.equal(plan(item(PROTECTION)), 'Enterprise');
  assert.equal(plan(item('starter-hosting')), 'Free');
  assert.equal(plan(item('developer-change-block')), 'Free');
  assert.equal(plan(item(CARE, { status: 'past_due' })), 'Elite');
  assert.equal(plan(item(CARE, { paid_once: 0 })), 'Free');
  assert.equal(plan(item(CARE, { collection_paused: 1 })), 'Free');
  assert.equal(plan(item(null)), 'Free', 'unnamed payments add nothing');
  assert.equal(
    plan(item(null, { studio_service_key: CARE })),
    'Elite',
    'until the studio names them',
  );
  assert.equal(currentPlan(context({ direct: [direct(CARE)] })), 'Elite');
});

test('lines say what happens next, in plain words', () => {
  const line = (extra) =>
    buildPlanView(context({ items: [item(CARE, extra)] })).lines[0];
  assert.equal(line({}).text, 'Renews January 21, 2027');
  assert.equal(line({}).price, '$120 a month');
  assert.equal(
    line({ ends_at: '2027-01-21T12:00:00.000Z' }).text,
    "Ends January 21, 2027. You won't be charged again.",
  );
  assert.equal(
    line({ status: 'past_due' }).text,
    "Your last payment didn't go through. Update your card.",
  );
  assert.equal(line({ paid_once: 0 }).text, 'Waiting for your first payment');
  assert.equal(line({ collection_paused: 1 }).text, 'Paused');
  assert.equal(line({ status: 'canceled' }), undefined);
  assert.equal(
    line({ current_period_end: '2026-12-20T00:00:00.000Z' }).text,
    'Renewing now',
    'never a renewal date in the past',
  );
  assert.equal(line({ discounted: 1 }).beforeDiscount, true);
  assert.equal(
    buildPlanView(context({ direct: [direct(CARE)] })).lines[0].text,
    'Billed directly by Fee The Developer',
  );
});

test('an older or quoted price is shown as charged', () => {
  const price = (extra) => formatRecurring(item(CARE, extra));
  assert.equal(price({ amount_cents: 9950 }), '$99.50 a month');
  assert.equal(
    price({ amount_cents: 30000, interval_count: 3 }),
    '$300 every 3 months',
  );
  assert.equal(
    price({ amount_cents: 120000, billing_interval: 'year' }),
    '$1,200 a year',
  );
  assert.equal(price({ amount_cents: null }), null);
});

test('cancel is offered only while there is something to cancel', () => {
  const cancel = (extra) =>
    buildPlanView(context({ items: [item(CARE, extra)] })).lines[0].cancel;
  assert.ok(cancel({}));
  assert.ok(cancel({ status: 'past_due' }), 'even while a payment is overdue');
  assert.ok(cancel({ collection_paused: 1 }));
  assert.equal(cancel({ ends_at: '2027-01-21T12:00:00.000Z' }), null);
  assert.equal(cancel({ status: 'incomplete', paid_once: 0 }), null);
  const pair = { stripe_subscription_id: 'sub_pair' };
  const view = buildPlanView(
    context({ items: [item(CLAUDE, pair), item(CHATGPT, pair)] }),
  );
  assert.deepEqual(view.lines[1].cancel, {
    subscriptionId: 'sub_pair',
    together: ['ChatGPT Plugin Maintenance'],
  });
});

test('Free shows all three plans with published prices', () => {
  const view = buildPlanView(context());
  assert.deepEqual(
    view.offers.map((entry) => [entry.plan, entry.price, entry.action.kind]),
    [
      ['Premium', 'from $20 a month', 'links'],
      ['Elite', 'from $120 a month', 'start'],
      ['Enterprise', 'from $245 a month', 'ask'],
    ],
  );
  assert.deepEqual(view.manage, []);
  const elite = buildPlanView(context({ items: [item(CARE)] }));
  assert.deepEqual(
    elite.offers.map((entry) => entry.plan),
    ['Enterprise'],
  );
  assert.deepEqual(
    buildPlanView(context({ canBuy: false, items: [item(CLAUDE)] })).offers,
    [],
    'a switched-off client is offered nothing',
  );
});

test('the Premium row follows the plugin', () => {
  const premium = (...services) =>
    offer(buildPlanView(context({ services })), 'Premium').action;
  assert.match(premium(service('ai-plugin-claude')).text, /plugin's card/);
  assert.match(
    premium(service('ai-plugin-claude', { status: 'setup' })).text,
    /delivered/,
  );
  assert.equal(premium(service('ai-plugin-gemini')).kind, 'links');
});

test('Elite is sold online only when nothing could overlap', () => {
  const site = (n, status = 'live') => ({
    site_url: `https://site${n}.test`,
    status,
  });
  const action = (extra) => eliteAction(context(extra));
  assert.equal(action({}), 'start');
  assert.equal(action({ projects: [site(1), site(1)] }), 'start');
  assert.equal(action({ projects: [site(1), site(2)] }), 'ask');
  assert.equal(action({ projects: [site(1, 'care')] }), 'ask');
  assert.equal(action({ services: [service(CARE)] }), 'ask');
  assert.equal(
    action({ services: [service(CARE, { status: 'ended' })] }),
    'start',
  );
  assert.equal(action({ items: [item(PROTECTION)] }), 'ask');
  assert.equal(action({ items: [item(null)] }), 'ask', 'unnamed payment');
  assert.equal(action({ services: null }), 'ask', 'services unreadable');
  assert.equal(action({ projects: null }), 'ask', 'projects unreadable');
  assert.equal(action({ items: [item(CARE)] }), 'have');
  assert.equal(action({ items: [item(CARE, { paid_once: 0 })] }), 'have');
  assert.equal(action({ items: [item(CARE, { status: 'unpaid' })] }), 'ask');
  assert.equal(
    action({ items: [item(CARE, { status: 'canceled' })] }),
    'start',
  );
  assert.equal(action({ direct: [direct(CARE)] }), 'have');
});

test('Premium starts from a delivered plugin, once', () => {
  const claude = service('ai-plugin-claude');
  const view = (row, extra = {}) =>
    upkeepViews(context({ services: [row], ...extra })).get(row.id);
  assert.deepEqual(view(claude), {
    kind: 'start',
    text: 'Start Premium, $25 a month',
    keys: [CLAUDE],
  });
  assert.equal(
    view(service('ai-plugin-chatgpt', { status: 'setup' })).text,
    'Premium starts when your plugin is delivered: $20 a month.',
  );
  assert.equal(view(service('ai-plugin-gemini')), undefined);
  assert.equal(
    view(service('ai-plugin-claude', { status: 'ended' })),
    undefined,
  );
  assert.equal(view(claude, { canBuy: false }), undefined);
  const linked = { client_service_id: claude.id };
  assert.equal(
    view(claude, { items: [item(CLAUDE, linked)] }).text,
    'Premium: kept up to date',
  );
  assert.equal(
    view(claude, { items: [item(CLAUDE, { ...linked, paid_once: 0 })] }).kind,
    'pending',
  );
  assert.equal(
    view(claude, { items: [item(CLAUDE, { ...linked, status: 'unpaid' })] })
      .text,
    'Premium: payment needed',
  );
  assert.equal(
    view(claude, { items: [item(CLAUDE)] }).kind,
    'covered',
    'an upkeep with no plugin picked still blocks buying again',
  );
  assert.equal(view(claude, { direct: [direct(CLAUDE)] }).kind, 'covered');
  assert.equal(view(claude, { items: [item(null)] }).kind, 'ask');
});

test('two plugins need two upkeeps, and the bundle needs both kinds', () => {
  const [a, b] = [service('ai-plugin-claude'), service('ai-plugin-claude')];
  const one = upkeepViews(
    context({
      services: [a, b],
      items: [item(CLAUDE, { client_service_id: b.id })],
    }),
  );
  assert.equal(one.get(a.id).kind, 'start');
  assert.equal(one.get(b.id).kind, 'covered');

  const bundle = service('ai-plugin-all-platforms');
  const view = (items) =>
    upkeepViews(context({ services: [bundle], items })).get(bundle.id);
  assert.deepEqual(view([]), {
    kind: 'start',
    text: 'Start Premium, $25 and $20 a month',
    keys: [CLAUDE, CHATGPT],
  });
  assert.deepEqual(view([item(CLAUDE)]).keys, [CHATGPT]);
  assert.equal(view([item(CLAUDE), item(CHATGPT)]).kind, 'covered');
});

test('paid care becomes a service card unless it is already assigned', () => {
  const keys = (extra) =>
    careRows(context(extra)).map((row) => [row.service_key, row.status]);
  assert.deepEqual(keys({ items: [item(CARE), item(CLAUDE)] }), [
    [CARE, 'active'],
  ]);
  assert.deepEqual(keys({ items: [item(CARE, { paid_once: 0 })] }), [
    [CARE, 'setup'],
  ]);
  assert.deepEqual(
    keys({ items: [item(CARE)], services: [service(CARE)] }),
    [],
  );
  assert.deepEqual(keys({ direct: [direct('cloud-management')] }), [
    ['cloud-management', 'active'],
  ]);
  assert.deepEqual(keys({ items: [item('starter-hosting')] }), []);
});

test('the studio is told about everything that needs a person', () => {
  const kinds = (items, services = [], notices = []) =>
    attention({ now: NOW, items, direct: [], services, notices }).map(
      (a) => a.kind,
    );
  assert.deepEqual(kinds([item(CARE)]), []);
  assert.deepEqual(kinds([item(CARE, { client_id: null })]), ['unattached']);
  assert.deepEqual(kinds([item(null)]), ['unknown']);
  assert.deepEqual(kinds([item(CARE), item(CARE)]), ['duplicate']);
  assert.deepEqual(kinds([item(CARE), item(CARE, { client_id: 'c2' })]), []);
  assert.deepEqual(kinds([item(CARE), item(PROTECTION)]), ['overlap']);
  assert.deepEqual(kinds([item('developer-change-block'), item(PROTECTION)]), [
    'overlap',
  ]);
  const [a, b] = [service('ai-plugin-claude'), service('ai-plugin-claude')];
  const on = (row) => item(CLAUDE, { client_service_id: row.id });
  assert.deepEqual(
    kinds([on(a), on(b)], [a, b]),
    [],
    'one per plugin is right',
  );
  assert.deepEqual(kinds([on(a), on(a)], [a, b]), ['duplicate']);
  const ended = service('ai-plugin-claude', { status: 'ended' });
  assert.deepEqual(kinds([on(ended)], [ended]), ['ended-plugin']);
  assert.deepEqual(
    kinds([item(CARE, { status: 'canceled', client_id: null })]),
    [],
  );
});

test('paying twice is noticed when one payment is outside Stripe', () => {
  const kinds = (items, keys) =>
    attention({
      now: NOW,
      items,
      direct: keys.map(direct),
      services: [],
      notices: [],
    }).map((entry) => entry.kind);
  assert.deepEqual(kinds([item(CARE)], [CARE]), ['duplicate']);
  assert.deepEqual(kinds([item(CARE)], [PROTECTION]), ['overlap']);
  assert.deepEqual(kinds([item(PROTECTION)], [CARE]), ['overlap']);
  assert.deepEqual(kinds([item(CLAUDE)], [CARE]), []);
  assert.deepEqual(kinds([item(CARE, { client_id: 'c2' })], [CARE]), []);
});

test('after paying, the message says only what is certain', () => {
  const message = (items) => paidMessage(buildPlanView(context({ items })));
  assert.equal(message([item(CARE)]), "Thank you. You're on Elite.");
  const waiting =
    'Thank you. Your plan starts as soon as your payment arrives.';
  assert.equal(message([]), waiting);
  assert.equal(message([item(CARE), item(CLAUDE, { paid_once: 0 })]), waiting);
});

test('failed payments that ended a plan are not a dead end', () => {
  const unpaid = item(CARE, { status: 'unpaid' });
  const view = buildPlanView(context({ items: [unpaid] }));
  assert.equal(view.plan, 'Free');
  assert.deepEqual(offer(view, 'Elite').action, { kind: 'ask' });
  const alerts = attention({
    now: NOW,
    items: [unpaid],
    direct: [],
    services: [],
    notices: [],
  });
  assert.deepEqual(
    alerts.map((entry) => entry.kind),
    ['unpaid'],
  );
});

test('a service nobody has named is not named to the client', () => {
  const together = { stripe_subscription_id: 'sub_both' };
  const [line] = buildPlanView(
    context({ items: [item(CARE, together), item(null, together)] }),
  ).lines;
  assert.deepEqual(line.cancel.together, ['another service']);
});

test('a handled alert stays away, and only stored kinds come from notices', () => {
  const lost = item(CARE, { client_id: null });
  const notice = (id, kind, handled_at = null) => ({
    id,
    kind,
    stripe_subscription_id: 'sub_x',
    created_at: '',
    handled_at,
  });
  const ids = (notices) =>
    attention({
      now: NOW,
      items: [lost],
      direct: [],
      services: [],
      notices,
    }).map((a) => a.id);
  assert.deepEqual(ids([]), ['unattached:cus_1']);
  assert.deepEqual(ids([notice('unattached:cus_1', 'unattached', 'then')]), []);
  assert.deepEqual(
    ids([
      notice('dispute:dp_1', 'dispute'),
      notice('refund:re_1', 'refund', 'then'),
      notice('started:sub_x', 'started', 'then'),
    ]),
    ['dispute:dp_1', 'unattached:cus_1'],
  );
});
