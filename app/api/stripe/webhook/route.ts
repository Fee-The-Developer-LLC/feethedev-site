import { getStripeWebhookSecret } from '@/lib/db';
import { handleStripeEvent, type StripeEvent } from '@/lib/portal/billing';
import { getBillingDeps } from '@/lib/portal/billing-deps';
import { verifyStripeSignature } from '@/lib/stripe-signature';

export const dynamic = 'force-dynamic';

const MAX_BYTES = 1024 * 1024;

const reply = (status: number, message: string) =>
  Response.json({ message }, { status });

/**
 * Stripe's notices about monthly plans. The events to subscribe to are
 * STRIPE_EVENTS in lib/portal/billing.ts. Any answer but 2xx makes Stripe send
 * the notice again later, which is what a failed save needs.
 */
export async function POST(request: Request) {
  const secret = getStripeWebhookSecret();
  const deps = getBillingDeps();
  if (!secret || !deps) return reply(503, 'Not set up');
  if (Number(request.headers.get('content-length')) > MAX_BYTES) {
    return reply(413, 'Too large');
  }

  // The signature covers the exact text, so it is checked before parsing.
  const body = await request.text();
  const signature = request.headers.get('stripe-signature');
  if (!(await verifyStripeSignature(body, signature, secret))) {
    return reply(400, 'Bad signature');
  }

  let type = 'unknown';
  try {
    const event = JSON.parse(body) as StripeEvent;
    type = event.type;
    await handleStripeEvent(deps, event);
  } catch (error) {
    console.error('[billing] webhook failed', type, String(error));
    return reply(500, 'Try again');
  }
  return reply(200, 'ok');
}
