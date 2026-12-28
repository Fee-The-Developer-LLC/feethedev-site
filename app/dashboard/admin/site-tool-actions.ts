'use server';

import { revalidatePath } from 'next/cache';

import { getDb, nowIso } from '@/lib/db';
import { getPortalViewer } from '@/lib/portal/server';
import type { ActionResult } from '@/lib/portal/shared';
import { sendToSite, type SendResult } from '@/lib/portal/site-sync';
import {
  chooseTools,
  everyTool,
  parseSiteOrigin,
  storedReport,
  type PortalSiteToolsRow,
  type SiteReport,
} from '@/lib/portal/site-tools';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Db = NonNullable<ReturnType<typeof getDb>>;

const denied: ActionResult = { ok: false, message: 'Studio access required.' };
const failed = (message: string): ActionResult => ({ ok: false, message });

function text(form: FormData, field: string): string {
  const value = form.get(field);
  return typeof value === 'string' ? value.trim().slice(0, 1000) : '';
}

async function requireAdmin(): Promise<Db | null> {
  const viewer = await getPortalViewer();
  const db = getDb();
  if (!viewer?.isAdmin || !db) return null;
  return db;
}

function done(result: ActionResult): ActionResult {
  revalidatePath('/dashboard/admin');
  return result;
}

/** What to say when a write fails; names the migration when it is missing. */
function couldNot(what: string, error: unknown): ActionResult {
  console.error(`[portal] ${what} failed`, error);
  const missing = String(error).includes('no such table');
  return failed(
    `Could not ${what}.${missing ? ' This needs database update 0011.' : ''}`,
  );
}

const host = (origin: string) => origin.replace(/^https:\/\//, '');

/** One line on where the site's tools stand after it answered. */
function standing(report: SiteReport): string {
  const on = report.tools.filter((tool) => tool.on && !tool.baseline).length;
  const waiting = report.tools.filter((tool) => tool.on && !tool.ready).length;
  const unknown = report.unknown.length
    ? ` It does not have: ${report.unknown.join(', ')}.`
    : '';
  return `${on} ${on === 1 ? 'add-on is' : 'add-ons are'} on there${
    waiting ? `, ${waiting} still to set up on the site` : ''
  }.${unknown}`;
}

/** Saved here either way; says whether the site took it. */
function sent(origin: string, result: SendResult, saved: string): ActionResult {
  return done(
    result.ok
      ? {
          ok: true,
          message: `Sent to ${host(origin)}. ${standing(result.report)}`,
        }
      : failed(`${saved} ${result.message}`),
  );
}

async function siteOf(
  db: Db,
  clientId: string,
): Promise<PortalSiteToolsRow | null> {
  return db
    .prepare('select * from portal_client_site_tools where client_id = ?')
    .bind(clientId)
    .first<PortalSiteToolsRow>();
}

/**
 * Connects a client's website, or changes its address, then asks the site what
 * tools it has. A new address starts with no add-ons on.
 */
export async function connectClientSite(form: FormData): Promise<ActionResult> {
  const db = await requireAdmin();
  if (!db) return denied;

  const clientId = text(form, 'clientId');
  if (!UUID.test(clientId)) return failed('Pick a client.');
  const origin = parseSiteOrigin(text(form, 'origin'));
  if (!origin.ok) return failed(origin.message);

  try {
    const client = await db
      .prepare('select display_name from portal_clients where id = ?')
      .bind(clientId)
      .first<{ display_name: string }>();
    if (!client) return failed('That client no longer exists.');

    const taken = await db
      .prepare(
        'select client_id from portal_client_site_tools where origin = ? and client_id <> ?',
      )
      .bind(origin.value, clientId)
      .first();
    if (taken)
      return failed('That site is already connected to another client.');

    const now = nowIso();
    // Changing the address clears what the old site said and what was on for
    // it. The number is kept, so it never goes backwards.
    await db
      .prepare(
        `insert into portal_client_site_tools (client_id, origin, created_at, updated_at)
         values (?, ?, ?, ?)
         on conflict (client_id) do update set
           tools_on = case when portal_client_site_tools.origin = excluded.origin
             then portal_client_site_tools.tools_on else '[]' end,
           report = case when portal_client_site_tools.origin = excluded.origin
             then portal_client_site_tools.report else null end,
           reported_at = case when portal_client_site_tools.origin = excluded.origin
             then portal_client_site_tools.reported_at else null end,
           origin = excluded.origin,
           updated_at = excluded.updated_at`,
      )
      .bind(clientId, origin.value, now, now)
      .run();

    const result = await sendToSite(db, clientId, 'ask');
    return done(
      result.ok
        ? {
            ok: true,
            message: `${host(origin.value)} is connected for ${client.display_name}. It has ${result.report.tools.length} tools.`,
          }
        : failed(
            `The address is saved, but the site did not answer. ${result.message}`,
          ),
    );
  } catch (error) {
    return couldNot('connect the site', error);
  }
}

/**
 * Saves which add-ons are on for a client's site and sends the signed list.
 * Only tools the site said it has can be turned on.
 */
export async function saveClientSiteTools(
  form: FormData,
): Promise<ActionResult> {
  const db = await requireAdmin();
  if (!db) return denied;

  const clientId = text(form, 'clientId');
  if (!UUID.test(clientId)) return failed('Pick a client.');

  try {
    const site = await siteOf(db, clientId);
    if (!site) return failed('Connect a site for this client first.');
    const report = storedReport(site);
    if (!report) {
      return failed('Ask the site what it has first, then pick its tools.');
    }
    const ticked = form
      .getAll('tool')
      .filter((value): value is string => typeof value === 'string');
    const tools =
      form.get('all') === 'on'
        ? everyTool(report)
        : chooseTools(report, ticked);

    await db
      .prepare(
        `update portal_client_site_tools set tools_on = ?, updated_at = ?
         where client_id = ?`,
      )
      .bind(JSON.stringify(tools), nowIso(), clientId)
      .run();

    return sent(
      site.origin,
      await sendToSite(db, clientId, 'list'),
      'The list is saved here, but the site does not have it yet.',
    );
  } catch (error) {
    return couldNot('save the tools', error);
  }
}

/** "Send again" and "Ask the site what it has". */
export async function resendClientSite(form: FormData): Promise<ActionResult> {
  const db = await requireAdmin();
  if (!db) return denied;

  const clientId = text(form, 'clientId');
  if (!UUID.test(clientId)) return failed('Pick a client.');
  const ask = text(form, 'what') === 'ask';

  try {
    const site = await siteOf(db, clientId);
    if (!site) return failed('Connect a site for this client first.');
    const result = await sendToSite(db, clientId, ask ? 'ask' : 'list');
    if (ask && result.ok) {
      return done({
        ok: true,
        message: `${host(site.origin)} answered. It has ${result.report.tools.length} tools. ${standing(result.report)}`,
      });
    }
    return sent(
      site.origin,
      result,
      ask ? 'The site did not answer.' : 'The site does not have the list yet.',
    );
  } catch (error) {
    return couldNot(ask ? 'ask the site' : 'send the list', error);
  }
}
