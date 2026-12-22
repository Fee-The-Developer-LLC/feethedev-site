/**
 * Checks that a webhook really came from Stripe, following
 * https://docs.stripe.com/webhooks#verify-manually. Uses Web Crypto, which
 * Workers and Node both have. Keep this file free of runtime imports.
 */

const TOLERANCE_SECONDS = 300;

const HEX_SHA256 = /^[0-9a-f]{64}$/i;

function fromHex(hex: string): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

/** `body` must be the request text exactly as received. */
export async function verifyStripeSignature(
  body: string,
  header: string | null,
  secret: string,
  nowMs: number = Date.now(),
): Promise<boolean> {
  if (!header || !secret) return false;
  let timestamp = '';
  const signatures: string[] = [];
  for (const part of header.split(',')) {
    const [name, value = ''] = part.trim().split('=', 2);
    if (name === 't') timestamp = value;
    if (name === 'v1' && HEX_SHA256.test(value)) signatures.push(value);
  }
  if (!/^\d{1,12}$/.test(timestamp) || signatures.length === 0) return false;
  if (Math.abs(nowMs / 1000 - Number(timestamp)) > TOLERANCE_SECONDS) {
    return false;
  }

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify'],
  );
  const signed = encoder.encode(`${timestamp}.${body}`);
  // Two signatures arrive while a secret is being rotated. `verify` compares
  // in constant time.
  for (const signature of signatures) {
    if (await crypto.subtle.verify('HMAC', key, fromHex(signature), signed)) {
      return true;
    }
  }
  return false;
}
