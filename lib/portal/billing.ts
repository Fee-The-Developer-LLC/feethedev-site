import 'server-only';

import { getAnyCatalogItem } from '@/lib/catalog';
import type { D1Database } from '@/lib/db';
import type {
  PortalBillingNoticeRow,
  PortalClientServiceRow,
  PortalDirectBillingRow,
} from '@/lib/db/types';
import {
  ELITE_KEY,
  blocksBuying,
  countsAsPaid,
  eliteAction,
  endsWithPeriod,
  itemKey,
  itemState,
  upkeepViews,
  type BillingItem,
  type MonthlyFacts,
  type PlanContext,
} from '@/lib/portal/plans';
import type { ProjectSite } from '@/lib/portal/services';
import { siteConfig } from '@/lib/site-config';
import {
  StripeError,
  type StripeParams,
  type StripeRequest,
} from '@/lib/stripe-api';
import { lookupKeyFor } from '@/lib/stripe-checkout';

/**
 * Monthly plans: copying them from Stripe, deciding who they belong to, and
 * opening Stripe's pages to buy, change or cancel. The rules about what a plan
 * means are in lib/portal/plans.ts.
 *
 * Every function takes its database and Stripe client, so
 * scripts/portal-billing.test.mjs can run them against real SQL and a Stripe
 * stand-in. lib/portal/billing-deps.ts supplies the real ones.
 */

export type BillingAlert = {
  kind:
    | 'started'
    | 'cancelled'
    | 'payment-failed'
    | 'refund'
    | 'dispute'
    | 'fraud'
    | 'maybe-paid';
  clientId: string | null;
  service: string;
};

export type BillingDeps = {
  db: D1Database;
  stripe: StripeRequest;
  /** Google Chat. Must not throw. */
  notify: (alert: BillingAlert) => Promise<unknown>;
  now: () => number;
};

/** The signed-in account a billing action is for. */
export type BillingOwner = {
  userId: string;
  /** The client record they are working in, active or switched off. */
  clientId: string | null;
  /** False when the studio switched their record off. */
  canBuy: boolean;
  /** True when their sign-in matches more than one active client record. */
  severalClients: boolean;
  verifiedEmails: string[];
  name: string | null;
};

const iso = (ms: number) => new Date(ms).toISOString();
const fromUnix = (seconds: number | null | undefined) =>
  typeof seconds === 'number' ? iso(seconds * 1000) : null;

/** Published facts about a monthly service, retired ones included. */
export function monthlyFacts(key: string): MonthlyFacts | undefined {
  const item = getAnyCatalogItem(key);
  return item && item.interval !== 'one_time'
    ? {
        name: item.name,
        line: item.line,
        amountCents: item.amountCents,
        interval: item.interval,
        startingAt: item.priceMode === 'starting_at',
      }
    : undefined;
}

// ---------------------------------------------------------------------------
// The parts of Stripe's objects this file reads
// ---------------------------------------------------------------------------

type StripeList<T> = { data: T[]; has_more: boolean };
type Ref = string | { id: string } | null | undefined;
type StripePrice = {
  id: string;
  product: Ref;
  unit_amount: number | null;
  currency: string;
  nickname?: string | null;
  metadata?: Record<string, string>;
  recurring: { interval: string; interval_count: number } | null;
};
type StripeSubscription = {
  id: string;
  customer: Ref;
  status: string;
  cancel_at: number | null;
  cancel_at_period_end: boolean;
  pause_collection: object | null;
  discounts?: unknown[];
  metadata?: Record<string, string>;
  latest_invoice?: { status: string | null } | string | null;
  items: StripeList<{
    id: string;
    quantity?: number;
    price: StripePrice;
    current_period_end?: number;
    discounts?: unknown[];
  }>;
};
type StripeInvoice = {
  id: string;
  status: string | null;
  parent: { subscription_details: { subscription: Ref } | null } | null;
};
type StripeSession = {
  id: string;
  status: string | null;
  url: string | null;
  customer: Ref;
  subscription: Ref;
  payment_link: Ref;
  client_reference_id: string | null;
  created: number;
  metadata: Record<string, string> | null;
};

const refId = (ref: Ref): string | null =>
  typeof ref === 'string' ? ref : (ref?.id ?? null);

const isMissing = (error: unknown) =>
  error instanceof StripeError &&
  (error.status === 404 || error.code === 'resource_missing');

/** Every page of a Stripe list. */
async function listAll<T extends { id: string }>(
  stripe: StripeRequest,
  path: string,
  params: StripeParams,
): Promise<T[]> {
  const all: T[] = [];
  let after: string | undefined;
  do {
    const page: StripeList<T> = await stripe('GET', path, {
      ...params,
      limit: 100,
      starting_after: after,
    });
    all.push(...page.data);
    after = page.has_more ? page.data.at(-1)?.id : undefined;
  } while (after);
  return all;
}

// ---------------------------------------------------------------------------
// Copying a subscription from Stripe
// ---------------------------------------------------------------------------

const ITEM_SELECT = `select i.*, c.client_id, c.clerk_user_id
  from portal_subscription_items i
  join portal_billing_customers c using (stripe_customer_id)`;

async function itemsOfSubscription(
  db: D1Database,
  subscriptionId: string,
): Promise<BillingItem[]> {
  const { results } = await db
    .prepare(
      `${ITEM_SELECT} where i.stripe_subscription_id = ? order by i.stripe_item_id`,
    )
    .bind(subscriptionId)
    .all<BillingItem>();
  return results;
}

/**
 * The service a price is for. The tag is on the price; older prices may only
 * have it on their product. The lookup key is no use: it moves to the new price
 * when a price changes, while existing clients stay on the old one.
 */
