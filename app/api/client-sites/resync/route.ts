import { NextResponse } from 'next/server';

import { getDb } from '@/lib/db';
import { sendToSite } from '@/lib/portal/site-sync';
import {
  maySendAgain,
  parseSiteOrigin,
  type PortalSiteToolsRow,
} from '@/lib/portal/site-tools';

/**
 * A client site asks for its tool list again, for example after it was offline
 * when a change was sent.
 *
 * Anyone can call this, so it gives nothing away: the answer is the same
 * whether or not the site is known, and no list is in it. A known site is sent
 * its signed list at its saved address, at most once a minute.
 */

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const accepted = () =>
  NextResponse.json(
    { ok: true },
    { status: 202, headers: { 'Cache-Control': 'no-store' } },
  );

export async function POST(request: Request) {
  let site = '';
  try {
    const text = await request.text();
    if (text.length > 1024) return accepted();
    const body: unknown = JSON.parse(text);
    if (body && typeof body === 'object' && 'site' in body) {
      site = String((body as { site: unknown }).site);
    }
  } catch {
    return accepted();
  }
  const origin = parseSiteOrigin(site);
  const db = getDb();
  if (!origin.ok || !db) return accepted();

  try {
    const row = await db
      .prepare('select * from portal_client_site_tools where origin = ?')
      .bind(origin.value)
      .first<PortalSiteToolsRow>();
    // A site that has never been sent a list is not sent one from here: the
    // first send is the studio's, from /dashboard/admin.
    if (row && row.seq > 0 && maySendAgain(row.sent_at, Date.now())) {
      await sendToSite(db, row.client_id, 'list');
    }
  } catch (error) {
    console.error('[portal] client site resync failed', error);
  }
  return accepted();
}
