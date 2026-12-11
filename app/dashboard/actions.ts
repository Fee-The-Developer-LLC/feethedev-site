'use server';

import { revalidatePath } from 'next/cache';

import {
  checkUploads,
  getPortalViewer,
  readUploads,
  storeUploads,
} from '@/lib/portal/server';
import { notifyStudioOfClientMessage } from '@/lib/portal/notify';
import { PORTAL_LIMITS, type ActionResult } from '@/lib/portal/shared';
import { getDb, nowIso } from '@/lib/db';
import type { PortalPriority } from '@/lib/db/types';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PRIORITIES: PortalPriority[] = ['low', 'normal', 'high', 'urgent'];

function text(form: FormData, field: string): string {
  const value = form.get(field);
  return typeof value === 'string' ? value.trim() : '';
}

/** Confirms the signed-in client owns the project. */
async function authorizeProject(projectId: string) {
  const viewer = await getPortalViewer();
  if (!viewer?.client) return null;
  if (!UUID.test(projectId)) return null;

  const db = getDb();
  if (!db) return null;

  const row = await db
    .prepare('select id from portal_projects where id = ? and client_id = ?')
    .bind(projectId, viewer.client.id)
    .first();

  return row ? { viewer, client: viewer.client, db, projectId } : null;
}

export async function submitChangeRequest(
  form: FormData,
): Promise<ActionResult> {
  const access = await authorizeProject(text(form, 'projectId'));
  if (!access) {
    return { ok: false, message: 'Your session expired. Sign in again.' };
  }

  const submissionId = text(form, 'submissionId');
  const title = text(form, 'title');
  const details = text(form, 'details');
  const pageUrl = text(form, 'pageUrl');
  const priorityInput = text(form, 'priority') as PortalPriority;

  const fields: string[] = [];
  if (!UUID.test(submissionId)) fields.push('submissionId');
  if (title.length < 3 || title.length > PORTAL_LIMITS.titleChars) {
    fields.push('title');
  }
  if (details.length < 10 || details.length > PORTAL_LIMITS.detailsChars) {
    fields.push('details');
  }
  if (pageUrl && (pageUrl.length > 500 || !/^https?:\/\//i.test(pageUrl))) {
    fields.push('pageUrl');
  }
  if (!PRIORITIES.includes(priorityInput)) fields.push('priority');
  if (fields.length > 0) {
    return {
      ok: false,
      message: 'Check the highlighted fields and try again.',
      fields,
    };
  }

  // Urgent is part of the premium plan; other plans fall back to high.
  const priority: PortalPriority =
    priorityInput === 'urgent' && access.client.tier !== 'premium'
      ? 'high'
      : priorityInput;

  const files = readUploads(form, 'attachments');
  const fileError = checkUploads(files);
  if (fileError)
    return { ok: false, message: fileError, fields: ['attachments'] };

  const requestId = crypto.randomUUID();
  const now = nowIso();
  let isNew = false;
  try {
    // A repeated submission_id (double submit) inserts nothing; any other
    // constraint failure throws and is reported to the client.
    const result = await access.db
      .prepare(
        `insert into portal_change_requests
          (id, submission_id, project_id, client_id, title, details, page_url,
           priority, created_by_clerk_user_id, created_at, updated_at)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         on conflict (submission_id) do nothing`,
      )
      .bind(
        requestId,
        submissionId,
        access.projectId,
        access.client.id,
        title,
        details,
        pageUrl || null,
        priority,
        access.viewer.userId,
        now,
        now,
      )
      .run();
    isNew = (result.meta.changes ?? 0) > 0;
  } catch (error) {
    console.error('[portal] change request failed', error);
    return {
      ok: false,
      message: 'We could not save that request. Try again in a minute.',
    };
  }

  if (isNew && files.length > 0) {
    try {
      await storeUploads(files, {
        clientId: access.client.id,
        projectId: access.projectId,
        changeRequestId: requestId,
        uploadedBy: 'client',
      });
    } catch {
      revalidatePath('/dashboard');
      return {
        ok: false,
        message:
          'Your request was saved, but the attachments did not upload. Add them under Files.',
      };
    }
  }

  revalidatePath('/dashboard');
  return {
    ok: true,
    message: 'Request received. You will see its status change here.',
  };
}

export async function uploadClientFiles(form: FormData): Promise<ActionResult> {
  const access = await authorizeProject(text(form, 'projectId'));
  if (!access) {
    return { ok: false, message: 'Your session expired. Sign in again.' };
  }

  const files = readUploads(form, 'files');
  if (files.length === 0) {
    return {
      ok: false,
      message: 'Choose at least one file.',
      fields: ['files'],
    };
  }
  const fileError = checkUploads(files);
  if (fileError) return { ok: false, message: fileError, fields: ['files'] };

  const note = text(form, 'note').slice(0, PORTAL_LIMITS.noteChars) || null;

  try {
    const count = await storeUploads(files, {
      clientId: access.client.id,
      projectId: access.projectId,
      note,
      uploadedBy: 'client',
    });
    revalidatePath('/dashboard');
    return {
      ok: true,
      message: `${count} file${count === 1 ? '' : 's'} uploaded.`,
    };
  } catch {
    revalidatePath('/dashboard');
    return { ok: false, message: 'The upload did not finish. Try again.' };
  }
}

export async function sendClientMessage(form: FormData): Promise<ActionResult> {
  const viewer = await getPortalViewer();
  const db = getDb();
  if (!viewer?.client || !db) {
    return { ok: false, message: 'Your session expired. Sign in again.' };
  }
  const client = viewer.client;

  const submissionId = text(form, 'submissionId');
  const body = text(form, 'body');
  const projectId = text(form, 'projectId');

  if (!UUID.test(submissionId)) {
    return { ok: false, message: 'Refresh the page and try again.' };
  }
  if (body.length < 1 || body.length > PORTAL_LIMITS.messageChars) {
    return {
      ok: false,
      message: `Write a message of up to ${PORTAL_LIMITS.messageChars} characters.`,
      fields: ['body'],
    };
  }

  // A project tag is optional, and only one of this client's projects counts.
  let projectName: string | null = null;
  if (projectId) {
    const project = UUID.test(projectId)
      ? await db
          .prepare(
            'select name from portal_projects where id = ? and client_id = ?',
          )
          .bind(projectId, client.id)
          .first<{ name: string }>()
      : null;
    if (!project) {
      return {
        ok: false,
        message: 'Pick one of your projects.',
        fields: ['projectId'],
      };
    }
    projectName = project.name;
  }

  let isNew = false;
  try {
    const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const recent = await db
      .prepare(
        `select count(*) as total from portal_messages
         where client_id = ? and author = 'client' and created_at > ?`,
      )
      .bind(client.id, since)
      .first<{ total: number }>();
    if ((recent?.total ?? 0) >= PORTAL_LIMITS.messagesPer10Min) {
      return {
        ok: false,
        message: 'That is a lot of messages at once. Wait a few minutes.',
      };
    }

    // A repeated submission_id (double submit) stores one message.
    const result = await db
      .prepare(
        `insert into portal_messages
          (id, submission_id, client_id, project_id, author,
           author_clerk_user_id, body, created_at)
         values (?, ?, ?, ?, 'client', ?, ?, ?)
         on conflict (submission_id) do nothing`,
      )
      .bind(
        crypto.randomUUID(),
        submissionId,
        client.id,
        projectId || null,
        viewer.userId,
        body,
        nowIso(),
      )
      .run();
    isNew = (result.meta.changes ?? 0) > 0;
  } catch (error) {
    console.error('[portal] client message failed', error);
    return {
      ok: false,
      message: 'We could not send that message. Try again in a minute.',
    };
  }

  if (isNew) {
    await notifyStudioOfClientMessage({
      clientName: client.display_name,
      company: client.company,
      projectName,
      body,
    });
  }

  revalidatePath('/dashboard');
  revalidatePath('/dashboard/admin');
  return { ok: true, message: 'Message sent. Replies show up right here.' };
}