async function serviceOf(
  stripe: StripeRequest,
  price: StripePrice,
): Promise<{ key: string | null; name: string }> {
  const tag = price.metadata?.catalog_slug;
  const facts = tag ? monthlyFacts(tag) : undefined;
  if (tag && facts) return { key: tag, name: facts.name };

  let name = price.nickname || 'Monthly payment';
  const productId = refId(price.product);
  if (productId) {
    try {
      const product = await stripe<{
        name?: string;
        metadata?: Record<string, string>;
      }>('GET', `/products/${encodeURIComponent(productId)}`);
      const productTag = product.metadata?.catalog_slug;
      const productFacts = productTag ? monthlyFacts(productTag) : undefined;
      if (productTag && productFacts) {
        return { key: productTag, name: productFacts.name };
      }
      name = product.name || name;
    } catch (error) {
      if (!isMissing(error)) throw error;
    }
  }
  return { key: null, name: name.slice(0, 200) };
}

/** Stripe can call a subscription active before any money arrives. */
async function wasPaidOnce(
  stripe: StripeRequest,
  subscription: StripeSubscription,
  before: BillingItem[],
): Promise<boolean> {
  if (before.some((item) => item.paid_once)) return true;
  const latest = subscription.latest_invoice;
  if (latest && typeof latest === 'object' && latest.status === 'paid') {
    return true;
  }
  const paid = await stripe<StripeList<{ id: string }>>('GET', '/invoices', {
    subscription: subscription.id,
    status: 'paid',
    limit: 1,
  });
  return paid.data.length > 0;
}

/** Saves one subscription as Stripe described it at `readAt`. */
async function saveSubscription(
  deps: BillingDeps,
  subscription: StripeSubscription,
  readAt: number,
): Promise<{ before: BillingItem[]; after: BillingItem[] }> {
  const { db, stripe } = deps;
  const customerId = refId(subscription.customer);
  if (!customerId) return { before: [], after: [] };

  const before = await itemsOfSubscription(db, subscription.id);
  const paidOnce = await wasPaidOnce(stripe, subscription, before);
  const now = iso(deps.now());
  const items = subscription.items.data;

  const writes = [
    db
      .prepare(
        `insert into portal_billing_customers
           (stripe_customer_id, created_at, updated_at) values (?, ?, ?)
         on conflict (stripe_customer_id) do nothing`,
      )
      .bind(customerId, now, now),
  ];
  for (const item of items) {
    const { price } = item;
    const service = await serviceOf(stripe, price);
    const periodEnd = fromUnix(item.current_period_end);
    const endsAt =
      fromUnix(subscription.cancel_at) ??
      (subscription.cancel_at_period_end ? periodEnd : null);
    writes.push(
      db
        .prepare(
          // The plugin comes from the tag our own checkout set, and only counts
          // when it belongs to this customer's client. A choice made in admin
          // is kept. The "not exists" keeps a slow old read from bringing back
          // a service that a newer read found was taken off.
          `insert into portal_subscription_items
             (stripe_item_id, stripe_subscription_id, stripe_customer_id,
              service_key, service_name, status, paid_once, collection_paused,
              amount_cents, currency, billing_interval, interval_count,
              discounted, current_period_end, ends_at, client_service_id,
              read_at, created_at)
           select ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
             (select s.id from portal_client_services s
                join portal_billing_customers c on c.client_id = s.client_id
               where s.id = ? and c.stripe_customer_id = ?),
             ?, ?
           where not exists (
             select 1 from portal_subscription_items
             where stripe_subscription_id = ? and read_at > ?)
           on conflict (stripe_item_id) do update set
             service_key = excluded.service_key,
             service_name = excluded.service_name,
             status = excluded.status,
             paid_once = max(paid_once, excluded.paid_once),
             collection_paused = excluded.collection_paused,
             amount_cents = excluded.amount_cents,
             currency = excluded.currency,
             billing_interval = excluded.billing_interval,
             interval_count = excluded.interval_count,
             discounted = excluded.discounted,
             current_period_end = excluded.current_period_end,
             ends_at = excluded.ends_at,
             client_service_id = case when studio_linked = 1
               then client_service_id
               else coalesce(client_service_id, excluded.client_service_id) end,
             read_at = excluded.read_at
           where excluded.read_at >= portal_subscription_items.read_at`,
        )
        .bind(
          item.id,
          subscription.id,
          customerId,
          service.key,
          service.name,
          subscription.status,
          paidOnce ? 1 : 0,
          subscription.pause_collection ? 1 : 0,
          price.unit_amount === null
            ? null
            : price.unit_amount * (item.quantity ?? 1),
          price.currency,
          price.recurring?.interval ?? 'month',
          price.recurring?.interval_count ?? 1,
          subscription.discounts?.length || item.discounts?.length ? 1 : 0,
          periodEnd,
          endsAt,
          subscription.metadata?.portal_service_id ?? null,
          customerId,
          readAt,
          now,
          subscription.id,
          readAt,
        ),
    );
  }
  // A service taken off the subscription is no longer billed.
  writes.push(
    db
      .prepare(
        `delete from portal_subscription_items
         where stripe_subscription_id = ? and read_at <= ?
           and stripe_item_id not in (select value from json_each(?))`,
      )
      .bind(
        subscription.id,
        readAt,
        JSON.stringify(items.map((item) => item.id)),
      ),
  );
  await db.batch(writes);
  return { before, after: await itemsOfSubscription(db, subscription.id) };
}

