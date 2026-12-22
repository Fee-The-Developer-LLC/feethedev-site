import 'server-only';

import { getDb, getStripeWebhookSecret, plansVisible } from '@/lib/db';
import type { PortalClientRow, PortalClientServiceRow } from '@/lib/db/types';
import {
  loadAdminBilling,
  loadOwnerBilling,
  planContext,
  type AdminBilling,
  type BillingAlert,
  type BillingDeps,
  type BillingOwner,
  type OwnerWork,
} from '@/lib/portal/billing';
import { notifyStudioOfBilling } from '@/lib/portal/notify';
import {
  buildPlanView,
  careRows,
  paidMessage,
  upkeepViews,
  type PlanView,
  type UpkeepView,
} from '@/lib/portal/plans';
import type { PortalViewer } from '@/lib/portal/server';
import { stripeRequest } from '@/lib/stripe-api';

/** The real database, Stripe and Google Chat, or null until all are set up. */
export function getBillingDeps(): BillingDeps | null {
  const db = getDb();
  if (!db || !getStripeWebhookSecret()) return null;

  const notify = async ({ kind, clientId, service }: BillingAlert) => {
    try {
      const client = clientId
        ? await db
            .prepare(
              'select display_name, company from portal_clients where id = ?',
            )
            .bind(clientId)
            .first<Pick<PortalClientRow, 'display_name' | 'company'>>()
        : null;
      await notifyStudioOfBilling({ kind, client, service });
    } catch (error) {
      console.error('[billing] alert failed', String(error));
    }
  };
  return { db, stripe: stripeRequest, notify, now: Date.now };
}

export function billingOwner(viewer: PortalViewer): BillingOwner {
  const { client, switchedOffClientId, verifiedEmails } = viewer;
  return {
    userId: viewer.userId,
    clientId: client?.id ?? switchedOffClientId,
    canBuy: !switchedOffClientId && verifiedEmails.length > 0,
    severalClients: viewer.severalClients,
    verifiedEmails,
    name: client ? (client.company ?? client.display_name) : viewer.firstName,
  };
}

/** What the plan panel and the plugin cards show. */
export type DashboardPlan = {
  /** Null when it could not be read. */
  view: PlanView | null;
  /** The Premium line for a plugin's card, by service id. */
  upkeep: Record<string, UpkeepView>;
  /** Shown once, to a client just back from paying. */
  message: string | null;
};

/**
 * The signed-in account's plan, or null while plans are not shown to clients.
 * `returned` is the `billing` part of the address Stripe sends them back to.
 */
export async function loadDashboardPlan(
  viewer: PortalViewer,
  work: OwnerWork,
  returned: string | undefined,
): Promise<{ plan: DashboardPlan; paidRows: PortalClientServiceRow[] } | null> {
  const deps = getBillingDeps();
  if (!deps || !plansVisible()) return null;

  const owner = billingOwner(viewer);
  const billing = viewer.clientLookupFailed
    ? null
    : await loadOwnerBilling(deps, owner, {
        fresh: returned === 'paid' || returned === 'back',
      });
  if (!billing) {
    return { plan: { view: null, upkeep: {}, message: null }, paidRows: [] };
  }
  const context = planContext(owner, billing, work, deps.now());
  const view = buildPlanView(context);
  return {
    plan: {
      view,
      upkeep: Object.fromEntries(upkeepViews(context)),
      message: returned === 'paid' ? paidMessage(view) : null,
    },
    paidRows: careRows(context),
  };
}

export type AdminBillingView = {
  now: number;
  /** Null when migration 0007 is not applied. */
  billing: AdminBilling | null;
  /** Start of every link to this account's Stripe pages. */
  stripeUrl: string;
  visibleToClients: boolean;
};

/** For /dashboard/admin, or null until Stripe is set up. */
export async function loadAdminBillingView(): Promise<AdminBillingView | null> {
  const deps = getBillingDeps();
  if (!deps) return null;
  const testKey = /^(sk|rk)_test_/.test(process.env.STRIPE_SECRET_KEY ?? '');
  return {
    now: deps.now(),
    billing: await loadAdminBilling(deps),
    stripeUrl: `https://dashboard.stripe.com/${testKey ? 'test/' : ''}`,
    visibleToClients: plansVisible(),
  };
}
