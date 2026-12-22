import 'server-only';

const API = 'https://api.stripe.com/v1';
export const STRIPE_API_VERSION = '2026-03-25.dahlia';

export type StripeParams = Record<
  string,
  string | number | boolean | undefined
>;

/** Calls Stripe's REST API. Swapped for a stand-in by the billing tests. */
export type StripeRequest = <T>(
  method: 'GET' | 'POST',
  path: string,
  params?: StripeParams,
  options?: { idempotencyKey?: string },
) => Promise<T>;

export class StripeError extends Error {
  status: number;
  code: string | null;
  constructor(status: number, message: string, code: string | null = null) {
    super(`stripe_${status}: ${message}`);
    this.name = 'StripeError';
    this.status = status;
    this.code = code;
  }
}

export const stripeRequest: StripeRequest = async <T>(
  method: 'GET' | 'POST',
  path: string,
  params: StripeParams = {},
  options: { idempotencyKey?: string } = {},
): Promise<T> => {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error('stripe_unconfigured');
  const body = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) {
    if (value !== undefined) body.append(name, String(value));
  }
  const query = method === 'GET' && body.size ? `?${body}` : '';
  const response = await fetch(`${API}${path}${query}`, {
    method,
    headers: {
      Authorization: `Bearer ${key}`,
      // Embedded checkout (`ui_mode: embedded_page`) needs this API version.
      'Stripe-Version': STRIPE_API_VERSION,
      ...(method === 'POST'
        ? { 'Content-Type': 'application/x-www-form-urlencoded' }
        : {}),
      ...(options.idempotencyKey
        ? { 'Idempotency-Key': options.idempotencyKey }
        : {}),
    },
    body: method === 'POST' ? body : undefined,
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await response.json()) as T & {
    error?: { message?: string; code?: string };
  };
  if (!response.ok) {
    throw new StripeError(
      response.status,
      json.error?.message ?? '',
      json.error?.code ?? null,
    );
  }
  return json;
};