/** Re-reads one subscription, saves it, and tells the studio what changed. */
export async function syncSubscription(
  deps: BillingDeps,
  subscriptionId: string,
): Promise<BillingItem[]> {
  const readAt = deps.now();
  const subscription = await deps.stripe<StripeSubscription>(
    'GET',
    `/subscriptions/${encodeURIComponent(subscriptionId)}`,
    { 'expand[]': 'latest_invoice' },
  );
  const { before, after } = await saveSubscription(deps, subscription, readAt);
  await announce(deps, before, after);
  return after;
}

const describe = (items: BillingItem[]) =>
  items
    .map((item) => monthlyFacts(itemKey(item) ?? '')?.name ?? item.service_name)
    .join(' and ');

/** Stores an alert once. True the first time. */
async function recordNotice(
  deps: BillingDeps,
  id: string,
  kind: BillingAlert['kind'],
  subscriptionId: string,
  handled = false,
): Promise<boolean> {
  const now = iso(deps.now());
  const result = await deps.db
    .prepare(
      `insert into portal_billing_notices
         (id, kind, stripe_subscription_id, created_at, handled_at)
       values (?, ?, ?, ?, ?)
       on conflict (id) do nothing`,
    )
    .bind(id, kind, subscriptionId, now, handled ? now : null)
    .run();
  return (result.meta.changes ?? 0) > 0;
}

/** Google Chat for a plan that started or was cancelled, once each. */
async function announce(
  deps: BillingDeps,
  before: BillingItem[],
  after: BillingItem[],
): Promise<void> {
  if (after.length === 0) return;
  const now = deps.now();
  const [first] = after;
  const id = first.stripe_subscription_id;
  const alert = { clientId: first.client_id, service: describe(after) };
  const isPaid = (items: BillingItem[]) =>
    items.some((item) => countsAsPaid(itemState(item, now)));
  const ending = (item?: BillingItem) => {
    if (!item) return null;
    if (endsWithPeriod(item)) return item.ends_at;
    return itemState(item, now) === 'gone' ? 'ended' : null;
  };

  // The notice's id keeps these to once each, also when a first try was saved
  // but its notice was not.
  if (isPaid(after)) {
    if (await recordNotice(deps, `started:${id}`, 'started', id, true)) {
      await deps.notify({ kind: 'started', ...alert });
    }
  }
  // An abandoned first payment expires too, but nothing was cancelled then.
  const end = ending(first);
  if (first.paid_once && end && (end !== 'ended' || !ending(before[0]))) {
    const noticeId = `cancelled:${id}:${end}`;
    if (await recordNotice(deps, noticeId, 'cancelled', id, true)) {
      await deps.notify({ kind: 'cancelled', ...alert });
    }
  }
}

// ---------------------------------------------------------------------------
// Webhook
// ---------------------------------------------------------------------------

export type StripeEvent = {
  type: string;
  data: { object: Record<string, unknown> };
};

const readInvoice = (stripe: StripeRequest, id: string) =>
  stripe<StripeInvoice>('GET', `/invoices/${encodeURIComponent(id)}`);

const subscriptionOf = (invoice: StripeInvoice) =>
  refId(invoice.parent?.subscription_details?.subscription);

/** The subscriptions a card payment was for. Empty for one-time sales. */
async function subscriptionsOfPayment(
  stripe: StripeRequest,
  paymentIntent: string | null,
): Promise<string[]> {
  if (!paymentIntent) return [];
  const payments = await listAll<{ id: string; invoice: Ref }>(
    stripe,
    '/invoice_payments',
    {
      'payment[type]': 'payment_intent',
      'payment[payment_intent]': paymentIntent,
      status: 'paid',
    },
  );
  const found = new Set<string>();
  for (const payment of payments) {
    const invoiceId = refId(payment.invoice);
    if (!invoiceId) continue;
    const id = subscriptionOf(await readInvoice(stripe, invoiceId));
    if (id) found.add(id);
  }
  return [...found];
}

/** Remembers which sign-in paid through the site's own on-page checkout. */
async function linkSession(
  deps: BillingDeps,
  session: StripeSession,
): Promise<void> {
  const customerId = refId(session.customer);
  // A payment link also carries client_reference_id, but from its address,
  // which the buyer can edit. Only sessions our server made are trusted.
  if (
    !customerId ||
    !session.client_reference_id ||
    session.payment_link ||
    !session.metadata?.source?.startsWith('feethedev-site:')
  ) {
    return;
  }
  const now = iso(deps.now());
  await deps.db
    .prepare(
      `insert into portal_billing_customers
         (stripe_customer_id, clerk_user_id, created_at, updated_at)
       values (?, ?, ?, ?)
       on conflict (stripe_customer_id) do update set
         clerk_user_id = excluded.clerk_user_id,
         updated_at = excluded.updated_at
       where portal_billing_customers.client_id is null
         and portal_billing_customers.clerk_user_id is null`,
    )
    .bind(customerId, session.client_reference_id, now, now)
    .run();
}

const RISK = {
  'charge.refunded': { kind: 'refund', path: '/charges' },
  'charge.dispute.created': { kind: 'dispute', path: '/disputes' },
  'radar.early_fraud_warning.created': {
    kind: 'fraud',
    path: '/radar/early_fraud_warnings',
  },
} as const;

/** The events the webhook must be subscribed to. */
export const STRIPE_EVENTS = [
  'checkout.session.completed',
  'checkout.session.async_payment_succeeded',
  'checkout.session.async_payment_failed',
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
  'customer.subscription.paused',
  'customer.subscription.resumed',
  'invoice.paid',
  'invoice.payment_failed',
  'charge.refunded',
  'charge.dispute.created',
  'radar.early_fraud_warning.created',
] as const;

