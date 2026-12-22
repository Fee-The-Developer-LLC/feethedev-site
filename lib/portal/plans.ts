/**
 * Rules for monthly plans: what counts as paid, which plan name shows, what can
 * be started online, and what the studio needs to look at.
 *
 * Pure: rows and published facts in, plain objects out. Reading and writing
 * live in lib/portal/billing.ts, and both the screens and the server's own
 * checks before checkout use the rules here.
 */
import type {
  PortalBillingNoticeRow,
  PortalClientServiceRow,
  PortalDirectBillingRow,
  PortalServiceStatus,
  PortalSubscriptionItemRow,
} from '@/lib/db/types';
import { countWebsites, type ProjectSite } from '@/lib/portal/services';

export type PlanName = 'Free' | 'Premium' | 'Elite' | 'Enterprise';

export const ELITE_KEY = 'website-maintenance-and-support';
const PROTECTION = 'fee-developer-protection';
const CHANGE_BLOCK = 'developer-change-block';
const CLAUDE_UPKEEP = 'ai-plugin-claude-maintenance';
const CHATGPT_UPKEEP = 'ai-plugin-chatgpt-maintenance';

/** Monthly services that carry a plan name. The others are only listed. */
const PLAN_BY_KEY: Record<string, PlanName> = {
  [CLAUDE_UPKEEP]: 'Premium',
  [CHATGPT_UPKEEP]: 'Premium',
  [ELITE_KEY]: 'Elite',
  'cloud-management': 'Enterprise',
  [PROTECTION]: 'Enterprise',
};
export const planFor = (key: string | null): PlanName | null =>
  (key && PLAN_BY_KEY[key]) || null;

const RANK: Record<PlanName, number> = {
  Free: 0,
  Premium: 1,
  Elite: 2,
  Enterprise: 3,
};

/** The upkeep each plugin needs. Other plugins have no monthly price. */
const UPKEEP_BY_PLUGIN: Record<string, string[]> = {
  'ai-plugin-claude': [CLAUDE_UPKEEP],
  'ai-plugin-chatgpt': [CHATGPT_UPKEEP],
  'ai-plugin-all-platforms': [CLAUDE_UPKEEP, CHATGPT_UPKEEP],
};
export const isUpkeep = (key: string) =>
  key === CLAUDE_UPKEEP || key === CHATGPT_UPKEEP;
export const upkeepKeys = (pluginKey: string): string[] =>
  UPKEEP_BY_PLUGIN[pluginKey] ?? [];

/** Protection already covers these, so paying for both is a mistake. */
const COVERED_BY_PROTECTION = [ELITE_KEY, CHANGE_BLOCK];

/** A subscription item with the owner of its Stripe customer. */
export type BillingItem = PortalSubscriptionItemRow & {
  client_id: string | null;
  clerk_user_id: string | null;
};

/** Published facts about a monthly service, or undefined for anything else. */
export type MonthlyFacts = {
  name: string;
  line: string;
  amountCents: number;
  interval: string;
  startingAt: boolean;
};
export type MonthlyFor = (key: string) => MonthlyFacts | undefined;

export type ItemState =
  | 'paid'
  | 'ending'
  | 'overdue'
  | 'waiting'
  | 'paused'
  | 'gone';

export const itemKey = (
  item: Pick<PortalSubscriptionItemRow, 'service_key' | 'studio_service_key'>,
): string | null => item.service_key ?? item.studio_service_key;

/**
 * Whether the month being paid for is the last one. An end date further away
 * still has payments before it.
 */
export const endsWithPeriod = (
  item: Pick<PortalSubscriptionItemRow, 'ends_at' | 'current_period_end'>,
): boolean =>
  item.ends_at !== null &&
  (!item.current_period_end ||
    Date.parse(item.ends_at) <= Date.parse(item.current_period_end));

