'use server';

import { revalidatePath } from 'next/cache';

import {
  attachCustomer,
  linkPlugin,
  markHandled,
  nameItem,
  refreshFromStripe,
  setDirectBilling,
  type BillingDeps,
} from '@/lib/portal/billing';
import { getBillingDeps } from '@/lib/portal/billing-deps';
import { getPortalViewer } from '@/lib/portal/server';
import type { ActionResult } from '@/lib/portal/shared';

const failed = (message: string): ActionResult => ({ ok: false, message });

function text(form: FormData, field: string): string {
  const value = form.get(field);
  return typeof value === 'string' ? value.trim().slice(0, 300) : '';
}

/** Runs a studio-only change. `work` returns the message to show. */
async function asStudio(
  work: (deps: BillingDeps) => Promise<string | ActionResult>,
): Promise<ActionResult> {
  const viewer = await getPortalViewer();
  const deps = getBillingDeps();
  if (!viewer?.isAdmin || !deps) return failed('Studio access required.');
  try {
    const result = await work(deps);
    if (typeof result !== 'string') return result;
    revalidatePath('/dashboard');
    revalidatePath('/dashboard/admin');
    return { ok: true, message: result };
  } catch (error) {
    console.error('[billing] admin change failed', String(error));
    return failed('That did not work. Nothing may have changed. Try again.');
  }
}

export async function refreshPlans(): Promise<ActionResult> {
  return asStudio(async (deps) => {
    const { read, missing } = await refreshFromStripe(deps);
    const done = `Read ${read} ${read === 1 ? 'subscription' : 'subscriptions'} from Stripe.`;
    return missing > 0
      ? `${done} ${missing} saved here ${missing === 1 ? 'is' : 'are'} not in this Stripe account.`
      : done;
  });
}

export async function attachPayment(form: FormData): Promise<ActionResult> {
  const customerId = text(form, 'customerId');
  const clientId = text(form, 'clientId');
  if (!clientId) return failed('Pick a client.');
  return asStudio(async (deps) =>
    (await attachCustomer(deps, customerId, clientId))
      ? 'Attached.'
      : failed('That client or payment no longer exists. Refresh the page.'),
  );
}

export async function linkPaymentPlugin(form: FormData): Promise<ActionResult> {
  return asStudio(async (deps) =>
    (await linkPlugin(
      deps,
      text(form, 'itemId'),
      text(form, 'serviceId') || null,
    ))
      ? 'Saved.'
      : failed('That plugin belongs to another client.'),
  );
}

export async function namePayment(form: FormData): Promise<ActionResult> {
  const serviceKey = text(form, 'serviceKey');
  if (!serviceKey) return failed('Pick a service.');
  return asStudio(async (deps) =>
    (await nameItem(deps, text(form, 'itemId'), serviceKey))
      ? 'Saved. The client can see it now.'
      : failed('Stripe already names this payment. Refresh the page.'),
  );
}

export async function billOutsideStripe(form: FormData): Promise<ActionResult> {
  const clientId = text(form, 'clientId');
  const serviceKey = text(form, 'serviceKey');
  const on = text(form, 'on') === 'yes';
  if (!clientId) return failed('Pick a client.');
  if (!serviceKey) return failed('Pick a service.');
  return asStudio(async (deps) =>
    (await setDirectBilling(deps, clientId, serviceKey, on))
      ? on
        ? 'Saved. It counts as paid until you turn it off.'
        : 'Turned off.'
      : failed('Refresh the page and try again.'),
  );
}

export async function handleNotice(form: FormData): Promise<ActionResult> {
  const id = text(form, 'noticeId');
  const kind = text(form, 'kind');
  if (!id || !kind) return failed('Refresh the page and try again.');
  return asStudio(async (deps) => {
    await markHandled(deps, id, kind);
    return 'Marked handled.';
  });
}