/**
 * Handles one verified event. Only its type and object id are used; everything
 * else is read fresh. Throws when it could not finish, so the route answers
 * with an error and Stripe sends it again.
 */
export async function handleStripeEvent(
  deps: BillingDeps,
  event: StripeEvent,
): Promise<void> {
  const { stripe } = deps;
  const objectId = event.data.object.id;
  if (typeof objectId !== 'string') return;
  const path = encodeURIComponent(objectId);
  const alert = async (
    id: string,
    kind: BillingAlert['kind'],
    subscriptionId: string,
    items: BillingItem[],
  ) => {
    if (await recordNotice(deps, id, kind, subscriptionId)) {
      await deps.notify({
        kind,
        clientId: items[0]?.client_id ?? null,
        service: describe(items),
      });
    }
  };

  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded':
    case 'checkout.session.async_payment_failed': {
      const session = await stripe<StripeSession>(
        'GET',
        `/checkout/sessions/${path}`,
      );
      const subscriptionId = refId(session.subscription);
      if (!subscriptionId) return;
      await linkSession(deps, session);
      await syncSubscription(deps, subscriptionId);
      return;
    }
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
    case 'customer.subscription.paused':
    case 'customer.subscription.resumed':
      await syncSubscription(deps, objectId);
      return;
    case 'invoice.paid':
    case 'invoice.payment_failed': {
      const invoice = await readInvoice(stripe, objectId);
      const subscriptionId = subscriptionOf(invoice);
      if (!subscriptionId) return;
      const items = await syncSubscription(deps, subscriptionId);
      const id = `payment-failed:${objectId}`;
      if (invoice.status === 'paid') {
        // Paid after all, whichever notice came first.
        await deps.db
          .prepare(
            `update portal_billing_notices set handled_at = ?
             where id = ? and handled_at is null`,
          )
          .bind(iso(deps.now()), id)
          .run();
      } else if (
        event.type === 'invoice.payment_failed' &&
        // A card declined at checkout is not a problem with a plan.
        !items.every((item) => item.status.startsWith('incomplete'))
      ) {
        await alert(id, 'payment-failed', subscriptionId, items);
      }
      return;
    }
    case 'charge.refunded':
    case 'charge.dispute.created':
    case 'radar.early_fraud_warning.created': {
      const { kind, path: base } = RISK[event.type];
      const source = await stripe<{
        payment_intent: Ref;
        charge?: Ref;
        amount_refunded?: number;
      }>('GET', `${base}/${path}`);
      let intent = refId(source.payment_intent);
      const chargeId = refId(source.charge);
      if (!intent && chargeId) {
        const charge = await stripe<{ payment_intent: Ref }>(
          'GET',
          `/charges/${encodeURIComponent(chargeId)}`,
        );
        intent = refId(charge.payment_intent);
      }
      for (const id of await subscriptionsOfPayment(stripe, intent)) {
        const items = await syncSubscription(deps, id);
        // A second partial refund on one charge is its own alert.
        const what =
          kind === 'refund'
            ? `${objectId}:${source.amount_refunded}`
            : objectId;
        await alert(`${kind}:${what}:${id}`, kind, id, items);
      }
      return;
    }
    default:
  }
}

// ---------------------------------------------------------------------------
// One account's billing
// ---------------------------------------------------------------------------

/** Attached customers, or for a sign-in with no client record, its own. */
const OWNED =
  '(c.client_id = ? or (c.client_id is null and c.clerk_user_id = ?))';

async function ownedCustomers(
  db: D1Database,
  owner: BillingOwner,
): Promise<string[]> {
  const { results } = await db
    .prepare(
      `select c.stripe_customer_id from portal_billing_customers c
       where ${OWNED} order by c.created_at, c.stripe_customer_id`,
    )
    .bind(owner.clientId, owner.userId)
    .all<{ stripe_customer_id: string }>();
  return results.map((row) => row.stripe_customer_id);
}

/** Moves what a sign-in paid for to its client record, when that is certain. */
export async function claimCustomers(
  deps: BillingDeps,
  owner: BillingOwner,
): Promise<void> {
  if (!owner.clientId || owner.severalClients) return;
  await deps.db
    .prepare(
      `update portal_billing_customers set client_id = ?, updated_at = ?
       where client_id is null and clerk_user_id = ?`,
    )
    .bind(owner.clientId, iso(deps.now()), owner.userId)
    .run();
}

type OwnerBilling = { items: BillingItem[]; direct: PortalDirectBillingRow[] };

async function readOwnerRows(
  db: D1Database,
  owner: BillingOwner,
): Promise<OwnerBilling> {
  const [items, direct] = await Promise.all([
    db
      .prepare(
        `${ITEM_SELECT} where ${OWNED} order by i.created_at, i.stripe_item_id`,
      )
      .bind(owner.clientId, owner.userId)
      .all<BillingItem>(),
    db
      .prepare(
        `select * from portal_direct_billing
         where client_id = ? and ended_at is null order by started_at`,
      )
      .bind(owner.clientId)
      .all<PortalDirectBillingRow>(),
  ]);
  return { items: items.results, direct: direct.results };
}

/** Re-reads every subscription of these Stripe customers. */
async function syncCustomers(
  deps: BillingDeps,
  customerIds: string[],
): Promise<void> {
  for (const customer of customerIds) {
    const readAt = deps.now();
    let subscriptions: StripeSubscription[];
    try {
      subscriptions = await listAll<StripeSubscription>(
        deps.stripe,
        '/subscriptions',
        { customer, status: 'all', 'expand[]': 'data.latest_invoice' },
      );
    } catch (error) {
      // A customer deleted in Stripe has nothing left to read.
      if (isMissing(error)) continue;
      throw error;
    }
    for (const subscription of subscriptions) {
      const saved = await saveSubscription(deps, subscription, readAt);
      await announce(deps, saved.before, saved.after);
    }
  }
}