/** What a subscription item means today, from Stripe's status and our flags. */
export function itemState(
  item: Pick<
    PortalSubscriptionItemRow,
    | 'status'
    | 'paid_once'
    | 'collection_paused'
    | 'ends_at'
    | 'current_period_end'
  >,
  now: number,
): ItemState {
  if (['canceled', 'incomplete_expired', 'unpaid'].includes(item.status)) {
    return 'gone';
  }
  if (item.ends_at && Date.parse(item.ends_at) <= now) return 'gone';
  // Pausing collection leaves Stripe's own status at "active".
  if (item.status === 'paused' || item.collection_paused) return 'paused';
  // So does a bank debit still clearing, or an emailed invoice nobody has paid.
  if (item.status === 'incomplete' || !item.paid_once) return 'waiting';
  if (item.status === 'past_due') return 'overdue';
  return endsWithPeriod(item) ? 'ending' : 'paid';
}

export const countsAsPaid = (state: ItemState) =>
  state === 'paid' || state === 'ending' || state === 'overdue';

/**
 * Whether an item stops the same service being bought again. An "unpaid"
 * subscription no longer counts as a plan but still exists in Stripe. An
 * "incomplete" one is a checkout whose card was declined or never confirmed, so
 * they may try again; startCheckout first makes sure it can no longer be paid.
 */
export const blocksBuying = (item: BillingItem, now: number) =>
  item.status === 'unpaid' ||
  (item.status !== 'incomplete' && itemState(item, now) !== 'gone');

const UNIT: Record<string, string> = {
  day: 'day',
  week: 'week',
  month: 'month',
  year: 'year',
};

/** `$25`, `$24.50`, or another currency when Stripe charges one. */
export function formatAmount(cents: number, currency = 'usd'): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: currency.toUpperCase(),
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);
}

/** `$25 a month`, `$300 every 3 months`. Null when Stripe has no fixed price. */
export function formatRecurring(
  item: Pick<
    PortalSubscriptionItemRow,
    'amount_cents' | 'currency' | 'billing_interval' | 'interval_count'
  >,
): string | null {
  if (item.amount_cents === null) return null;
  const amount = formatAmount(item.amount_cents, item.currency);
  const unit = UNIT[item.billing_interval] ?? item.billing_interval;
  return item.interval_count > 1
    ? `${amount} every ${item.interval_count} ${unit}s`
    : `${amount} a ${unit}`;
}

