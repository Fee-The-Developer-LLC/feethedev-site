import 'server-only';

import { getCloudflareContext } from '@opennextjs/cloudflare';

/**
 * Cloudflare bindings used by the site.
 *
 * `DB`      D1 database `feethedev-db` (see migrations/ and wrangler.jsonc).
 * `UPLOADS` R2 bucket for client-portal files (private; served only through
 *           /api/portal/files/[id] after a Clerk ownership check).
 * `PORTAL_EMAIL` optional Cloudflare Email Service `send_email` binding used
 *           to tell the studio about new client messages. Not bound in
 *           wrangler.jsonc yet; every caller works without it.
 *
 * The interfaces below are the minimal surface this repo calls, so the app
 * does not need the full @cloudflare/workers-types package in its DOM build.
 */

export type D1Value = string | number | null;

export interface D1Result<T = Record<string, unknown>> {
  results: T[];
  success: boolean;
  meta: { changes?: number } & Record<string, unknown>;
}

export interface D1PreparedStatement {
  bind(...values: D1Value[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run(): Promise<D1Result>;
}

export interface D1Database {
  prepare(sql: string): D1PreparedStatement;
  batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>;
}

export interface R2ObjectBody {
  body: ReadableStream;
  size: number;
  httpMetadata?: { contentType?: string };
}

export interface R2UploadedPart {
  partNumber: number;
  etag: string;
}

export interface R2MultipartUpload {
  uploadId: string;
  uploadPart(partNumber: number, value: ArrayBuffer): Promise<R2UploadedPart>;
  complete(parts: R2UploadedPart[]): Promise<{ size: number }>;
}

export interface R2Bucket {
  get(key: string): Promise<R2ObjectBody | null>;
  head(key: string): Promise<{ size: number } | null>;
  createMultipartUpload(
    key: string,
    options?: { httpMetadata?: { contentType?: string } },
  ): Promise<R2MultipartUpload>;
  resumeMultipartUpload(key: string, uploadId: string): R2MultipartUpload;
  delete(keys: string | string[]): Promise<void>;
}

/** Structured `send()` of a Cloudflare Email Service `send_email` binding. */
export interface SendEmailBinding {
  send(message: {
    from: string | { email: string; name: string };
    to: string | string[];
    subject: string;
    text?: string;
    html?: string;
    replyTo?: string;
  }): Promise<{ messageId: string }>;
}

type Bindings = {
  DB?: D1Database;
  UPLOADS?: R2Bucket;
  PORTAL_EMAIL?: SendEmailBinding;
  PORTAL_NOTIFY_TO?: string;
  PORTAL_NOTIFY_FROM?: string;
  PORTAL_GCHAT_WEBHOOK_URL?: string;
  PORTAL_ANALYTICS_API_TOKEN?: string;
  PORTAL_ANALYTICS_ACCOUNT_ID?: string;
  GOOGLE_OAUTH_CLIENT_ID?: string;
  GOOGLE_OAUTH_CLIENT_SECRET?: string;
  GOOGLE_OAUTH_REFRESH_TOKEN?: string;
  DRIVE_INTAKE_FOLDER_ID?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  PORTAL_PLANS?: string;
  PORTAL_SITE_EDITOR_GITHUB_TOKEN?: string;
  PORTAL_SITE_SYNC_PRIVATE_KEY?: string;
};

function bindings(): Bindings {
  try {
    return getCloudflareContext().env as unknown as Bindings;
  } catch {
    // Outside a Workers request (build, bare `next dev` without bindings).
    return {};
  }
}

/** D1 database, or `null` when the binding is not configured. */
export function getDb(): D1Database | null {
  return bindings().DB ?? null;
}

/**
 * Lets work finish after the browser that asked for it has gone. A Worker
 * drops a request's unfinished work when its browser disconnects; this keeps
 * the given work running, so a save that is half way through several outside
 * calls is not left half made. Outside a Workers request it does nothing.
 */
export function finishEvenIfClosed(work: Promise<unknown>): void {
  try {
    getCloudflareContext().ctx.waitUntil(work.catch(() => undefined));
  } catch {
    // Not a Workers request.
  }
}

/** R2 uploads bucket, or `null` until R2 is enabled and bound. */
export function getUploadsBucket(): R2Bucket | null {
  return bindings().UPLOADS ?? null;
}

export type PortalMailer = {
  binding: SendEmailBinding;
  from: string;
  to: string;
};

/**
 * Email sender for portal notifications, or `null` until the PORTAL_EMAIL
 * binding, the PORTAL_NOTIFY_FROM sender and the PORTAL_NOTIFY_TO recipient
 * (a Worker secret, never in code) are all configured.
 */
export function getPortalMailer(): PortalMailer | null {
  const env = bindings();
  const from = env.PORTAL_NOTIFY_FROM ?? process.env.PORTAL_NOTIFY_FROM ?? '';
  const to = env.PORTAL_NOTIFY_TO ?? process.env.PORTAL_NOTIFY_TO ?? '';
  if (!env.PORTAL_EMAIL || !from.trim() || !to.trim()) return null;
  return { binding: env.PORTAL_EMAIL, from: from.trim(), to: to.trim() };
}

/**
 * Google Chat incoming-webhook URL for portal alerts, or `null` until the
 * PORTAL_GCHAT_WEBHOOK_URL Worker secret is set. The URL carries the space's
 * key and token, so it is a secret and never lives in code. Anything that is
 * not an https URL on chat.googleapis.com is ignored.
 */
export function getPortalChatWebhook(): URL | null {
  const env = bindings();
  const raw = (
    env.PORTAL_GCHAT_WEBHOOK_URL ??
    process.env.PORTAL_GCHAT_WEBHOOK_URL ??
    ''
  ).trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (
      url.protocol !== 'https:' ||
      url.hostname !== 'chat.googleapis.com' ||
      !url.pathname.startsWith('/v1/spaces/')
    ) {
      return null;
    }
    return url;
  } catch {
    return null;
  }
}

/**
 * GitHub token for the client site editor, or `null` until the
 * PORTAL_SITE_EDITOR_GITHUB_TOKEN Worker secret is set. It is a fine-grained
 * token for client site repositories only, with Contents and Pull requests set
 * to read and write. It never lives in code and is never sent to a browser.
 */
export function getSiteEditorToken(): string | null {
  const token = (
    bindings().PORTAL_SITE_EDITOR_GITHUB_TOKEN ??
    process.env.PORTAL_SITE_EDITOR_GITHUB_TOKEN ??
    ''
  ).trim();
  return token || null;
}

/** Cloudflare account that owns feethedev-site (also in wrangler.jsonc). */
const SITE_ACCOUNT_ID = '62738e2bb751720449f1cd904f6d175f';

export type PortalAnalyticsConfig = { token: string; accountId: string };

/**
 * Credentials for client-site analytics, or `null` until the
 * PORTAL_ANALYTICS_API_TOKEN Worker secret is set. The token needs only
 * Account > Account Analytics > Read. PORTAL_ANALYTICS_ACCOUNT_ID overrides
 * the account when the Web Analytics sites live in another account.
 */
export function getPortalAnalyticsConfig(): PortalAnalyticsConfig | null {
  const env = bindings();
  const token = (
    env.PORTAL_ANALYTICS_API_TOKEN ??
    process.env.PORTAL_ANALYTICS_API_TOKEN ??
    ''
  ).trim();
  const accountId = (
    env.PORTAL_ANALYTICS_ACCOUNT_ID ??
    process.env.PORTAL_ANALYTICS_ACCOUNT_ID ??
    SITE_ACCOUNT_ID
  ).trim();
  if (!token || !/^[0-9a-f]{32}$/.test(accountId)) return null;
  return { token, accountId };
}

/** `?, ?, ?` placeholder list for an IN clause. */
export function placeholders(count: number): string {
  return Array.from({ length: count }, () => '?').join(', ');
}

/** Current time as an ISO-8601 UTC string (the format every table stores). */
export function nowIso(): string {
  return new Date().toISOString();
}

export type DriveConfig = {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  /** Drive folder that receives /start intakes (no client folder exists yet). */
  intakeFolderId: string | null;
};

/**
 * Google Drive credentials for the records sync, or `null` until the three
 * GOOGLE_OAUTH_* Worker secrets are set. They belong to the Google account
 * that owns the client folders and are never in code. DRIVE_INTAKE_FOLDER_ID
 * is a folder id, not a secret.
 */
export function getDriveConfig(): DriveConfig | null {
  const env = bindings();
  const read = (key: keyof Bindings) =>
    (env[key] ?? process.env[key] ?? '').toString().trim();
  const clientId = read('GOOGLE_OAUTH_CLIENT_ID');
  const clientSecret = read('GOOGLE_OAUTH_CLIENT_SECRET');
  const refreshToken = read('GOOGLE_OAUTH_REFRESH_TOKEN');
  if (!clientId || !clientSecret || !refreshToken) return null;
  const intake = read('DRIVE_INTAKE_FOLDER_ID');
  return {
    clientId,
    clientSecret,
    refreshToken,
    intakeFolderId: /^[A-Za-z0-9_-]{10,100}$/.test(intake) ? intake : null,
  };
}

/**
 * Signing secret of the Stripe webhook, or `null` until the
 * STRIPE_WEBHOOK_SECRET Worker secret is set. Without it (or without the Stripe
 * key) nothing about plans shows anywhere, because Stripe could not tell the
 * site about payments.
 */
export function getStripeWebhookSecret(): string | null {
  const secret = (
    bindings().STRIPE_WEBHOOK_SECRET ??
    process.env.STRIPE_WEBHOOK_SECRET ??
    ''
  ).trim();
  return process.env.STRIPE_SECRET_KEY && secret ? secret : null;
}

/**
 * The key that signs the tool list sent to client sites, or `null` until the
 * PORTAL_SITE_SYNC_PRIVATE_KEY Worker secret is set. It is an Ed25519 private
 * key (PKCS #8, base64) made by scripts/site-sync-key.mjs and never lives in
 * code. Client sites hold only the matching public key.
 */
export function getSiteSyncKey(): string | null {
  const key = (
    bindings().PORTAL_SITE_SYNC_PRIVATE_KEY ??
    process.env.PORTAL_SITE_SYNC_PRIVATE_KEY ??
    ''
  ).trim();
  return key || null;
}

/**
 * Whether clients see plans. Off until PORTAL_PLANS is set to `on`, so existing
 * payers can be attached in admin before anyone sees a buy button.
 */
export function plansVisible(): boolean {
  const value = bindings().PORTAL_PLANS ?? process.env.PORTAL_PLANS ?? '';
  return getStripeWebhookSecret() !== null && value.trim() === 'on';
}