const HOUR = 60 * 60 * 1000;

/**
 * What this account is paying for. Null when it cannot be read, so the page can
 * say so instead of showing Free.
 *
 * `fresh` re-reads Stripe first, for a client just back from Stripe's pages. A
 * renewal date over an hour past means a notice was missed, so that re-reads
 * too. If Stripe does not answer, the saved copy is used.
 */
export async function loadOwnerBilling(
  deps: BillingDeps,
  owner: BillingOwner,
  { fresh = false }: { fresh?: boolean } = {},
): Promise<OwnerBilling | null> {
  try {
    await claimCustomers(deps, owner);
    const saved = await readOwnerRows(deps.db, owner);
    const longAgo = deps.now() - HOUR;
    const missedNotice = saved.items.some(
      (item) =>
        itemState(item, deps.now()) !== 'gone' &&
        item.current_period_end !== null &&
        Date.parse(item.current_period_end) < longAgo &&
        item.read_at < longAgo,
    );
    if (!fresh && !missedNotice) return saved;
    try {
      await syncCustomers(deps, await ownedCustomers(deps.db, owner));
      return await readOwnerRows(deps.db, owner);
    } catch (error) {
      console.error('[billing] refresh failed', String(error));
      return saved;
    }
  } catch (error) {
    console.error('[billing] load failed', String(error));
    return null;
  }
}

/** Services and projects for the rules. Null parts could not be read. */
export type OwnerWork = {
  services: PortalClientServiceRow[] | null;
  projects: ProjectSite[] | null;
};

export function planContext(
  owner: BillingOwner,
  billing: OwnerBilling,
  work: OwnerWork,
  now: number,
): PlanContext {
  return {
    now,
    ...billing,
    ...work,
    canBuy: owner.canBuy,
    monthly: monthlyFacts,
  };
}

// ---------------------------------------------------------------------------
// Buying
// ---------------------------------------------------------------------------

export type CheckoutTarget =
  | { kind: 'elite' }
  | { kind: 'upkeep'; serviceId: string };
export type OpenResult =
  | { ok: true; url: string }
  | { ok: false; message: string };

const refuse = (message: string): OpenResult => ({ ok: false, message });
const TRY_LATER = 'Checkout is not available right now. Try again soon.';
const PROCESSING =
  'Your last payment is still being processed. Try again in a few minutes.';
const MAYBE_PAID =
  'We may already have a payment for this. Fee The Developer will check.';

async function readWork(
  db: D1Database,
  owner: BillingOwner,
): Promise<OwnerWork> {
  if (!owner.clientId) return { services: [], projects: [] };
  const [services, projects] = await Promise.all([
    db
      .prepare(
        `select * from portal_client_services
         where client_id = ? order by created_at, id`,
      )
      .bind(owner.clientId)
      .all<PortalClientServiceRow>(),
    db
      .prepare(
        'select site_url, status from portal_projects where client_id = ?',
      )
      .bind(owner.clientId)
      .all<ProjectSite>(),
  ]);
  return { services: services.results, projects: projects.results };
}

/** What a button would buy, or why it cannot. */
function keysToBuy(
  context: PlanContext,
  target: CheckoutTarget,
): { keys: string[] } | { message: string } {
  if (target.kind === 'elite') {
    const action = eliteAction(context);
    if (action === 'start') return { keys: [ELITE_KEY] };
    return {
      message:
        action === 'have'
          ? 'You already have this plan.'
          : 'Ask about this one, so we set it up right for you.',
    };
  }
  const view = upkeepViews(context).get(target.serviceId);
  if (view?.kind === 'start') return { keys: view.keys };
  if (view?.kind === 'ask') return { message: MAYBE_PAID };
  return {
    message:
      view?.kind === 'covered' || view?.kind === 'pending'
        ? 'Premium is already set up for this plugin.'
        : 'Premium starts once your plugin is delivered.',
  };
}

/**
 * A live payment for the same thing under this account's emails that nobody has
 * attached yet, such as one made through a payment link. An email match proves
 * nothing, so it only stops a second charge.
 */
async function findStrayPayment(
  deps: BillingDeps,
  owner: BillingOwner,
  keys: string[],
): Promise<BillingItem | undefined> {
  const { db, stripe, now } = deps;
  const found = new Set<string>();
  for (const email of owner.verifiedEmails) {
    const customers = await listAll<{ id: string }>(stripe, '/customers', {
      email,
    });
    for (const customer of customers) found.add(customer.id);
    // That filter minds capital letters and we only have lower case. Search
    // does not, but takes a minute to know a new customer, so both are needed.
    const search = await stripe<StripeList<{ id: string; email?: string }>>(
      'GET',
      '/customers/search',
      { query: `email:"${email.replace(/["\\]/g, '\\$&')}"`, limit: 100 },
    );
    for (const customer of search.data) {
      if (customer.email?.toLowerCase() === email) found.add(customer.id);
    }
  }
  if (found.size === 0) return undefined;
  const attached = await db
    .prepare(
      `select stripe_customer_id from portal_billing_customers
       where (client_id is not null or clerk_user_id is not null)
         and stripe_customer_id in (select value from json_each(?))`,
    )
    .bind(JSON.stringify([...found]))
    .all<{ stripe_customer_id: string }>();
  for (const row of attached.results) found.delete(row.stripe_customer_id);
  if (found.size === 0) return undefined;

  await syncCustomers(deps, [...found]);
  const { results } = await db
    .prepare(
      `${ITEM_SELECT}
       where i.stripe_customer_id in (select value from json_each(?))`,
    )
    .bind(JSON.stringify([...found]))
    .all<BillingItem>();
  const matches = results.filter((item) => {
    const key = itemKey(item);
    return blocksBuying(item, now()) && (key === null || keys.includes(key));
  });
  for (const item of matches) {
    // "Mark handled" in admin says this payment is someone else's.
    const cleared = await db
      .prepare(
        `select 1 from portal_billing_notices
         where id = ? and handled_at is not null`,
      )
      .bind(maybePaidId(item, owner))
      .first();
    if (!cleared) return item;
  }
  return undefined;
}