/** Stripe's dates are UTC, so they are shown as UTC days. */
export function formatDay(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** Everything the rules need to know about one account. */
export type PlanContext = {
  now: number;
  items: BillingItem[];
  direct: PortalDirectBillingRow[];
  /** Null when they could not be read. Empty for an account with no client. */
  services: PortalClientServiceRow[] | null;
  projects: ProjectSite[] | null;
  /** False for a client the studio switched off: they can see and cancel only. */
  canBuy: boolean;
  monthly: MonthlyFor;
};

const liveItems = (context: PlanContext) =>
  context.items.filter((item) => blocksBuying(item, context.now));

const openDirect = (context: PlanContext) =>
  context.direct.filter((row) => !row.ended_at);

/** Services being billed or about to be, in Stripe or directly. */
function takenKeys(context: PlanContext): Set<string> {
  return new Set([
    ...liveItems(context).flatMap((item) => itemKey(item) ?? []),
    ...openDirect(context).map((row) => row.service_key),
  ]);
}

/** A live payment the studio still has to name might be for anything. */
const hasUnnamed = (context: PlanContext) =>
  liveItems(context).some((item) => itemKey(item) === null);

export function currentPlan(context: PlanContext): PlanName {
  const paid = [
    ...context.items
      .filter((item) => countsAsPaid(itemState(item, context.now)))
      .map(itemKey),
    ...openDirect(context).map((row) => row.service_key),
  ];
  return paid.reduce<PlanName>((best, key) => {
    const plan = planFor(key) ?? 'Free';
    return RANK[plan] > RANK[best] ? plan : best;
  }, 'Free');
}

export type EliteAction = 'have' | 'start' | 'ask';

/** Elite is sold online for one site, and only when nothing overlaps. */
export function eliteAction(context: PlanContext): EliteAction {
  const { services, projects, monthly } = context;
  const taken = takenKeys(context);
  if (taken.has(ELITE_KEY)) {
    // Ended by failed payments but still open in Stripe: the studio closes it.
    const elite = liveItems(context).filter(
      (item) => itemKey(item) === ELITE_KEY,
    );
    return elite.length > 0 && elite.every((item) => item.status === 'unpaid')
      ? 'ask'
      : 'have';
  }
  if (!services || !projects) return 'ask';
  if (taken.has(PROTECTION) || hasUnnamed(context)) return 'ask';
  if (countWebsites(projects) > 1) return 'ask';
  // Care with no payment on record may be paid for another way.
  if (projects.some((project) => project.status === 'care')) return 'ask';
  const unpaidCare = services.some(
    (row) =>
      row.status !== 'ended' &&
      monthly(row.service_key)?.line === 'care' &&
      !taken.has(row.service_key),
  );
  return unpaidCare ? 'ask' : 'start';
}

export type UpkeepView = {
  kind: 'later' | 'start' | 'ask' | 'covered' | 'pending';
  text: string;
  /** What "start" would buy. */
  keys: string[];
};

/** Which upkeep item covers which plugin. Unlinked ones go to the first gap. */
function allocateUpkeep(context: PlanContext) {
  const plugins = (context.services ?? []).filter(
    (row) => row.status !== 'ended' && upkeepKeys(row.service_key).length > 0,
  );
  const covered = new Map(
    plugins.map((row) => [row.id, new Map<string, BillingItem>()]),
  );
  const upkeep = liveItems(context).filter((item) =>
    isUpkeep(itemKey(item) ?? ''),
  );
  const spare: BillingItem[] = [];
  for (const item of upkeep) {
    const key = itemKey(item) as string;
    const mine = covered.get(item.client_service_id ?? '');
    if (mine && !mine.has(key)) mine.set(key, item);
    else spare.push(item);
  }
  for (const item of spare) {
    const key = itemKey(item) as string;
    const gap = plugins.find(
      (row) =>
        upkeepKeys(row.service_key).includes(key) &&
        !covered.get(row.id)?.has(key),
    );
    if (gap && !item.client_service_id) covered.get(gap.id)?.set(key, item);
  }
  return covered;
}

function joinPrices(keys: string[], monthly: MonthlyFor): string | null {
  const facts = keys.map(monthly);
  if (facts.some((entry) => !entry)) return null;
  return `${facts
    .map((entry) => formatAmount((entry as MonthlyFacts).amountCents))
    .join(' and ')} a month`;
}

/** The Premium line on a plugin's card, by service id. */
export function upkeepViews(context: PlanContext): Map<string, UpkeepView> {
  const views = new Map<string, UpkeepView>();
  const covered = allocateUpkeep(context);
  const direct = new Set(openDirect(context).map((row) => row.service_key));
  for (const row of context.services ?? []) {
    const mine = covered.get(row.id);
    if (!mine) continue;
    const needed = upkeepKeys(row.service_key);
    const missing = needed.filter((key) => !mine.has(key) && !direct.has(key));
    if (missing.length === 0) {
      const states = [...mine.values()].map((item) =>
        itemState(item, context.now),
      );
      const text = states.includes('waiting')
        ? 'Premium: waiting for your first payment'
        : states.includes('paused')
          ? 'Premium: paused'
          : states.includes('gone')
            ? 'Premium: payment needed'
            : null;
      views.set(row.id, {
        kind: text ? 'pending' : 'covered',
        text: text ?? 'Premium: kept up to date',
        keys: [],
      });
      continue;
    }
    const price = joinPrices(missing, context.monthly);
    if (!price || !context.canBuy) continue;
    if (row.status === 'setup') {
      views.set(row.id, {
        kind: 'later',
        text: `Premium starts when your plugin is delivered: ${price}.`,
        keys: [],
      });
    } else if (row.status === 'active') {
      views.set(row.id, {
        kind: hasUnnamed(context) ? 'ask' : 'start',
        text: `Start Premium, ${price}`,
        keys: hasUnnamed(context) ? [] : missing,
      });
    }
  }
  return views;
}

export type PlanLine = {
  id: string;
  name: string;
  /** The plugin this covers, when the name alone would not say. */
  detail: string | null;
  price: string | null;
  beforeDiscount: boolean;
  text: string;
  tone: 'live' | 'progress' | 'idle' | 'problem';
  /** Opens Stripe's cancel step. `together` names what else it would end. */
  cancel: { subscriptionId: string; together: string[] } | null;
};

export type PlanOffer = {
  plan: PlanName;
  summary: string;
  price: string;
  action:
    | { kind: 'start' }
    | { kind: 'ask' }
    | { kind: 'note'; text: string; href: string | null }
    | { kind: 'links'; links: { label: string; href: string }[] };
};

export type PlanView = {
  plan: PlanName;
  lines: PlanLine[];
  offers: PlanOffer[];
  /** One entry per Stripe customer with anything to manage. */
  manage: { customerId: string; label: string }[];
};

function lineText(item: BillingItem, state: ItemState, now: number) {
  const ends = item.ends_at ? `Ends ${formatDay(item.ends_at)}.` : '';
  if (item.status === 'incomplete') {
    return "Your first payment hasn't gone through yet";
  }
  switch (state) {
    case 'overdue':
      return `Your last payment didn't go through. Update your card. ${ends}`.trim();
    case 'waiting':
      return 'Waiting for your first payment';
    case 'paused':
      return 'Paused';
    case 'ending':
      return `${ends} You won't be charged again.`;
    default: {
      const next = item.current_period_end;
      const renews =
        next && Date.parse(next) > now
          ? `Renews ${formatDay(next)}`
          : 'Renewing now';
      return ends ? `${renews}. ${ends}` : renews;
    }
  }
}

const LINE_TONE: Record<Exclude<ItemState, 'gone'>, PlanLine['tone']> = {
  paid: 'live',
  ending: 'idle',
  overdue: 'problem',
  waiting: 'progress',
  paused: 'idle',
};

function planLines(context: PlanContext): PlanLine[] {
  const { now, monthly, services } = context;
  const nameOf = (item: BillingItem) =>
    monthly(itemKey(item) ?? '')?.name ?? item.service_name;
  const lines = context.items.flatMap((item) => {
    const state = itemState(item, now);
    const key = itemKey(item);
    if (state === 'gone' || !key) return [];
    const plugin = services?.find((row) => row.id === item.client_service_id);
    const cancellable = !endsWithPeriod(item) && item.status !== 'incomplete';
    return [
      {
        key,
        id: item.stripe_item_id,
        name: nameOf(item),
        detail: plugin?.title ?? null,
        price: formatRecurring(item),
        beforeDiscount: item.discounted === 1,
        text: lineText(item, state, now),
        tone: LINE_TONE[state],
        cancel: cancellable
          ? {
              subscriptionId: item.stripe_subscription_id,
              together: context.items
                .filter(
                  (other) =>
                    other.stripe_subscription_id ===
                      item.stripe_subscription_id &&
                    other.stripe_item_id !== item.stripe_item_id,
                )
                .map((other) =>
                  itemKey(other) ? nameOf(other) : 'another service',
                ),
            }
          : null,
      },
    ];
  });
  const direct = openDirect(context).map((row) => ({
    key: row.service_key,
    id: row.id,
    name: monthly(row.service_key)?.name ?? row.service_key,
    detail: null,
    price: null,
    beforeDiscount: false,
    text: 'Billed directly by Fee The Developer',
    tone: 'live' as const,
    cancel: null,
  }));
  const rank = (key: string) => RANK[planFor(key) ?? 'Free'];
  return [...lines, ...direct]
    .sort((a, b) => rank(b.key) - rank(a.key) || a.name.localeCompare(b.name))
    .map(({ key: _key, ...line }) => line);
}

function planOffers(context: PlanContext, plan: PlanName): PlanOffer[] {
  if (!context.canBuy) return [];
  const { monthly } = context;
  const from = (keys: string[]) => {
    const cheapest = Math.min(
      ...keys.map((key) => monthly(key)?.amountCents ?? Infinity),
    );
    return Number.isFinite(cheapest)
      ? `from ${formatAmount(cheapest)} a month`
      : null;
  };
  const offers: (Omit<PlanOffer, 'price'> & { price: string | null })[] = [];

  if (RANK[plan] < RANK.Premium) {
    const upkeep = [...upkeepViews(context).values()];
    const has = (kind: UpkeepView['kind']) =>
      upkeep.some((view) => view.kind === kind);
    let action: PlanOffer['action'] = {
      kind: 'links',
      links: [
        { label: 'Claude plugin', href: '/services/ai-plugin-claude' },
        { label: 'ChatGPT plugin', href: '/services/ai-plugin-chatgpt' },
      ],
    };
    if (has('start')) {
      action = {
        kind: 'note',
        text: "Start it from your plugin's card",
        href: '#services',
      };
    } else if (has('pending')) {
      action = {
        kind: 'note',
        text: "See your plugin's card",
        href: '#services',
      };
    } else if (has('later')) {
      action = {
        kind: 'note',
        text: 'Starts when your plugin is delivered',
        href: null,
      };
    } else if (has('ask') || !context.services) {
      action = { kind: 'ask' };
    }
    offers.push({
      plan: 'Premium',
      summary: 'Your plugin kept up to date',
      price: from([CLAUDE_UPKEEP, CHATGPT_UPKEEP]),
      action,
    });
  }
  if (RANK[plan] < RANK.Elite) {
    const elite = eliteAction(context);
    if (elite !== 'have') {
      offers.push({
        plan: 'Elite',
        summary: 'Website maintenance and support',
        price: from([ELITE_KEY]),
        action: { kind: elite },
      });
    }
  }
  if (RANK[plan] < RANK.Enterprise) {
    offers.push({
      plan: 'Enterprise',
      summary: 'Cloud management, or Fee Developer Protection',
      price: from(['cloud-management', PROTECTION]),
      action: { kind: 'ask' },
    });
  }
  return offers.filter((offer): offer is PlanOffer => offer.price !== null);
}

export function buildPlanView(context: PlanContext): PlanView {
  const plan = currentPlan(context);
  const customers = new Map<string, string[]>();
  for (const item of context.items) {
    const names = customers.get(item.stripe_customer_id) ?? [];
    const key = itemKey(item);
    const name = key && (context.monthly(key)?.name ?? item.service_name);
    if (name && !names.includes(name)) names.push(name);
    customers.set(item.stripe_customer_id, names);
  }
  return {
    plan,
    lines: planLines(context),
    offers: planOffers(context, plan),
    manage: [...customers].map(([customerId, names]) => ({
      customerId,
      label:
        customers.size > 1 && names.length > 0
          ? `Manage billing (${names.join(', ')})`
          : 'Manage billing',
    })),
  };
}

/** For a client just back from paying, once Stripe has been read again. */
export const paidMessage = (view: PlanView): string =>
  view.plan === 'Free' || view.lines.some((line) => line.tone === 'progress')
    ? 'Thank you. Your plan starts as soon as your payment arrives.'
    : `Thank you. You're on ${view.plan}.`;

/**
 * Service rows for care plans being paid for that the studio has not assigned,
 * so they show as cards and drop out of "Available to add".
 */
export function careRows(context: PlanContext): PortalClientServiceRow[] {
  const assigned = new Set(
    (context.services ?? [])
      .filter((row) => row.status !== 'ended')
      .map((row) => row.service_key),
  );
  const statuses = new Map<string, PortalServiceStatus>();
  for (const item of context.items) {
    const key = itemKey(item);
    const state = itemState(item, context.now);
    if (!key || state === 'gone' || item.status === 'incomplete') continue;
    const status = countsAsPaid(state)
      ? 'active'
      : state === 'paused'
        ? 'paused'
        : 'setup';
    if (statuses.get(key) !== 'active') statuses.set(key, status);
  }
  for (const row of openDirect(context))
    statuses.set(row.service_key, 'active');

  return [...statuses].flatMap(([key, status]) => {
    const facts = context.monthly(key);
    if (facts?.line !== 'care' || assigned.has(key)) return [];
    return [
      {
        id: `paid-${key}`,
        submission_id: '',
        client_id: '',
        service_key: key,
        service_name: facts.name,
        title: null,
        status,
        link_url: null,
        features: null,
        note: null,
        created_at: '',
        updated_at: '',
      },
    ];
  });
}

export type AttentionKind =
  | 'unattached'
  | 'unknown'
  | 'duplicate'
  | 'overlap'
  | 'ended-plugin'
  | 'unpaid'
  | 'payment-failed'
  | 'refund'
  | 'dispute'
  | 'fraud'
  | 'maybe-paid';

export type Attention = {
  /** Stable, so "Mark handled" keeps it away. */
  id: string;
  kind: AttentionKind;
  subscriptionId: string | null;
};

/**
 * What the studio needs to look at: stored alerts, plus anything wrong in the
 * current rows. Items already marked handled are left out.
 */
export function attention({
  now,
  items,
  direct,
  services,
  notices,
}: {
  now: number;
  items: BillingItem[];
  direct: PortalDirectBillingRow[];
  services: PortalClientServiceRow[];
  notices: PortalBillingNoticeRow[];
}): Attention[] {
  const found: Attention[] = notices
    .filter((notice) => !notice.handled_at && notice.kind in STORED_KINDS)
    .map((notice) => ({
      id: notice.id,
      kind: notice.kind as AttentionKind,
      subscriptionId: notice.stripe_subscription_id,
    }));

  const live = items.filter((item) => itemState(item, now) !== 'gone');
  for (const item of items) {
    if (item.status === 'unpaid') {
      found.push({
        id: `unpaid:${item.stripe_item_id}`,
        kind: 'unpaid',
        subscriptionId: item.stripe_subscription_id,
      });
    }
  }
  const seenCustomers = new Set<string>();
  const byOwner = new Map<string, BillingItem[]>();
  for (const item of live) {
    const subscriptionId = item.stripe_subscription_id;
    if (!item.client_id && !seenCustomers.has(item.stripe_customer_id)) {
      seenCustomers.add(item.stripe_customer_id);
      found.push({
        id: `unattached:${item.stripe_customer_id}`,
        kind: 'unattached',
        subscriptionId,
      });
    }
    if (!itemKey(item)) {
      found.push({
        id: `unknown:${item.stripe_item_id}`,
        kind: 'unknown',
        subscriptionId,
      });
    }
    const plugin = services.find((row) => row.id === item.client_service_id);
    if (plugin?.status === 'ended' && !endsWithPeriod(item)) {
      found.push({
        id: `ended-plugin:${item.stripe_item_id}`,
        kind: 'ended-plugin',
        subscriptionId,
      });
    }
    const owner = item.client_id ?? item.clerk_user_id;
    if (owner) byOwner.set(owner, [...(byOwner.get(owner) ?? []), item]);
  }

  for (const [owner, owned] of byOwner) {
    const directly = new Set(
      direct
        .filter((row) => row.client_id === owner && !row.ended_at)
        .map((row) => row.service_key),
    );
    const byKey = new Map<string, BillingItem[]>();
    for (const item of owned) {
      const key = itemKey(item);
      if (key) byKey.set(key, [...(byKey.get(key) ?? []), item]);
    }
    for (const [key, same] of byKey) {
      // One upkeep per plugin is expected; anything past that is a repeat.
      const allowed = isUpkeep(key)
        ? Math.max(
            1,
            services.filter(
              (row) =>
                row.client_id === owner &&
                row.status !== 'ended' &&
                upkeepKeys(row.service_key).includes(key),
            ).length,
          )
        : 1;
      const linked = same.flatMap((item) => item.client_service_id ?? []);
      if (
        directly.has(key) ||
        same.length > allowed ||
        new Set(linked).size < linked.length
      ) {
        const ids = same.map((item) => item.stripe_item_id).sort();
        found.push({
          id: `duplicate:${ids.join('+')}`,
          kind: 'duplicate',
          subscriptionId: same[same.length - 1].stripe_subscription_id,
        });
      }
    }
    const protection = byKey.get(PROTECTION)?.[0];
    for (const key of COVERED_BY_PROTECTION) {
      const other = byKey.get(key)?.[0];
      const both =
        (protection || directly.has(PROTECTION)) &&
        (other || directly.has(key));
      const inStripe = other ?? protection;
      if (both && inStripe) {
        found.push({
          id: `overlap:${protection?.stripe_item_id ?? 'direct'}+${other?.stripe_item_id ?? key}`,
          kind: 'overlap',
          subscriptionId: inStripe.stripe_subscription_id,
        });
      }
    }
  }

  const handled = new Set(
    notices.filter((notice) => notice.handled_at).map((notice) => notice.id),
  );
  return found.filter((entry) => !handled.has(entry.id));
}

/** Alerts that come from an event, not from the current rows. */
const STORED_KINDS: Partial<Record<string, true>> = {
  'payment-failed': true,
  refund: true,
  dispute: true,
  fraud: true,
  'maybe-paid': true,
};
