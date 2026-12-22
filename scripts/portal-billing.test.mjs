/**
 * Copying plans from Stripe, who they belong to, buying and cancelling. Runs
 * the site's own code against the real migrations in SQLite and an in-memory
 * Stripe. No network, no real money.
 *   npm run portal:test
 */
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';

import './support/site-modules.mjs';
import { StandInError, stripeStandIn } from './support/stripe-stand-in.mjs';

const billing = await import('../lib/portal/billing.ts');
const { buildPlanView, currentPlan, attention } =
  await import('../lib/portal/plans.ts');
const { StripeError } = await import('../lib/stripe-api.ts');
const { verifyStripeSignature } = await import('../lib/stripe-signature.ts');

const catalog = JSON.parse(
  fs.readFileSync(new URL('../lib/pricing-catalog.json', import.meta.url)),
);
const CLAUDE = 'ai-plugin-claude-maintenance';
const CHATGPT = 'ai-plugin-chatgpt-maintenance';
const CARE = 'website-maintenance-and-support';
const price = (key) => `price_${key}`;

/** The part of Cloudflare D1 the site uses, over SQLite. */
function d1() {
  const sqlite = new DatabaseSync(':memory:');
  const folder = new URL('../migrations/', import.meta.url);
  for (const file of fs.readdirSync(folder).sort()) {
    sqlite.exec(fs.readFileSync(new URL(file, folder), 'utf8'));
  }
  const prepare = (sql) => {
    let values = [];
    const run = (method) => {
      const statement = sqlite.prepare(sql);
      return /\?\d/.test(sql)
        ? statement[method](
            Object.fromEntries(values.map((v, i) => [`?${i + 1}`, v])),
          )
        : statement[method](...values);
    };
    const self = {
      bind: (...bound) => {
        assert.ok(!bound.includes(undefined), `undefined bound in: ${sql}`);
        values = bound;
        return self;
      },
      all: async () => ({ results: run('all').map((row) => ({ ...row })) }),
      first: async () => run('get') ?? null,
      run: async () => ({ meta: { changes: Number(run('run').changes) } }),
    };
    return self;
  };
  return {
    sqlite,
    prepare,
    batch: async (statements) => {
      sqlite.exec('begin');
      try {
        const results = [];
        for (const statement of statements) results.push(await statement.run());
        sqlite.exec('commit');
        return results;
      } catch (error) {
        sqlite.exec('rollback');
        throw error;
      }
    },
  };
}

function setup() {
  const db = d1();
  const clock = { now: Date.parse('2026-12-21T12:00:00Z') };
  const stand = stripeStandIn(catalog.items, { now: () => clock.now });
  const alerts = [];
  const deps = {
    db,
    stripe: async (...args) => {
      try {
        return await stand.request(...args);
      } catch (error) {
        if (!(error instanceof StandInError)) throw error;
        throw new StripeError(error.status, error.message, error.code);
      }
    },
    notify: async (alert) => alerts.push(alert),
    now: () => clock.now,
  };
  const sql = (text, ...values) =>
    db.sqlite
      .prepare(text)
      .all(...values)
      .map((row) => ({ ...row }));
  for (const id of ['A', 'B']) {
    db.sqlite
      .prepare(
        'insert into portal_clients (id, email, display_name) values (?, ?, ?)',
      )
      .run(id, `${id.toLowerCase()}@example.test`, `Client ${id}`);
  }
  const plugin = (id, client, key, status = 'active') =>
    db.sqlite
      .prepare(
        `insert into portal_client_services
           (id, submission_id, client_id, service_key, service_name, status)
         values (?, ?, ?, ?, 'Plugin', ?)`,
      )
      .run(id, `s-${id}`, client, key, status);
  const owner = (id, extra = {}) => ({
    userId: `user_${id}`,
    clientId: id,
    canBuy: true,
    severalClients: false,
    verifiedEmails: [`${id.toLowerCase()}@example.test`],
    name: `Client ${id}`,
    ...extra,
  });
  const event = (type, id) =>
    billing.handleStripeEvent(deps, { type, data: { object: { id } } });
  const context = async (who) => {
    const rows = await billing.loadOwnerBilling(deps, who);
    return billing.planContext(
      who,
      rows,
      {
        services: sql(
          'select * from portal_client_services where client_id = ?',
          who.clientId,
        ),
        projects: [],
      },
      clock.now,
    );
  };
  /** Presses a button and returns the Stripe session it opened. */
  const press = async (who, target) => {
    const opened = await billing.startCheckout(deps, who, target);
    assert.equal(opened.ok, true, opened.message);
    return stand.get('sessions', opened.url.split('/').at(-1));
  };
  /** A customer from a payment link: Stripe knows them, the site does not. */
  const payer = (email = 'someone@example.test') =>
    stand.customer({ email, name: 'Someone' }).id;
  return {
    db,
    deps,
    clock,
    stand,
    alerts,
    sql,
    plugin,
    owner,
    event,
    context,
    press,
    payer,
  };
}