const maybePaidId = (item: BillingItem, owner: BillingOwner) =>
  `maybe-paid:${item.stripe_subscription_id}:${owner.clientId ?? owner.userId}`;

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(text),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}

/** The account's Stripe customer, made on first use. */
async function ensureCustomer(
  deps: BillingDeps,
  owner: BillingOwner,
): Promise<string> {
  const owned = await ownedCustomers(deps.db, owner);
  for (const id of owned) {
    try {
      const customer = await deps.stripe<{ deleted?: boolean }>(
        'GET',
        `/customers/${encodeURIComponent(id)}`,
      );
      if (!customer.deleted) return id;
    } catch (error) {
      if (!isMissing(error)) throw error;
    }
  }
  const email = owner.verifiedEmails[0];
  const name = owner.name ?? undefined;
  // Stripe returns the same customer for the same key within a day, so two
  // clicks cannot make two.
  const create = (idempotencyKey: string) =>
    deps.stripe<{ id: string }>(
      'POST',
      '/customers',
      { email, name, 'metadata[source]': 'feethedev-site:portal' },
      { idempotencyKey },
    );
  let customer = await create(
    await sha256(
      ['portal-customer', owner.clientId ?? owner.userId, email, name].join(
        '|',
      ),
    ),
  );
  // The same answer also comes back after the studio moved that customer to
  // another client, or deleted it in Stripe. Neither may be used again.
  const taken = await deps.db
    .prepare(
      `select 1 from portal_billing_customers c
       where c.stripe_customer_id = ? and not ${OWNED}
         and (c.client_id is not null or c.clerk_user_id is not null)`,
    )
    .bind(customer.id, owner.clientId, owner.userId)
    .first();
  if (taken || owned.includes(customer.id)) {
    customer = await create(crypto.randomUUID());
  }
  const now = iso(deps.now());
  await deps.db
    .prepare(
      `insert into portal_billing_customers
         (stripe_customer_id, client_id, clerk_user_id, created_at, updated_at)
       values (?, ?, ?, ?, ?)
       on conflict (stripe_customer_id) do update set
         client_id = excluded.client_id,
         clerk_user_id = excluded.clerk_user_id,
         updated_at = excluded.updated_at
       where portal_billing_customers.client_id is null
         and portal_billing_customers.clerk_user_id is null`,
    )
    .bind(customer.id, owner.clientId, owner.userId, now, now)
    .run();
  return customer.id;
}

/** The published price's id in Stripe, or null when the two do not agree. */
async function publishedPrice(
  stripe: StripeRequest,
  key: string,
): Promise<string | null> {
  const facts = monthlyFacts(key);
  const { data } = await stripe<StripeList<StripePrice>>('GET', '/prices', {
    'lookup_keys[]': lookupKeyFor(key),
    active: true,
    limit: 1,
  });
  const [price] = data;
  if (
    !facts ||
    price?.unit_amount !== facts.amountCents ||
    price.recurring?.interval !== facts.interval
  ) {
    console.error('[billing] Stripe price does not match the price list', key);
    return null;
  }
  return price.id;
}

/**
 * Opens Stripe's checkout for Elite or one plugin's upkeep. Everything is
 * checked again here from a fresh Stripe read: the page may be old, and the
 * browser only says which button was pressed.
 */
