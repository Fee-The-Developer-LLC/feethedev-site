import 'server-only';

import { getDb, getSiteSyncKey, nowIso } from '@/lib/db';
import {
  SITE_SYNC_PATH,
  SITE_TOOL_LIMITS,
  manifestBody,
  parseSiteReport,
  signatureHeader,
  toolsOn,
  type PortalSiteToolsRow,
  type SiteReport,
} from '@/lib/portal/site-tools';

type Db = NonNullable<ReturnType<typeof getDb>>;

const tableMissing = (error: unknown) =>
  String(error).includes('no such table');

export type AdminSiteTools = {
  sites: PortalSiteToolsRow[];
  /** False until the PORTAL_SITE_SYNC_PRIVATE_KEY Worker secret is set. */
  canSend: boolean;
};

/**
 * Every connected client site, for studio admins. Null when they could not be
 * read (before migration 0011).
 */
export async function loadAdminSiteTools(): Promise<AdminSiteTools | null> {
  const db = getDb();
  if (!db) return null;
  try {
    const sites = await db
      .prepare('select * from portal_client_site_tools order by created_at')
      .all<PortalSiteToolsRow>();
    return { sites: sites.results, canSend: getSiteSyncKey() !== null };
  } catch (error) {
    if (!tableMissing(error)) {
      console.error('[portal] client sites load failed', error);
    }
    return null;
  }
}

/** The plan name the studio set for a client, if any (migration 0008). */
async function planLabel(db: Db, clientId: string): Promise<string | null> {
  try {
    const row = await db
      .prepare(
        'select plan_label from portal_client_balances where client_id = ?',
      )
      .bind(clientId)
      .first<{ plan_label: string | null }>();
    return row?.plan_label ?? null;
  } catch {
    return null;
  }
}

export type SendResult =
  | { ok: true; report: SiteReport }
  | { ok: false; message: string };

/**
 * Signs a request and sends it to one client's site, then keeps what the site
 * answered.
 *
 *   'list'  sends the tools that are on. The number goes up first, so the site
 *           takes it over whatever it holds.
 *   'ask'   only asks the site what it has. Nothing changes there.
 *
 * The request goes to the saved address and nowhere else: a redirect is treated
 * as a failure, not followed.
 */
export async function sendToSite(
  db: Db,
  clientId: string,
  what: 'list' | 'ask',
): Promise<SendResult> {
  const key = getSiteSyncKey();
  if (!key) {
    return {
      ok: false,
      message:
        'Sending is off until the PORTAL_SITE_SYNC_PRIVATE_KEY Worker secret is set.',
    };
  }

  let site: PortalSiteToolsRow | null;
  if (what === 'list') {
    site = await db
      .prepare(
        `update portal_client_site_tools set seq = seq + 1, updated_at = ?
         where client_id = ? returning *`,
      )
      .bind(nowIso(), clientId)
      .first<PortalSiteToolsRow>();
  } else {
    site = await db
      .prepare('select * from portal_client_site_tools where client_id = ?')
      .bind(clientId)
      .first<PortalSiteToolsRow>();
  }
  if (!site)
    return { ok: false, message: 'Connect a site for this client first.' };

  const body = manifestBody({
    origin: site.origin,
    seq: site.seq,
    plan: await planLabel(db, clientId),
    tools: what === 'list' ? toolsOn(site) : null,
  });

  let result: SendResult;
  try {
    const response = await fetch(site.origin + SITE_SYNC_PATH, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-ftd-signature': await signatureHeader(body, key, Date.now()),
      },
      body,
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
    });
    const text = (await response.text()).slice(0, 64 * 1024);
    let answer: unknown = null;
    try {
      answer = JSON.parse(text);
    } catch {
      // Not JSON: handled below as an answer the dashboard cannot read.
    }
    if (!response.ok) {
      const reason =
        answer && typeof answer === 'object' && 'error' in answer
          ? String((answer as { error: unknown }).error)
          : `It answered ${response.status}.`;
      result = { ok: false, message: `The site did not take it. ${reason}` };
    } else {
      const report = parseSiteReport(answer, site.origin);
      result = report.ok
        ? { ok: true, report: report.value }
        : { ok: false, message: report.message };
    }
  } catch (error) {
    console.error('[portal] client site send failed', error);
    result = { ok: false, message: 'The site could not be reached.' };
  }

  const now = nowIso();
  if (result.ok) {
    await db
      .prepare(
        `update portal_client_site_tools
         set report = ?, reported_at = ?, sent_at = ?, send_error = null
         where client_id = ?`,
      )
      .bind(JSON.stringify(result.report), now, now, clientId)
      .run();
  } else {
    await db
      .prepare(
        `update portal_client_site_tools set sent_at = ?, send_error = ?
         where client_id = ?`,
      )
      .bind(now, result.message.slice(0, SITE_TOOL_LIMITS.error), clientId)
      .run();
  }
  return result;
}
