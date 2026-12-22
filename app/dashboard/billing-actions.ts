'use server';

import { plansVisible } from '@/lib/db';
import {
  openBilling,
  startCheckout,
  type CheckoutTarget,
  type ManageTarget,
  type OpenResult,
} from '@/lib/portal/billing';
import { billingOwner, getBillingDeps } from '@/lib/portal/billing-deps';
import { getPortalViewer } from '@/lib/portal/server';

export type PlanTarget = CheckoutTarget | ManageTarget;

const isId = (value: unknown): value is string =>
  typeof value === 'string' && /^[\w-]{1,100}$/.test(value);

/**
 * Opens one of Stripe's pages for the signed-in account. The browser only says
 * which button was pressed; the account, price and customer come from here.
 */
export async function openPlanPage(target: PlanTarget): Promise<OpenResult> {
  const deps = getBillingDeps();
  const viewer = await getPortalViewer();
  if (!viewer) {
    return { ok: false, message: 'Your session expired. Sign in again.' };
  }
  if (!deps || !plansVisible() || viewer.clientLookupFailed) {
    return {
      ok: false,
      message: 'Billing is not available right now. Try again soon.',
    };
  }
  const owner = billingOwner(viewer);
  switch (target?.kind) {
    case 'elite':
      return startCheckout(deps, owner, { kind: 'elite' });
    case 'upkeep':
      if (!isId(target.serviceId)) break;
      return startCheckout(deps, owner, {
        kind: 'upkeep',
        serviceId: target.serviceId,
      });
    case 'manage':
      if (!isId(target.customerId)) break;
      return openBilling(deps, owner, {
        kind: 'manage',
        customerId: target.customerId,
      });
    case 'cancel':
      if (!isId(target.subscriptionId)) break;
      return openBilling(deps, owner, {
        kind: 'cancel',
        subscriptionId: target.subscriptionId,
      });
  }
  return { ok: false, message: 'Refresh the page and try again.' };
}