export async function startCheckout(
  deps: BillingDeps,
  owner: BillingOwner,
  target: CheckoutTarget,
): Promise<OpenResult> {
  if (!owner.canBuy || owner.verifiedEmails.length === 0) {
    return refuse('Ask Fee The Developer to turn this on for your account.');
  }
  const { db, stripe } = deps;
  try {
    const purpose =
      target.kind === 'elite' ? 'elite' : `upkeep:${target.serviceId}`;
    /** Payable pages for the same thing, newest first. */
    const openSessions = async (customer: string) => {
      const open = await listAll<StripeSession>(stripe, '/checkout/sessions', {
        customer,
        status: 'open',
      });
      return open
        .filter((session) => session.metadata?.portal_target === purpose)
        .sort((a, b) => b.created - a.created || (a.id < b.id ? 1 : -1));
    };
    /** Closes a payable page. False when it was paid or closed just before. */
    const expire = async (session: StripeSession) => {
      try {
        await stripe(
          'POST',
          `/checkout/sessions/${encodeURIComponent(session.id)}/expire`,
        );
        return true;
      } catch (error) {
        if (error instanceof StripeError && error.status === 400) return false;
        throw error;
      }
    };

    // An older tab must not be payable too. This comes before the Stripe read:
    // a page paid a moment ago then counts below, and closing one also ends the
    // unfinished subscription a declined card leaves behind.
    await claimCustomers(deps, owner);
    const customers = await ownedCustomers(db, owner);
    for (const id of customers) {
      try {
        for (const session of await openSessions(id)) await expire(session);
      } catch (error) {
        if (!isMissing(error)) throw error;
      }
    }
    await syncCustomers(deps, customers);
    const [billing, work] = await Promise.all([
      readOwnerRows(db, owner),
      readWork(db, owner),
    ]);
    const wanted = keysToBuy(
      planContext(owner, billing, work, deps.now()),
      target,
    );
    if ('message' in wanted) return refuse(wanted.message);
    const processing = billing.items.some(
      (item) =>
        item.status === 'incomplete' &&
        wanted.keys.includes(itemKey(item) ?? '') &&
        // Another plugin's unfinished payment does not matter here.
        (target.kind === 'elite' ||
          !item.client_service_id ||
          item.client_service_id === target.serviceId),
    );
    if (processing) return refuse(PROCESSING);

    const stray = await findStrayPayment(deps, owner, wanted.keys);
    if (stray) {
      const first = await recordNotice(
        deps,
        maybePaidId(stray, owner),
        'maybe-paid',
        stray.stripe_subscription_id,
      );
      if (first) {
        await deps.notify({
          kind: 'maybe-paid',
          clientId: owner.clientId,
          service: describe([stray]),
        });
      }
      return refuse(MAYBE_PAID);
    }

    const lines: StripeParams = {};
    for (const [index, key] of wanted.keys.entries()) {
      const price = await publishedPrice(stripe, key);
      if (!price) return refuse(TRY_LATER);
      lines[`line_items[${index}][price]`] = price;
      lines[`line_items[${index}][quantity]`] = 1;
    }

    const customer = await ensureCustomer(deps, owner);
    const page = `${siteConfig.siteUrl}/dashboard`;
    const created = await stripe<StripeSession>('POST', '/checkout/sessions', {
      mode: 'subscription',
      customer,
      client_reference_id: owner.userId,
      ...lines,
      allow_promotion_codes: true,
      success_url: `${page}?billing=paid#plan`,
      cancel_url: `${page}#plan`,
      integration_identifier: 'ftd_portal_plans_qhzmvkta',
      'metadata[source]': 'feethedev-site:portal',
      'metadata[portal_target]': purpose,
      'subscription_data[metadata][source]': 'feethedev-site:portal',
      'subscription_data[metadata][portal_service_id]':
        target.kind === 'upkeep' ? target.serviceId : undefined,
    });

    // Two tabs in the same moment: only the newest stays payable.
    const [newest = created, ...others] = await openSessions(customer);
    for (const other of others) {
      if (await expire(other)) continue;
      const { status } = await stripe<StripeSession>(
        'GET',
        `/checkout/sessions/${encodeURIComponent(other.id)}`,
      );
      if (status === 'complete') {
        await expire(newest);
        return refuse(PROCESSING);
      }
    }
    return newest.url ? { ok: true, url: newest.url } : refuse(TRY_LATER);
  } catch (error) {
    console.error('[billing] checkout failed', String(error));
    return refuse(TRY_LATER);
  }
}

// ---------------------------------------------------------------------------
// Managing and cancelling
// ---------------------------------------------------------------------------

export type ManageTarget =
  | { kind: 'manage'; customerId: string }
  | { kind: 'cancel'; subscriptionId: string };

/** Opens Stripe's billing page, or its cancel step for one subscription. */
export async function openBilling(
  deps: BillingDeps,
  owner: BillingOwner,
  target: ManageTarget,
): Promise<OpenResult> {
  const back = `${siteConfig.siteUrl}/dashboard?billing=back#plan`;
  const params: StripeParams = { return_url: back };
  try {
    const owned = await ownedCustomers(deps.db, owner);
    let customer: string | undefined;
    if (target.kind === 'manage') {
      customer = target.customerId;
    } else {
      const [item] = await itemsOfSubscription(deps.db, target.subscriptionId);
      customer = item?.stripe_customer_id;
      params['flow_data[type]'] = 'subscription_cancel';
      params['flow_data[subscription_cancel][subscription]'] =
        target.subscriptionId;
      params['flow_data[after_completion][type]'] = 'redirect';
      params['flow_data[after_completion][redirect][return_url]'] = back;
    }
    if (!customer || !owned.includes(customer)) {
      return refuse('We could not find that on your account.');
    }
    const session = await deps.stripe<{ url: string }>(
      'POST',
      '/billing_portal/sessions',
      { customer, ...params },
    );
    return { ok: true, url: session.url };
  } catch (error) {
    console.error('[billing] billing page failed', String(error));
    return refuse('Billing is not available right now. Try again soon.');
  }
}

// ---------------------------------------------------------------------------
// Studio
// ---------------------------------------------------------------------------

export type AdminBilling = OwnerBilling & {
  notices: PortalBillingNoticeRow[];
  /** Who paid, for unattached customers. Read now and never stored. */
  payers: Record<string, string>;
};

const PAYERS_READ = 20;

/** Everything for "Plans and payments". Null when 0007 is not applied. */
export async function loadAdminBilling(
  deps: BillingDeps,
): Promise<AdminBilling | null> {
  const { db, stripe } = deps;
  try {
    const [items, direct, notices] = await Promise.all([
      db
        .prepare(`${ITEM_SELECT} order by i.created_at, i.stripe_item_id`)
        .all<BillingItem>(),
      db
        .prepare(
          `select * from portal_direct_billing
           where ended_at is null order by started_at`,
        )
        .all<PortalDirectBillingRow>(),
      db
        .prepare(
          'select * from portal_billing_notices order by created_at desc',
        )
        .all<PortalBillingNoticeRow>(),
    ]);
    const unattached = new Set(
      items.results
        .filter(
          (item) => !item.client_id && itemState(item, deps.now()) !== 'gone',
        )
        .map((item) => item.stripe_customer_id),
    );
    const payers = await Promise.all(
      [...unattached].slice(0, PAYERS_READ).map(async (id) => {
        try {
          const { name, email } = await stripe<{
            name?: string | null;
            email?: string | null;
          }>('GET', `/customers/${encodeURIComponent(id)}`);
          return [id, [name, email].filter(Boolean).join(', ') || id];
        } catch {
          return [id, id];
        }
      }),
    );
    return {
      items: items.results,
      direct: direct.results,
      notices: notices.results,
      payers: Object.fromEntries(payers),
    };
  } catch (error) {
    console.error('[billing] admin load failed', String(error));
    return null;
  }
}