const quietly = async (work) => {
  const { error } = console;
  console.error = () => {};
  try {
    return await work();
  } finally {
    console.error = error;
  }
};

test('only Stripe can call the webhook', async () => {
  const body = '{"type":"invoice.paid"}';
  const secret = 'whsec_test';
  const now = Date.parse('2026-12-21T12:00:00Z');
  const stamp = now / 1000;
  const sign = (text, at = stamp, key = secret) =>
    createHmac('sha256', key).update(`${at}.${text}`).digest('hex');
  const check = (header, text = body) =>
    verifyStripeSignature(text, header, secret, now);

  assert.equal(await check(`t=${stamp},v1=${sign(body)}`), true);
  assert.equal(
    await check(`t=${stamp},v1=${sign(body, stamp, 'old')},v1=${sign(body)}`),
    true,
    'two signatures while the secret is changed',
  );
  assert.equal(await check(`t=${stamp},v1=${sign(body)}`, `${body} `), false);
  assert.equal(await check(`t=${stamp},v1=${sign(body, stamp, 'x')}`), false);
  assert.equal(await check(null), false);
  assert.equal(await check(''), false);
  assert.equal(await check(`t=${stamp}`), false);
  assert.equal(await check(`v1=${sign(body)}`), false);
  assert.equal(await check(`t=${stamp},v0=${sign(body)}`), false);
  const old = stamp - 301;
  assert.equal(await check(`t=${old},v1=${sign(body, old)}`), false);
  const recent = stamp - 299;
  assert.equal(await check(`t=${recent},v1=${sign(body, recent)}`), true);
  assert.equal(
    await verifyStripeSignature(body, `t=${stamp},v1=${sign(body)}`, '', now),
    false,
  );
});

test('a client buys Elite and sees it', async () => {
  const s = setup();
  const a = s.owner('A');
  const session = await s.press(a, { kind: 'elite' });
  assert.deepEqual(session.prices, [price(CARE)]);
  assert.equal(session.params.mode, 'subscription');
  assert.equal(session.params.allow_promotion_codes, true);
  assert.ok(session.params.integration_identifier);
  assert.ok(!Object.keys(session.params).some((k) => /payment_method/.test(k)));
  const sub = s.stand.pay(session.id);
  await s.event('checkout.session.completed', session.id);

  const view = buildPlanView(await s.context(a));
  assert.equal(view.plan, 'Elite');
  assert.equal(view.lines[0].price, '$120 a month');
  assert.equal(view.lines[0].cancel.subscriptionId, sub.id);
  assert.equal(view.manage.length, 1);
  assert.deepEqual(s.alerts, [
    {
      kind: 'started',
      clientId: 'A',
      service: 'Website Maintenance & Support',
    },
  ]);
  const b = buildPlanView(await s.context(s.owner('B')));
  assert.equal(b.plan, 'Free');
  assert.deepEqual([b.lines, b.manage], [[], []], 'client B sees none of it');
});

test('repeated notices change nothing and alert once', async () => {
  const s = setup();
  const session = await s.press(s.owner('A'), { kind: 'elite' });
  const sub = s.stand.pay(session.id);
  for (let i = 0; i < 3; i += 1) {
    await s.event('customer.subscription.created', sub.id);
    await s.event('checkout.session.completed', session.id);
  }
  assert.equal(s.sql('select * from portal_subscription_items').length, 1);
  assert.equal(s.alerts.length, 1);
});

test('an older reading never replaces a newer one', async () => {
  const s = setup();
  const session = await s.press(s.owner('A'), { kind: 'elite' });
  const sub = s.stand.pay(session.id);
  await s.event('customer.subscription.created', sub.id);

  // The first notice reads Stripe, then stalls while a cancellation is saved.
  let release;
  const stalled = new Promise((resolve) => (release = resolve));
  const slow = {
    ...s.deps,
    stripe: async (...args) => {
      const answer = await s.deps.stripe(...args);
      await stalled;
      return answer;
    },
  };
  const first = billing.syncSubscription(slow, sub.id);
  await new Promise((resolve) => setImmediate(resolve));
  s.clock.now += 1000;
  s.stand.get('subscriptions', sub.id).status = 'canceled';
  await s.event('customer.subscription.deleted', sub.id);
  release();
  await first;
  assert.equal(currentPlan(await s.context(s.owner('A'))), 'Free');
});

