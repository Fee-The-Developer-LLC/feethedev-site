import 'server-only';

import { getCloudflareContext } from '@opennextjs/cloudflare';

/**
 * Cloudflare bindings used by the site.
 *
 * `DB`      D1 database `feethedev-db` (see migrations/ and wrangler.jsonc).
 * `UPLOADS` R2 bucket for client-portal files (private; served only through
 *           /api/portal/files/[id] after a Clerk ownership check).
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

export interface R2Bucket {
  put(
    key: string,
    value: ArrayBuffer | ReadableStream | string,
    options?: { httpMetadata?: { contentType?: string } },
  ): Promise<unknown>;
  get(key: string): Promise<R2ObjectBody | null>;
  delete(keys: string | string[]): Promise<void>;
}

type Bindings = { DB?: D1Database; UPLOADS?: R2Bucket };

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

/** R2 uploads bucket, or `null` until R2 is enabled and bound. */
export function getUploadsBucket(): R2Bucket | null {
  return bindings().UPLOADS ?? null;
}

/** `?, ?, ?` placeholder list for an IN clause. */
export function placeholders(count: number): string {
  return Array.from({ length: count }, () => '?').join(', ');
}

/** Current time as an ISO-8601 UTC string (the format every table stores). */
export function nowIso(): string {
  return new Date().toISOString();
}
