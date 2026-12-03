import { NextResponse } from 'next/server';

import { getDb, getUploadsBucket } from '@/lib/db';

/**
 * Connection check for the Cloudflare D1 and R2 bindings.
 *
 * Reports whether each binding is present and whether `service_catalog` is
 * reachable. Never cached; leaks no credentials (there are none to leak).
 */

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET() {
  const db = getDb();
  const checks = {
    d1Binding: db !== null,
    r2Binding: getUploadsBucket() !== null,
  };

  if (!db) {
    return NextResponse.json(
      { ok: false, reason: 'd1-not-bound', checks },
      { status: 503 },
    );
  }

  try {
    const row = await db
      .prepare(
        'select count(*) as active from service_catalog where active = 1',
      )
      .first<{ active: number }>();
    return NextResponse.json({
      ok: true,
      checks,
      table: {
        name: 'service_catalog',
        reachable: true,
        activeRows: row?.active ?? 0,
      },
    });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        reason: 'query-failed',
        checks,
        table: {
          name: 'service_catalog',
          reachable: false,
          error: error instanceof Error ? error.message : 'unknown',
        },
      },
      { status: 503 },
    );
  }
}