test('a first payment has to arrive before the plan counts', async () => {
  const s = setup();
  const a = s.owner('A');
  const session = await s.press(a, { kind: 'elite' });
  const sub = s.stand.pay(session.id, { paid: false });
  await s.event('checkout.session.completed', session.id);
  let view = buildPlanView(await s.context(a));
  assert.equal(view.plan, 'Free');
  assert.equal(view.lines[0].text, 'Waiting for your first payment');
  assert.deepEqual(s.alerts, [], 'nothing has started yet');
  const again = await billing.startCheckout(s.deps, a, { kind: 'elite' });
  assert.equal(again.ok, false, 'and it cannot be bought twice meanwhile');

  const [invoice] = [...s.stand.tables.invoices.values()];
  invoice.status = 'paid';
  await s.event('invoice.paid', invoice.id);
  view = buildPlanView(await s.context(a));
  assert.equal(view.plan, 'Elite');
  assert.equal(s.alerts[0].kind, 'started');

  // Later failures keep the plan while Stripe retries.
  s.stand.get('subscriptions', sub.id).status = 'past_due';
  const failed = s.stand.invoice(sub.id, 'open').invoice;
  await s.event('invoice.payment_failed', failed.id);
  await s.event('invoice.payment_failed', failed.id);
  view = buildPlanView(await s.context(a));
  assert.equal(view.plan, 'Elite');
  assert.match(view.lines[0].text, /didn't go through/);
  assert.equal(s.alerts.filter((x) => x.kind === 'payment-failed').length, 1);
  const open = () =>
    s.sql('select id from portal_billing_notices where handled_at is null');
  assert.equal(open().length, 1);

  // Recovered: the alert clears itself.
  failed.status = 'paid';
  s.stand.get('subscriptions', sub.id).status = 'active';
  await s.event('invoice.paid', failed.id);
  assert.equal(open().length, 0);
});

test('a failure notice that arrives after the payment is ignored', async () => {
  const s = setup();
  const sub = s.stand.subscribe({
    customerId: s.payer(),
    prices: [price(CARE)],
  });
  const [invoice] = [...s.stand.tables.invoices.values()];
  await s.event('invoice.payment_failed', invoice.id);
  assert.equal(
    s.sql('select id from portal_billing_notices where handled_at is null')
      .length,
    0,
  );
  assert.ok(sub);
});

test('cancelling keeps the plan until the paid month ends', async () => {
  const s = setup();
  const a = s.owner('A');
  const session = await s.press(a, { kind: 'elite' });
  const sub = s.stand.pay(session.id);
  await s.event('customer.subscription.created', sub.id);
  Object.assign(s.stand.get('subscriptions', sub.id), {
    cancel_at_period_end: true,
  });
  await s.event('customer.subscription.updated', sub.id);
  let view = buildPlanView(await s.context(a));
  assert.equal(view.plan, 'Elite');
  assert.match(view.lines[0].text, /^Ends January 20, 2027\. You won't be/);
  s.stand.get('subscriptions', sub.id).status = 'canceled';
  await s.event('customer.subscription.deleted', sub.id);
  view = buildPlanView(await s.context(a));
  assert.equal(view.plan, 'Free');
  assert.equal(view.offers[1].action.kind, 'start', 'and can be started again');
  assert.deepEqual(
    s.alerts.map((x) => x.kind),
    ['started', 'cancelled'],
  );
});

test('one subscription can hold two services', async () => {
  const s = setup();
  const sub = s.stand.subscribe({
    customerId: s.payer(),
    prices: [price(CLAUDE), price(CARE)],
  });
  await s.event('customer.subscription.created', sub.id);
  const keys = () =>
    s
      .sql('select service_key from portal_subscription_items order by 1')
      .map((row) => row.service_key);
  assert.deepEqual(keys(), [CLAUDE, CARE]);
  s.clock.now += 1000;
  s.stand.get('subscriptions', sub.id).items.data.pop();
  await s.event('customer.subscription.updated', sub.id);
  assert.deepEqual(keys(), [CLAUDE], 'a service taken off is no longer listed');
});

test('the service comes from the tag on the price, then the product', async () => {
  const s = setup();
  const custom = (id, fields) =>
    s.stand.put('prices', {
      ...s.stand.get('prices', price(CARE)),
      id,
      lookup_key: null,
      ...fields,
    });
  custom('price_quote', { unit_amount: 18000, metadata: {} });
  s.stand.put('products', {
    id: 'prod_other',
    name: 'Special project',
    metadata: {},
  });
  custom('price_other', { product: 'prod_other', metadata: {} });
  custom('price_retired', { metadata: { catalog_slug: 'keep-live' } });
  const customerId = s.payer();
  for (const id of ['price_quote', 'price_other', 'price_retired']) {
    const sub = s.stand.subscribe({ customerId, prices: [id] });
    await s.event('customer.subscription.created', sub.id);
  }
  assert.deepEqual(
    s.sql(
      `select service_key, service_name, amount_cents
       from portal_subscription_items order by stripe_item_id`,
    ),
    [
      {
        service_key: CARE,
        service_name: 'Website Maintenance & Support',
        amount_cents: 18000,
      },
      {
        service_key: null,
        service_name: 'Special project',
        amount_cents: 12000,
      },
      {
        service_key: 'keep-live',
        service_name: 'Keep-Live',
        amount_cents: 12000,
      },
    ],
  );
});

test('an unknown payment is hidden from the client until it is named', async () => {
  const s = setup();
  s.stand.put('products', { id: 'prod_x', name: 'Mystery', metadata: {} });
  s.stand.put('prices', {
    ...s.stand.get('prices', price(CARE)),
    id: 'price_x',
    lookup_key: null,
    metadata: {},
    product: 'prod_x',
  });
  const customerId = s.payer();
  const sub = s.stand.subscribe({ customerId, prices: ['price_x'] });
  await s.event('customer.subscription.created', sub.id);
  assert.equal(await billing.attachCustomer(s.deps, customerId, 'A'), true);
  const a = s.owner('A');
  assert.deepEqual(buildPlanView(await s.context(a)).lines, []);
  const itemId = sub.items.data[0].id;
  assert.equal(
    await billing.nameItem(s.deps, itemId, 'ai-plugin-claude'),
    false,
  );
  assert.equal(await billing.nameItem(s.deps, itemId, CARE), true);
  await s.event('customer.subscription.updated', sub.id);
  assert.equal(
    buildPlanView(await s.context(a)).plan,
    'Elite',
    'and the name survives the next notice',
  );
});

test('who paid is never taken from an email or a payment link', async () => {
  const s = setup();
  const link = (extra) => {
    const customerId = s.payer('a@example.test');
    const sub = s.stand.subscribe({ customerId, prices: [price(CARE)] });
    return s.stand.put('sessions', {
      id: s.stand.id('cs_test'),
      status: 'complete',
      customer: customerId,
      subscription: sub.id,
      payment_link: null,
      client_reference_id: 'user_A',
      metadata: {},
      ...extra,
    });
  };
  const linked = async (session) => {
    await s.event('checkout.session.completed', session.id);
    return s.sql(
      `select client_id, clerk_user_id from portal_billing_customers
       where stripe_customer_id = ?`,
      session.customer,
    )[0];
  };
  const nobody = { client_id: null, clerk_user_id: null };
  assert.deepEqual(
    await linked(
      link({
        payment_link: 'plink_1',
        metadata: { source: 'feethedev-site:checkout' },
      }),
    ),
    nobody,
  );
  assert.deepEqual(await linked(link({})), nobody, 'not made by our server');
  assert.deepEqual(
    await linked(link({ metadata: { source: 'feethedev-site:checkout' } })),
    { client_id: null, clerk_user_id: 'user_A' },
    'the site’s own on-page checkout is trusted',
  );
});

test('one-time sales are left alone', async () => {
  const s = setup();
  s.stand.put('sessions', {
    id: 'cs_once',
    status: 'complete',
    customer: s.payer(),
    subscription: null,
    metadata: {},
  });
  await s.event('checkout.session.completed', 'cs_once');
  const { invoice, charge } = s.stand.invoice(null, 'paid');
  await s.event('invoice.paid', invoice.id);
  await s.event('charge.refunded', charge.id);
  s.stand.put('charges', { id: 'ch_none', payment_intent: null });
  await s.event('charge.refunded', 'ch_none');
  await s.event('payment_intent.succeeded', 'pi_1');
  for (const table of [
    'billing_customers',
    'subscription_items',
    'billing_notices',
  ]) {
    assert.deepEqual(s.sql(`select * from portal_${table}`), [], table);
  }
  assert.deepEqual(s.alerts, []);
});

test('refunds, disputes and fraud warnings alert and change no plan', async () => {
  const s = setup();
  const a = s.owner('A');
  const session = await s.press(a, { kind: 'elite' });
  s.stand.pay(session.id);
  await s.event('checkout.session.completed', session.id);
  const [charge] = [...s.stand.tables.charges.values()];
  const refund = async (amount) => {
    charge.amount_refunded = amount;
    await s.event('charge.refunded', charge.id);
  };
  await refund(1000);
  await refund(1000);
  await refund(2000);
  s.stand.put('disputes', {
    id: 'dp_1',
    charge: charge.id,
    payment_intent: null,
  });
  s.stand.put('warnings', {
    id: 'issfr_1',
    charge: charge.id,
    payment_intent: charge.payment_intent,
  });
  await s.event('charge.dispute.created', 'dp_1');
  await s.event('radar.early_fraud_warning.created', 'issfr_1');
  assert.deepEqual(
    s.alerts.map((x) => x.kind),
    ['started', 'refund', 'refund', 'dispute', 'fraud'],
  );
  assert.equal(currentPlan(await s.context(a)), 'Elite');
});

test('when saving fails, Stripe is told to try again', async () => {
  const s = setup();
  const sub = s.stand.subscribe({
    customerId: s.payer(),
    prices: [price(CARE)],
  });
  s.stand.state.down = true;
  await assert.rejects(s.event('customer.subscription.created', sub.id));
  s.stand.state.down = false;
  const broken = {
    ...s.deps,
    db: { ...s.db, batch: async () => Promise.reject(new Error('D1')) },
  };
  await assert.rejects(billing.syncSubscription(broken, sub.id));
  await s.event('customer.subscription.created', sub.id);
  assert.equal(s.sql('select * from portal_subscription_items').length, 1);
});

test('Premium is bought for one delivered plugin of your own', async () => {
  const s = setup();
  s.plugin('p1', 'A', 'ai-plugin-claude');
  s.plugin('p2', 'A', 'ai-plugin-claude');
  s.plugin('p3', 'A', 'ai-plugin-chatgpt', 'setup');
  s.plugin('p4', 'B', 'ai-plugin-claude');
  s.plugin('p5', 'A', 'ai-plugin-all-platforms');
  const a = s.owner('A');
  const upkeep = (serviceId) => ({ kind: 'upkeep', serviceId });
  const refused = async (id, reason) => {
    const result = await billing.startCheckout(s.deps, a, upkeep(id));
    assert.equal(result.ok, false);
    assert.match(result.message, reason);
  };
  await refused('p3', /delivered/);
  await refused('p4', /delivered/);
  await refused('nope', /delivered/);

  const session = await s.press(a, upkeep('p2'));
  assert.deepEqual(session.prices, [price(CLAUDE)]);
  s.stand.pay(session.id);
  await s.event('checkout.session.completed', session.id);
  assert.equal(
    s.sql('select client_service_id from portal_subscription_items')[0]
      .client_service_id,
    'p2',
  );
  await refused('p2', /already set up/);
  const bundle = await s.press(a, upkeep('p5'));
  assert.deepEqual(bundle.prices, [price(CLAUDE), price(CHATGPT)]);
  await s.press(a, upkeep('p1'));
});

test('an already paid plan is caught even when its notice never came', async () => {
  const s = setup();
  const a = s.owner('A');
  const session = await s.press(a, { kind: 'elite' });
  s.stand.pay(session.id);
  const again = await billing.startCheckout(s.deps, a, { kind: 'elite' });
  assert.deepEqual(again, {
    ok: false,
    message: 'You already have this plan.',
  });
});

test('a payment-link payer is not charged again before being attached', async () => {
  const s = setup();
  const a = s.owner('A');
  const customerId = s.payer('a@example.test');
  s.stand.subscribe({ customerId, prices: [price(CARE)] });
  const buy = () => billing.startCheckout(s.deps, a, { kind: 'elite' });
  assert.match((await buy()).message, /may already have a payment/);
  await buy();
  assert.equal(s.alerts.filter((x) => x.kind === 'maybe-paid').length, 1);
  assert.equal(currentPlan(await s.context(a)), 'Free', 'and nothing is shown');
  const admin = await billing.loadAdminBilling(s.deps);
  assert.deepEqual(
    attention({ now: s.clock.now, services: [], ...admin }).map((x) => x.kind),
    ['maybe-paid', 'unattached'],
  );
  assert.equal(admin.payers[customerId], 'Someone, a@example.test');
  await billing.attachCustomer(s.deps, customerId, 'A');
  assert.equal(currentPlan(await s.context(a)), 'Elite');

  // A different service under the same email does not get in the way.
  const b = s.owner('B');
  s.stand.subscribe({
    customerId: s.payer('b@example.test'),
    prices: [price('starter-hosting')],
  });
  await s.press(b, { kind: 'elite' });
});

test('only the newest checkout for a thing can be paid', async () => {
  const s = setup();
  const a = s.owner('A');
  const first = await s.press(a, { kind: 'elite' });
  s.clock.now += 5000;
  const second = await s.press(a, { kind: 'elite' });
  assert.equal(first.status, 'expired');
  assert.equal(second.status, 'open');
  const both = await Promise.all([
    billing.startCheckout(s.deps, a, { kind: 'elite' }),
    billing.startCheckout(s.deps, a, { kind: 'elite' }),
  ]);
  assert.ok(both.some((result) => result.ok));
  const open = [...s.stand.tables.sessions.values()].filter(
    (session) => session.status === 'open',
  );
  assert.equal(open.length, 1);
  assert.equal(s.stand.tables.customers.size, 1, 'one Stripe customer');
});

test('checkout stops when Stripe and the price list disagree', async () => {
  const s = setup();
  s.stand.get('prices', price(CARE)).unit_amount = 9900;
  const result = await quietly(() =>
    billing.startCheckout(s.deps, s.owner('A'), { kind: 'elite' }),
  );
  assert.equal(result.ok, false);
  assert.equal(s.stand.tables.sessions.size, 0);
});

test('nobody can open or cancel another company’s billing', async () => {
  const s = setup();
  const session = await s.press(s.owner('A'), { kind: 'elite' });
  const sub = s.stand.pay(session.id);
  await s.event('checkout.session.completed', session.id);
  const customerId = session.customer;
  const targets = [
    { kind: 'manage', customerId },
    { kind: 'cancel', subscriptionId: sub.id },
    { kind: 'cancel', subscriptionId: 'sub_made_up' },
  ];
  const before = s.stand.calls.length;
  for (const target of targets) {
    const result = await billing.openBilling(s.deps, s.owner('B'), target);
    assert.equal(result.ok, false);
  }
  assert.equal(s.stand.calls.length, before, 'Stripe is never asked');
  // Moving the payment to B takes it away from A, whose sign-in made it.
  await billing.attachCustomer(s.deps, customerId, 'B');
  assert.equal(
    (await billing.openBilling(s.deps, s.owner('A'), targets[0])).ok,
    false,
  );
  assert.equal(
    (await billing.openBilling(s.deps, s.owner('B'), targets[0])).ok,
    true,
  );
});

test('cancel opens Stripe’s cancel step, also while overdue or switched off', async () => {
  const s = setup();
  const session = await s.press(s.owner('A'), { kind: 'elite' });
  const sub = s.stand.pay(session.id);
  await s.event('checkout.session.completed', session.id);
  s.stand.get('subscriptions', sub.id).status = 'past_due';
  await s.event('customer.subscription.updated', sub.id);
  const off = s.owner('A', { canBuy: false });
  const result = await billing.openBilling(s.deps, off, {
    kind: 'cancel',
    subscriptionId: sub.id,
  });
  assert.equal(result.ok, true);
  const query = new URL(result.url).searchParams;
  assert.equal(query.get('flow_data[type]'), 'subscription_cancel');
  assert.equal(
    query.get('flow_data[subscription_cancel][subscription]'),
    sub.id,
  );
  const buy = await billing.startCheckout(s.deps, off, { kind: 'elite' });
  assert.equal(buy.ok, false, 'but a switched-off client cannot buy');
});

test('a sign-in with no client buys, and the plan follows it', async () => {
  const s = setup();
  const stranger = {
    ...s.owner('A'),
    userId: 'user_new',
    clientId: null,
    verifiedEmails: ['new@example.test'],
  };
  const session = await s.press(stranger, { kind: 'elite' });
  s.stand.pay(session.id);
  await s.event('checkout.session.completed', session.id);
  assert.equal(currentPlan(await s.context(stranger)), 'Elite');
  const several = { ...stranger, clientId: 'B', severalClients: true };
  await s.context(several);
  assert.equal(
    s.sql('select client_id from portal_billing_customers')[0].client_id,
    null,
    'nothing moves while two client records match',
  );
  assert.equal(
    currentPlan(await s.context({ ...stranger, clientId: 'B' })),
    'Elite',
  );
  assert.equal(
    s.sql('select client_id from portal_billing_customers')[0].client_id,
    'B',
  );
});

test('attaching checks the client and the plugin', async () => {
  const s = setup();
  s.plugin('pA', 'A', 'ai-plugin-claude');
  s.plugin('pB', 'B', 'ai-plugin-claude');
  const customerId = s.payer();
  const sub = s.stand.subscribe({ customerId, prices: [price(CLAUDE)] });
  await s.event('customer.subscription.created', sub.id);
  const itemId = sub.items.data[0].id;
  const linked = () =>
    s.sql('select client_service_id as id from portal_subscription_items')[0]
      .id;
  assert.equal(await billing.attachCustomer(s.deps, customerId, 'nope'), false);
  assert.equal(await billing.linkPlugin(s.deps, itemId, 'pA'), false);
  assert.equal(await billing.attachCustomer(s.deps, customerId, 'A'), true);
  assert.equal(await billing.linkPlugin(s.deps, itemId, 'pB'), false);
  assert.equal(await billing.linkPlugin(s.deps, itemId, 'pA'), true);
  s.clock.now += 1000;
  await s.event('customer.subscription.updated', sub.id);
  assert.equal(linked(), 'pA', 'kept through the next notice');
  await billing.attachCustomer(s.deps, customerId, 'B');
  assert.equal(linked(), null, 'and dropped when the payment moves');
});

test('billed outside Stripe is on until the studio turns it off', async () => {
  const s = setup();
  const a = s.owner('A');
  const set = (key, on) => billing.setDirectBilling(s.deps, 'A', key, on);
  assert.equal(await set('ai-plugin-claude', true), false, 'monthly only');
  assert.equal(await set(CARE, true), true);
  assert.equal(await set(CARE, true), true, 'twice is once');
  assert.equal((await s.context(a)).direct.length, 1);
  assert.equal(currentPlan(await s.context(a)), 'Elite');
  assert.equal(await set(CARE, false), true);
  assert.equal(currentPlan(await s.context(a)), 'Free');
  assert.equal(await set(CARE, true), true, 'and can be turned on again');
});

test('refresh brings in existing payers quietly, and drops ended ones', async () => {
  const s = setup();
  const subs = [];
  for (let i = 0; i < 101; i += 1) {
    subs.push(
      s.stand.subscribe({ customerId: s.payer(), prices: [price(CARE)] }),
    );
  }
  assert.deepEqual(
    await billing.refreshFromStripe(s.deps),
    { read: 101, missing: 0 },
    'past one page',
  );
  const live = () =>
    s.sql(
      `select count(*) as n from portal_subscription_items
       where status = 'active'`,
    )[0].n;
  assert.equal(live(), 101);
  assert.deepEqual(s.alerts, []);
  s.clock.now += 1000;
  subs[0].status = 'canceled';
  await billing.refreshFromStripe(s.deps);
  assert.equal(live(), 100);
});

test('a missed renewal notice heals itself on the next visit', async () => {
  const s = setup();
  const a = s.owner('A');
  const session = await s.press(a, { kind: 'elite' });
  const sub = s.stand.pay(session.id);
  await s.event('checkout.session.completed', session.id);
  s.clock.now += 31 * 24 * 60 * 60 * 1000;
  s.stand.get('subscriptions', sub.id).items.data[0].current_period_end +=
    31 * 24 * 60 * 60;
  const calls = s.stand.calls.length;
  assert.match(buildPlanView(await s.context(a)).lines[0].text, /February/);
  assert.ok(s.stand.calls.length > calls);
  const settled = s.stand.calls.length;
  await s.context(a);
  assert.equal(s.stand.calls.length, settled, 'and then stops asking');
});

test('trouble never looks like Free', async () => {
  const s = setup();
  const a = s.owner('A');
  const session = await s.press(a, { kind: 'elite' });
  s.stand.pay(session.id);
  await s.event('checkout.session.completed', session.id);
  await quietly(async () => {
    s.stand.state.down = true;
    const rows = await billing.loadOwnerBilling(s.deps, a, { fresh: true });
    assert.equal(rows.items.length, 1, 'Stripe down: the saved copy');
    const buy = await billing.startCheckout(s.deps, a, { kind: 'elite' });
    assert.equal(buy.ok, false);
    s.db.sqlite.exec('drop table portal_billing_notices');
    s.db.sqlite.exec('drop table portal_subscription_items');
    assert.equal(await billing.loadOwnerBilling(s.deps, a), null);
    assert.equal(await billing.loadAdminBilling(s.deps), null);
  });
});

test('a declined card can be tried again at once', async () => {
  const s = setup();
  s.plugin('p1', 'A', 'ai-plugin-claude');
  const a = s.owner('A');
  for (const target of [
    { kind: 'elite' },
    { kind: 'upkeep', serviceId: 'p1' },
  ]) {
    const first = await s.press(a, target);
    const sub = s.stand.decline(first.id);
    await s.event('customer.subscription.created', sub.id);
    const failed = [...s.stand.tables.invoices.values()].at(-1);
    await s.event('invoice.payment_failed', failed.id);
    const view = buildPlanView(await s.context(a));
    assert.ok(view.lines.some((line) => /hasn't gone through/.test(line.text)));
    const second = await s.press(a, target);
    assert.equal(first.status, 'expired');
    s.stand.pay(second.id);
    await s.event('checkout.session.completed', second.id);
  }
  assert.equal(currentPlan(await s.context(a)), 'Elite');
  assert.deepEqual(
    s.alerts.map((x) => x.kind),
    ['started', 'started'],
    'a declined card is not a problem with a plan',
  );
});

test('a payment still being processed is not taken twice', async () => {
  const s = setup();
  const a = s.owner('A');
  const session = await s.press(a, { kind: 'elite' });
  const sub = s.stand.pay(session.id, { paid: false });
  sub.status = 'incomplete';
  const again = await billing.startCheckout(s.deps, a, { kind: 'elite' });
  assert.match(again.message, /still being processed/);
});

test('a page paid while the button is pressed again is not charged twice', async () => {
  const s = setup();
  const a = s.owner('A');
  const first = await s.press(a, { kind: 'elite' });
  let paid = false;
  const racing = {
    ...s.deps,
    stripe: async (method, path, ...rest) => {
      if (path.endsWith('/expire') && !paid) {
        paid = true;
        s.stand.pay(first.id);
      }
      return s.deps.stripe(method, path, ...rest);
    },
  };
  const again = await billing.startCheckout(racing, a, { kind: 'elite' });
  assert.deepEqual(again, {
    ok: false,
    message: 'You already have this plan.',
  });
  assert.equal(s.stand.tables.subscriptions.size, 1);
});

test('an earlier payer is found whatever capitals their email has', async () => {
  const s = setup();
  s.stand.subscribe({
    customerId: s.payer('A@Example.test'),
    prices: [price(CARE)],
  });
  const buy = () =>
    billing.startCheckout(s.deps, s.owner('A'), { kind: 'elite' });
  assert.match((await buy()).message, /may already have a payment/);
  const [notice] = s.sql(
    "select id, kind from portal_billing_notices where kind = 'maybe-paid'",
  );
  await billing.markHandled(s.deps, notice.id, notice.kind);
  assert.equal((await buy()).ok, true, 'the studio said it is someone else’s');
});

test('part of an email address is not a match', async () => {
  const s = setup();
  s.stand.subscribe({
    customerId: s.payer('mama@example.test'),
    prices: [price(CARE)],
  });
  await s.press(s.owner('A'), { kind: 'elite' });
});

test('a customer moved to another client is never used again', async () => {
  const s = setup();
  const session = await s.press(s.owner('A'), { kind: 'elite' });
  s.stand.pay(session.id);
  await s.event('checkout.session.completed', session.id);
  await billing.attachCustomer(s.deps, session.customer, 'B');
  const next = await s.press(s.owner('A'), { kind: 'elite' });
  assert.notEqual(next.customer, session.customer);
  s.db.sqlite.exec("delete from portal_clients where id = 'B'");
  assert.deepEqual(
    s.sql(
      `select client_id, clerk_user_id from portal_billing_customers
       where stripe_customer_id = ?`,
      session.customer,
    ),
    [{ client_id: null, clerk_user_id: null }],
    'and does not go back to the first sign-in',
  );
});

test('a customer deleted in Stripe is replaced', async () => {
  const s = setup();
  const first = await s.press(s.owner('A'), { kind: 'elite' });
  s.stand.get('customers', first.customer).deleted = true;
  const next = await s.press(s.owner('A'), { kind: 'elite' });
  assert.notEqual(next.customer, first.customer);
});

test('an end date months away still renews and can be cancelled', async () => {
  const s = setup();
  const a = s.owner('A');
  const session = await s.press(a, { kind: 'elite' });
  const sub = s.stand.pay(session.id);
  sub.cancel_at = Date.parse('2027-07-09T12:00:00Z') / 1000;
  await s.event('customer.subscription.updated', sub.id);
  const [line] = buildPlanView(await s.context(a)).lines;
  assert.equal(line.text, 'Renews January 20, 2027. Ends July 9, 2027.');
  assert.ok(line.cancel);
  assert.deepEqual(
    s.alerts.map((x) => x.kind),
    ['started'],
  );
});

test('a slow old read cannot bring back a removed service', async () => {
  const s = setup();
  const sub = s.stand.subscribe({
    customerId: s.payer(),
    prices: [price(CLAUDE), price(CARE)],
  });
  let release;
  const stalled = new Promise((resolve) => (release = resolve));
  const slow = {
    ...s.deps,
    stripe: async (...args) => {
      const answer = await s.deps.stripe(...args);
      await stalled;
      return answer;
    },
  };
  const old = billing.syncSubscription(slow, sub.id);
  await new Promise((resolve) => setImmediate(resolve));
  s.clock.now += 1000;
  sub.items.data.pop();
  await s.event('customer.subscription.updated', sub.id);
  release();
  await old;
  assert.deepEqual(s.sql('select service_key from portal_subscription_items'), [
    { service_key: CLAUDE },
  ]);
});

test('a plan that was saved without its alert is announced on the retry', async () => {
  const s = setup();
  const session = await s.press(s.owner('A'), { kind: 'elite' });
  const sub = s.stand.pay(session.id);
  let broken = true;
  const deps = {
    ...s.deps,
    db: {
      ...s.db,
      prepare: (text) => {
        if (broken && /into portal_billing_notices/.test(text)) {
          throw new Error('D1');
        }
        return s.db.prepare(text);
      },
    },
  };
  await assert.rejects(billing.syncSubscription(deps, sub.id));
  broken = false;
  await billing.syncSubscription(deps, sub.id);
  assert.equal(s.alerts.length, 1);
});

test('a plugin link cleared in admin stays cleared', async () => {
  const s = setup();
  s.plugin('p1', 'A', 'ai-plugin-claude');
  const session = await s.press(s.owner('A'), {
    kind: 'upkeep',
    serviceId: 'p1',
  });
  const sub = s.stand.pay(session.id);
  await s.event('customer.subscription.created', sub.id);
  await billing.linkPlugin(s.deps, sub.items.data[0].id, null);
  s.clock.now += 1000;
  await s.event('customer.subscription.updated', sub.id);
  assert.deepEqual(
    s.sql('select client_service_id as id from portal_subscription_items'),
    [{ id: null }],
  );
});

test('a subscription from another Stripe account does not stop a refresh', async () => {
  const s = setup();
  const sub = s.stand.subscribe({
    customerId: s.payer(),
    prices: [price(CARE)],
  });
  await billing.refreshFromStripe(s.deps);
  s.stand.tables.subscriptions.delete(sub.id);
  assert.deepEqual(await billing.refreshFromStripe(s.deps), {
    read: 0,
    missing: 1,
  });
});