/** Re-reads every subscription in Stripe, and any we hold that it left out. */
export async function refreshFromStripe(
  deps: BillingDeps,
): Promise<{ read: number; missing: number }> {
  // King Fee is looking at the page, so nothing is posted to Google Chat.
  const quiet: BillingDeps = { ...deps, notify: async () => undefined };
  const readAt = deps.now();
  const subscriptions = await listAll<StripeSubscription>(
    deps.stripe,
    '/subscriptions',
    { 'expand[]': 'data.latest_invoice' },
  );
  for (const subscription of subscriptions) {
    const saved = await saveSubscription(quiet, subscription, readAt);
    await announce(quiet, saved.before, saved.after);
  }
  // Stripe leaves cancelled subscriptions out of that list.
  const listed = new Set(subscriptions.map((entry) => entry.id));
  const { results } = await deps.db
    .prepare(
      `select distinct stripe_subscription_id as id
       from portal_subscription_items
       where status not in ('canceled', 'incomplete_expired')`,
    )
    .all<{ id: string }>();
  let missing = 0;
  for (const { id } of results) {
    if (listed.has(id)) continue;
    try {
      await syncSubscription(quiet, id);
    } catch (error) {
      // Saved from another Stripe account, or from test mode.
      if (!isMissing(error)) throw error;
      missing += 1;
    }
  }
  return { read: subscriptions.length, missing };
}

const changed = (result: { meta: { changes?: number } }) =>
  (result.meta.changes ?? 0) > 0;

/** Attaches a Stripe customer, and everything on it, to a client. */
export async function attachCustomer(
  deps: BillingDeps,
  customerId: string,
  clientId: string,
): Promise<boolean> {
  const { db } = deps;
  const [updated] = await db.batch([
    db
      .prepare(
        // The sign-in that paid no longer has a claim to it.
        `update portal_billing_customers
         set client_id = ?1, clerk_user_id = null, updated_at = ?2
         where stripe_customer_id = ?3
           and exists (select 1 from portal_clients where id = ?1)`,
      )
      .bind(clientId, iso(deps.now()), customerId),
    // A plugin of the previous client is not this one's.
    db
      .prepare(
        `update portal_subscription_items
         set client_service_id = null, studio_linked = 0
         where stripe_customer_id = ?1 and client_service_id not in
           (select s.id from portal_client_services s
              join portal_billing_customers c on c.client_id = s.client_id
             where c.stripe_customer_id = ?1)`,
      )
      .bind(customerId),
  ]);
  return changed(updated);
}

/** Says which plugin an upkeep covers. It must be the same client's. */
export async function linkPlugin(
  deps: BillingDeps,
  itemId: string,
  serviceId: string | null,
): Promise<boolean> {
  return changed(
    await deps.db
      .prepare(
        `update portal_subscription_items
         set client_service_id = ?1, studio_linked = 1
         where stripe_item_id = ?2 and (?1 is null or exists (
           select 1 from portal_client_services s
             join portal_billing_customers c on c.client_id = s.client_id
            where s.id = ?1 and c.stripe_customer_id =
              portal_subscription_items.stripe_customer_id))`,
      )
      .bind(serviceId, itemId)
      .run(),
  );
}

/** Names a payment whose Stripe price carries no known tag. */
export async function nameItem(
  deps: BillingDeps,
  itemId: string,
  serviceKey: string,
): Promise<boolean> {
  if (!monthlyFacts(serviceKey)) return false;
  return changed(
    await deps.db
      .prepare(
        `update portal_subscription_items set studio_service_key = ?
         where stripe_item_id = ? and service_key is null`,
      )
      .bind(serviceKey, itemId)
      .run(),
  );
}

/** Turns "billed outside Stripe" on or off for one client and service. */
export async function setDirectBilling(
  deps: BillingDeps,
  clientId: string,
  serviceKey: string,
  on: boolean,
): Promise<boolean> {
  const now = iso(deps.now());
  if (!on) {
    return changed(
      await deps.db
        .prepare(
          `update portal_direct_billing set ended_at = ?
           where client_id = ? and service_key = ? and ended_at is null`,
        )
        .bind(now, clientId, serviceKey)
        .run(),
    );
  }
  if (!monthlyFacts(serviceKey)) return false;
  await deps.db
    .prepare(
      `insert into portal_direct_billing (id, client_id, service_key, started_at)
       values (?, ?, ?, ?)
       on conflict (client_id, service_key) where ended_at is null do nothing`,
    )
    .bind(crypto.randomUUID(), clientId, serviceKey, now)
    .run();
  return true;
}

/** Keeps an alert out of "Needs attention". */
export async function markHandled(
  deps: BillingDeps,
  noticeId: string,
  kind: string,
): Promise<void> {
  const now = iso(deps.now());
  await deps.db
    .prepare(
      `insert into portal_billing_notices (id, kind, created_at, handled_at)
       values (?, ?, ?, ?)
       on conflict (id) do update set handled_at = excluded.handled_at`,
    )
    .bind(noticeId, kind, now, now)
    .run();
}
