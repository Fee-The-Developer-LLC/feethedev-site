/**
 * A small in-memory Stripe for the billing tests. It answers only the calls the
 * site makes, in the shapes of API version 2026-03-25.dahlia, and throws on any
 * other, so a new call cannot pass unnoticed.
 */

const DAY = 86_400;

export class StandInError extends Error {
  constructor(status, message, code = null) {
    super(`stripe_${status}: ${message}`);
    this.status = status;
    this.code = code;
  }
}

export function stripeStandIn(catalogItems, { now = () => Date.now() } = {}) {
  let count = 0;
  const id = (prefix) => `${prefix}_${String(++count).padStart(4, '0')}`;
  const seconds = () => Math.floor(now() / 1000);
  const tables = {
    customers: new Map(),
    prices: new Map(),
    products: new Map(),
    subscriptions: new Map(),
    invoices: new Map(),
    sessions: new Map(),
    charges: new Map(),
    disputes: new Map(),
    warnings: new Map(),
  };
  const payments = [];
  const idempotent = new Map();
  const calls = [];
  const state = { down: false };

  const put = (table, value) => {
    tables[table].set(value.id, value);
    return value;
  };
  const get = (table, key) => {
    const value = tables[table].get(key);
    if (!value) throw new StandInError(404, `No such ${table}: ${key}`);
    return value;
  };

  for (const item of catalogItems) {
    if (item.interval === 'one_time') continue;
    const product = put('products', {
      id: `prod_${item.slug}`,
      name: item.name,
      metadata: { catalog_slug: item.slug },
    });
    put('prices', {
      id: `price_${item.slug}`,
      lookup_key: `ftd_service_${item.slug.replaceAll('-', '_')}`,
      active: item.status === 'active',
      product: product.id,
      unit_amount: item.amountCents,
      currency: 'usd',
      nickname: null,
      metadata: { catalog_slug: item.slug },
      recurring: { interval: item.interval, interval_count: 1 },
    });
  }

  const customer = (fields = {}) =>
    put('customers', { id: id('cus'), name: null, email: null, ...fields });

  /** Creates a subscription, by default one whose first invoice is paid. */
  function subscribe({
    customerId,
    prices,
    paid = true,
    metadata = {},
    ...rest
  }) {
    const sub = put('subscriptions', {
      id: id('sub'),
      customer: customerId,
      status: 'active',
      cancel_at: null,
      cancel_at_period_end: false,
      pause_collection: null,
      discounts: [],
      metadata,
      items: {
        has_more: false,
        data: prices.map((price) => ({
          id: id('si'),
          quantity: 1,
          price: get('prices', price),
          current_period_end: seconds() + 30 * DAY,
          discounts: [],
        })),
      },
      ...rest,
    });
    invoice(sub.id, paid ? 'paid' : 'open');
    return sub;
  }

  /**
   * A card declined in checkout. The page stays open for another try, and
   * Stripe keeps an incomplete subscription until the page is closed.
   */
  function decline(sessionId) {
    const session = get('sessions', sessionId);
    const sub = subscribe({
      customerId: session.customer,
      prices: session.prices,
      metadata: session.subscriptionMetadata,
      paid: false,
      status: 'incomplete',
    });
    session.subscription = sub.id;
    return sub;
  }

  function invoice(subscriptionId, status) {
    const intent = id('pi');
    const made = put('invoices', {
      id: id('in'),
      status,
      subscription: subscriptionId,
      parent: subscriptionId
        ? { subscription_details: { subscription: subscriptionId } }
        : null,
    });
    payments.push({ id: id('inpay'), invoice: made.id, intent });
    const charge = put('charges', {
      id: id('ch'),
      payment_intent: intent,
      amount_refunded: 0,
    });
    return { invoice: made, charge, intent };
  }

  const invoicesOf = (subscriptionId) =>
    [...tables.invoices.values()].filter(
      (entry) => entry.subscription === subscriptionId,
    );
  const latest = (sub) => ({
    ...sub,
    latest_invoice: invoicesOf(sub.id).at(-1) ?? null,
  });

  function page(rows, params) {
    const start = params.starting_after
      ? rows.findIndex((row) => row.id === params.starting_after) + 1
      : 0;
    const data = rows.slice(start, start + (params.limit ?? 10));
    return { data, has_more: start + data.length < rows.length };
  }

  /** Finishes a checkout the way Stripe does, and returns its subscription. */
  function pay(sessionId, { paid = true } = {}) {
    const session = get('sessions', sessionId);
    if (session.status !== 'open') throw new Error(`session ${session.status}`);
    const sub = subscribe({
      customerId: session.customer,
      prices: session.prices,
      metadata: session.subscriptionMetadata,
      paid,
    });
    Object.assign(session, { status: 'complete', subscription: sub.id });
    return sub;
  }

  function group(params, prefix) {
    const out = {};
    for (const [key, value] of Object.entries(params)) {
      const match = key.startsWith(prefix) && key.slice(prefix.length);
      if (match) out[match.slice(1, -1)] = value;
    }
    return out;
  }

  async function request(method, path, given = {}, options = {}) {
    const params = Object.fromEntries(
      Object.entries(given).filter(([, value]) => value !== undefined),
    );
    calls.push({ method, path, params, options });
    if (state.down) throw new StandInError(503, 'Stripe is down');
    const [, root, key, action] = path.split('/').map(decodeURIComponent);
    const route = `${method} /${root}${key ? '/:id' : ''}${action ? `/${action}` : ''}`;

    switch (route) {
      case 'GET /subscriptions/:id':
        return structuredClone(latest(get('subscriptions', key)));
      case 'GET /subscriptions': {
        if (params.customer) get('customers', params.customer);
        const rows = [...tables.subscriptions.values()].filter(
          (sub) =>
            (!params.customer || sub.customer === params.customer) &&
            (params.status === 'all' || sub.status !== 'canceled'),
        );
        return structuredClone(page(rows.map(latest), params));
      }
      case 'GET /invoices':
        return page(
          invoicesOf(params.subscription).filter(
            (entry) => entry.status === params.status,
          ),
          params,
        );
      case 'GET /invoices/:id':
        return get('invoices', key);
      case 'GET /invoice_payments':
        return page(
          payments.filter(
            (entry) => entry.intent === params['payment[payment_intent]'],
          ),
          params,
        );
      case 'GET /products/:id':
        return get('products', key);
      case 'GET /prices':
        return page(
          [...tables.prices.values()].filter(
            (price) =>
              price.active && price.lookup_key === params['lookup_keys[]'],
          ),
          params,
        );
      case 'GET /customers':
        return page(
          [...tables.customers.values()].filter(
            (entry) => !entry.deleted && entry.email === params.email,
          ),
          params,
        );
      case 'GET /customers/:id':
        // Finds any capitals and also parts of an address, as Stripe's does.
        if (key === 'search') {
          const wanted = params.query.match(/^email:"(.*)"$/)[1].toLowerCase();
          return page(
            [...tables.customers.values()].filter((entry) =>
              entry.email?.toLowerCase().includes(wanted),
            ),
            params,
          );
        }
        return get('customers', key);
      case 'POST /customers': {
        const known = idempotent.get(options.idempotencyKey);
        if (known) return known;
        const made = customer({ email: params.email, name: params.name });
        if (options.idempotencyKey) {
          idempotent.set(options.idempotencyKey, made);
        }
        return made;
      }
      case 'GET /charges/:id':
        return get('charges', key);
      case 'GET /disputes/:id':
        return get('disputes', key);
      case 'GET /radar/:id/' + action:
        return get('warnings', action);
      case 'GET /checkout/:id':
        return page(
          [...tables.sessions.values()].filter(
            (entry) =>
              entry.customer === params.customer &&
              entry.status === params.status,
          ),
          params,
        );
      case 'GET /checkout/:id/' + action:
        return get('sessions', action);
      case 'POST /checkout/:id': {
        const sessionId = id('cs_test');
        return put('sessions', {
          id: sessionId,
          url: `https://checkout.stripe.test/${sessionId}`,
          status: 'open',
          customer: params.customer,
          subscription: null,
          payment_link: null,
          client_reference_id: params.client_reference_id ?? null,
          created: seconds(),
          metadata: group(params, 'metadata'),
          subscriptionMetadata: group(params, 'subscription_data[metadata]'),
          prices: Object.entries(params)
            .filter(([name]) => /^line_items\[\d+\]\[price\]$/.test(name))
            .map(([, price]) => price),
          params,
        });
      }
      case 'POST /checkout/:id/' + action: {
        const session = get('sessions', action);
        if (session.status !== 'open') {
          throw new StandInError(400, 'Only open sessions can expire');
        }
        session.status = 'expired';
        const left = tables.subscriptions.get(session.subscription);
        if (left?.status === 'incomplete') left.status = 'incomplete_expired';
        return session;
      }
      case 'POST /billing_portal/:id':
        return {
          id: id('bps'),
          url: `https://billing.stripe.test/${params.customer}?${new URLSearchParams(params)}`,
        };
      default:
        throw new Error(`The Stripe stand-in has no ${route}`);
    }
  }

  return {
    request,
    calls,
    state,
    tables,
    put,
    get,
    customer,
    subscribe,
    invoice,
    decline,
    pay,
    id,
    seconds,
  };
}
