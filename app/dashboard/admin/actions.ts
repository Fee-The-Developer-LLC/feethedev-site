'use server';

import { revalidatePath } from 'next/cache';

import { getPortalViewer, markMessagesRead } from '@/lib/portal/server';
import { assignableName } from '@/lib/portal/service-view';
import { parseServiceInput } from '@/lib/portal/services';
import {
  PORTAL_LIMITS,
  SITE_TAG_PATTERN,
  normalizeDriveFolderUrl,
  type ActionResult,
} from '@/lib/portal/shared';
import { getDb, nowIso } from '@/lib/db';
import type {
  PortalProjectStatus,
  PortalRequestStatus,
  PortalTier,
  PortalUpdateKind,
} from '@/lib/db/types';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const STATUSES: PortalProjectStatus[] = [
  'discovery',
  'design',
  'build',
  'review',
  'live',
  'care',
];
const REQUEST_STATUSES: PortalRequestStatus[] = [
  'submitted',
  'in_review',
  'scheduled',
  'in_progress',
  'done',
  'declined',
];
const KINDS: PortalUpdateKind[] = ['update', 'milestone', 'launch', 'note'];

function text(form: FormData, field: string, max = 5000): string {
  const value = form.get(field);
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

async function requireAdmin() {
  const viewer = await getPortalViewer();
  const db = getDb();
  if (!viewer?.isAdmin || !db) return null;
  return db;
}

/**
 * Reads the optional analytics site tag and Drive folder fields. Returns an
 * error message, or the cleaned values (null when left blank).
 */
function siteLinks(
  form: FormData,
): { error: string } | { siteTag: string | null; driveUrl: string | null } {
  const siteTag = text(form, 'analyticsSiteTag', 64).toLowerCase() || null;
  const driveRaw = text(form, 'driveFolderUrl', 500);
  if (siteTag && !SITE_TAG_PATTERN.test(siteTag)) {
    return {
      error:
        'The analytics site tag is the 32-character code from Cloudflare Web Analytics.',
    };
  }
  const driveUrl = driveRaw ? normalizeDriveFolderUrl(driveRaw) : null;
  if (driveRaw && !driveUrl) {
    return {
      error:
        'Paste a Google Drive folder link (drive.google.com/drive/folders/…).',
    };
  }
  return { siteTag, driveUrl };
}

/** Saves the 0004 columns; false when that migration is not applied yet. */
async function saveSiteLinks(
  db: NonNullable<ReturnType<typeof getDb>>,
  projectId: string,
  links: { siteTag: string | null; driveUrl: string | null },
): Promise<boolean> {
  try {
    await db
      .prepare(
        `update portal_projects set analytics_site_tag = ?, drive_folder_url = ?,
           updated_at = ? where id = ?`,
      )
      .bind(links.siteTag, links.driveUrl, nowIso(), projectId)
      .run();
    return true;
  } catch (error) {
    console.error('[portal] site links update failed', error);
    return false;
  }
}

const linksPending =
  ' Analytics and Drive links need database update 0004 before they save.';

const denied: ActionResult = { ok: false, message: 'Studio access required.' };
const failed = (message: string): ActionResult => ({ ok: false, message });

function done(message: string): ActionResult {
  revalidatePath('/dashboard');
  revalidatePath('/dashboard/admin');
  return { ok: true, message };
}

export async function createPortalClient(
  form: FormData,
): Promise<ActionResult> {
  const db = await requireAdmin();
  if (!db) return denied;

  const email = text(form, 'email', 320).toLowerCase();
  const displayName = text(form, 'displayName', 200);
  const company = text(form, 'company', 200) || null;
  const tier = (text(form, 'tier') || 'premium') as PortalTier;

  if (!EMAIL.test(email)) return failed('Enter a valid email address.');
  if (!displayName) return failed('Enter the client name.');
  if (tier !== 'premium' && tier !== 'standard') {
    return failed('Pick whether priority requests are on.');
  }

  const now = nowIso();
  try {
    await db
      .prepare(
        `insert into portal_clients
          (id, email, display_name, company, tier, active, created_at, updated_at)
         values (?, ?, ?, ?, ?, 1, ?, ?)
         on conflict (email) do update set
           display_name = excluded.display_name,
           company = excluded.company,
           tier = excluded.tier,
           active = 1,
           updated_at = excluded.updated_at`,
      )
      .bind(crypto.randomUUID(), email, displayName, company, tier, now, now)
      .run();
  } catch (error) {
    console.error('[portal] save client failed', error);
    return failed('Could not save the client.');
  }
  return done(`${displayName} is attached to ${email}.`);
}

export async function createPortalProject(
  form: FormData,
): Promise<ActionResult> {
  const db = await requireAdmin();
  if (!db) return denied;

  const clientId = text(form, 'clientId');
  const name = text(form, 'name', 200);
  const siteUrl = text(form, 'siteUrl', 500) || null;
  const status = (text(form, 'status') || 'discovery') as PortalProjectStatus;
  const summary = text(form, 'summary', 2000) || null;

  if (!UUID.test(clientId)) return failed('Pick a client.');
  if (!name) return failed('Enter a project name.');
  if (siteUrl && !siteUrl.startsWith('https://')) {
    return failed('The site link must start with https://');
  }
  if (!STATUSES.includes(status)) return failed('Pick a stage.');
  const links = siteLinks(form);
  if ('error' in links) return failed(links.error);

  const projectId = crypto.randomUUID();
  const now = nowIso();
  try {
    await db
      .prepare(
        `insert into portal_projects
          (id, client_id, name, site_url, status, summary, created_at, updated_at)
         values (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(projectId, clientId, name, siteUrl, status, summary, now, now)
      .run();
  } catch (error) {
    console.error('[portal] create project failed', error);
    return failed('Could not create the project.');
  }
  if (links.siteTag || links.driveUrl) {
    if (!(await saveSiteLinks(db, projectId, links))) {
      return done(`Project “${name}” created.${linksPending}`);
    }
  }
  return done(`Project “${name}” created.`);
}

export async function updatePortalProject(
  form: FormData,
): Promise<ActionResult> {
  const db = await requireAdmin();
  if (!db) return denied;

  const projectId = text(form, 'projectId');
  const status = text(form, 'status') as PortalProjectStatus;
  const siteUrl = text(form, 'siteUrl', 500) || null;
  const nextMilestone = text(form, 'nextMilestone', 200) || null;
  const due = text(form, 'nextMilestoneDue', 10) || null;

  if (!UUID.test(projectId)) return failed('Pick a project.');
  if (!STATUSES.includes(status)) return failed('Pick a stage.');
  if (siteUrl && !siteUrl.startsWith('https://')) {
    return failed('The site link must start with https://');
  }
  if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) return failed('Invalid date.');
  const links = siteLinks(form);
  if ('error' in links) return failed(links.error);

  try {
    await db
      .prepare(
        `update portal_projects set status = ?, site_url = ?, next_milestone = ?,
           next_milestone_due = ?, updated_at = ? where id = ?`,
      )
      .bind(status, siteUrl, nextMilestone, due, nowIso(), projectId)
      .run();
  } catch (error) {
    console.error('[portal] update project failed', error);
    return failed('Could not update the project.');
  }
  if (!(await saveSiteLinks(db, projectId, links))) {
    // Before 0004 is applied, blank fields are fine and say nothing.
    if (links.siteTag || links.driveUrl) {
      return done(`Project updated.${linksPending}`);
    }
  }
  return done('Project updated.');
}

export async function postPortalUpdate(form: FormData): Promise<ActionResult> {
  const db = await requireAdmin();
  if (!db) return denied;

  const projectId = text(form, 'projectId');
  const kind = (text(form, 'kind') || 'update') as PortalUpdateKind;
  const title = text(form, 'title', 200);
  const body = text(form, 'body', 5000);

  if (!UUID.test(projectId)) return failed('Pick a project.');
  if (!KINDS.includes(kind)) return failed('Pick an update type.');
  if (!title || !body) return failed('Add a title and a message.');

  try {
    await db
      .prepare(
        `insert into portal_updates (id, project_id, kind, title, body, created_at)
         values (?, ?, ?, ?, ?, ?)`,
      )
      .bind(crypto.randomUUID(), projectId, kind, title, body, nowIso())
      .run();
  } catch (error) {
    console.error('[portal] post update failed', error);
    return failed('Could not post the update.');
  }
  return done('Update posted to the client dashboard.');
}

export async function updateChangeRequest(
  form: FormData,
): Promise<ActionResult> {
  const db = await requireAdmin();
  if (!db) return denied;

  const requestId = text(form, 'requestId');
  const status = text(form, 'status') as PortalRequestStatus;
  const studioNote = text(form, 'studioNote', 2000) || null;

  if (!UUID.test(requestId)) return failed('Unknown request.');
  if (!REQUEST_STATUSES.includes(status)) return failed('Pick a status.');

  try {
    await db
      .prepare(
        `update portal_change_requests set status = ?, studio_note = ?, updated_at = ?
         where id = ?`,
      )
      .bind(status, studioNote, nowIso(), requestId)
      .run();
  } catch (error) {
    console.error('[portal] update request failed', error);
    return failed('Could not update the request.');
  }
  return done('Request updated.');
}

/** The fields shared by the add and edit service forms, untrimmed by length. */
function serviceFields(form: FormData, serviceKey: string) {
  return parseServiceInput({
    serviceKey,
    title: text(form, 'title'),
    status: text(form, 'status'),
    link: text(form, 'link'),
    features: text(form, 'features'),
    note: text(form, 'note'),
  });
}

/**
 * Adds a service to a client. A repeated submission stores one record; if the
 * form was corrected before the retry, the correction wins.
 */
export async function addClientService(form: FormData): Promise<ActionResult> {
  const db = await requireAdmin();
  if (!db) return denied;

  const submissionId = text(form, 'submissionId', 100);
  const clientId = text(form, 'clientId', 100);
  const serviceKey = text(form, 'serviceKey', 100);
  if (!UUID.test(submissionId)) {
    return failed('Refresh the page and try again.');
  }
  if (!UUID.test(clientId)) return failed('Pick a client.');
  const serviceName = assignableName(serviceKey);
  if (!serviceName) return failed('Pick a service.');
  const input = serviceFields(form, serviceKey);
  if (!input.ok) return failed(input.message);
  const { title, status, link, features, note } = input.value;

  const now = nowIso();
  try {
    const client = await db
      .prepare('select id from portal_clients where id = ?')
      .bind(clientId)
      .first();
    if (!client) return failed('That client no longer exists.');
    await db
      .prepare(
        `insert into portal_client_services
          (id, submission_id, client_id, service_key, service_name, title,
           status, link_url, features, note, created_at, updated_at)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         on conflict (submission_id) do update set
           client_id = excluded.client_id,
           service_key = excluded.service_key,
           service_name = excluded.service_name,
           title = excluded.title,
           status = excluded.status,
           link_url = excluded.link_url,
           features = excluded.features,
           note = excluded.note,
           updated_at = excluded.updated_at`,
      )
      .bind(
        crypto.randomUUID(),
        submissionId,
        clientId,
        serviceKey,
        serviceName,
        title,
        status,
        link,
        features,
        note,
        now,
        now,
      )
      .run();
  } catch (error) {
    console.error('[portal] add service failed', error);
    return failed('Could not add the service.');
  }
  return done(`${title ?? serviceName} added.`);
}

/** Edits a client's service. "Ended" hides it; nothing is deleted. */
export async function updateClientService(
  form: FormData,
): Promise<ActionResult> {
  const db = await requireAdmin();
  if (!db) return denied;

  const serviceId = text(form, 'serviceId', 100);
  if (!UUID.test(serviceId)) return failed('Unknown service.');

  try {
    // The kind of service decides the link rules, so read it from the record.
    const row = await db
      .prepare('select service_key from portal_client_services where id = ?')
      .bind(serviceId)
      .first<{ service_key: string }>();
    if (!row) return failed('Unknown service.');
    const input = serviceFields(form, row.service_key);
    if (!input.ok) return failed(input.message);
    const { title, status, link, features, note } = input.value;
    await db
      .prepare(
        `update portal_client_services set title = ?, status = ?, link_url = ?,
           features = ?, note = ?, updated_at = ? where id = ?`,
      )
      .bind(title, status, link, features, note, nowIso(), serviceId)
      .run();
    return done(
      status === 'ended'
        ? 'Service ended. The client no longer sees it.'
        : 'Service saved.',
    );
  } catch (error) {
    console.error('[portal] update service failed', error);
    return failed('Could not save the service.');
  }
}

/** Studio reply in a client's conversation. */
export async function sendStudioMessage(form: FormData): Promise<ActionResult> {
  const viewer = await getPortalViewer();
  const db = getDb();
  if (!viewer?.isAdmin || !db) return denied;

  const submissionId = text(form, 'submissionId', 100);
  const clientId = text(form, 'clientId', 100);
  const projectId = text(form, 'projectId', 100);
  const body = text(form, 'body', PORTAL_LIMITS.messageChars);
  if (!UUID.test(submissionId) || !UUID.test(clientId)) {
    return failed('Refresh the page and try again.');
  }
  if (!body) return failed('Write a reply first.');

  const client = await db
    .prepare('select id from portal_clients where id = ?')
    .bind(clientId)
    .first();
  if (!client) return failed('That client no longer exists.');

  if (projectId) {
    const project = UUID.test(projectId)
      ? await db
          .prepare(
            'select id from portal_projects where id = ? and client_id = ?',
          )
          .bind(projectId, clientId)
          .first()
      : null;
    if (!project) return failed('Pick a project for this client.');
  }

  try {
    await db
      .prepare(
        `insert into portal_messages
          (id, submission_id, client_id, project_id, author,
           author_clerk_user_id, body, created_at)
         values (?, ?, ?, ?, 'studio', ?, ?, ?)
         on conflict (submission_id) do nothing`,
      )
      .bind(
        crypto.randomUUID(),
        submissionId,
        clientId,
        projectId || null,
        viewer.userId,
        body,
        nowIso(),
      )
      .run();
  } catch (error) {
    console.error('[portal] studio message failed', error);
    return failed('The reply did not save. Try again.');
  }

  // Replying means the studio has read the client's side.
  await markMessagesRead(clientId, 'client');
  return done('Reply sent.');
}

export async function markClientMessagesRead(
  form: FormData,
): Promise<ActionResult> {
  if (!(await requireAdmin())) return denied;
  const clientId = text(form, 'clientId', 100);
  if (!UUID.test(clientId)) return failed('Refresh the page and try again.');
  await markMessagesRead(clientId, 'client');
  return done('Marked as read.');
}
