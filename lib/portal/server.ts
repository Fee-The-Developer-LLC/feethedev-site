import 'server-only';

import { currentUser } from '@clerk/nextjs/server';

import { getDb, getUploadsBucket, nowIso, placeholders } from '@/lib/db';
import type {
  PortalChangeRequestRow,
  PortalClientRow,
  PortalFileRow,
  PortalMessageRow,
  PortalProjectRow,
  PortalUpdateRow,
} from '@/lib/db/types';

import { ALLOWED_UPLOADS, PORTAL_LIMITS } from './shared';

/**
 * Studio accounts that can manage every client. Set PORTAL_ADMIN_EMAILS as a
 * comma-separated list to override. Only verified Clerk emails count.
 */
const adminEmails = new Set(
  (
    process.env.PORTAL_ADMIN_EMAILS ??
    'ceo@feethedeveloper.com,feebeatz215@gmail.com'
  )
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean),
);

export type PortalViewer = {
  userId: string;
  firstName: string | null;
  verifiedEmails: string[];
  isAdmin: boolean;
  client: PortalClientRow | null;
};

export type PortalFileView = PortalFileRow & { downloadUrl: string | null };

export type ClientWorkspace = {
  projects: PortalProjectRow[];
  updates: PortalUpdateRow[];
  requests: PortalChangeRequestRow[];
  files: PortalFileView[];
};

/**
 * Resolves the signed-in Clerk user to a portal client by verified email.
 * Returns null when nobody is signed in. `client` is null when the account is
 * not attached to a client record (or the database is not configured).
 */
export async function getPortalViewer(): Promise<PortalViewer | null> {
  const user = await currentUser();
  if (!user) return null;

  const verifiedEmails = user.emailAddresses
    .filter((address) => address.verification?.status === 'verified')
    .map((address) => address.emailAddress.trim().toLowerCase());

  const viewer: PortalViewer = {
    userId: user.id,
    firstName: user.firstName,
    verifiedEmails,
    isAdmin: verifiedEmails.some((email) => adminEmails.has(email)),
    client: null,
  };

  const db = getDb();
  if (!db || verifiedEmails.length === 0) return viewer;

  let row: (Omit<PortalClientRow, 'active'> & { active: number }) | null;
  try {
    row = await db
      .prepare(
        `select * from portal_clients
         where email in (${placeholders(verifiedEmails.length)}) and active = 1
         limit 1`,
      )
      .bind(...verifiedEmails)
      .first();
  } catch (error) {
    console.error('[portal] client lookup failed', error);
    return viewer;
  }
  if (!row) return viewer;

  // Record which Clerk account claimed the record, for the audit trail.
  if (row.clerk_user_id !== user.id) {
    await db
      .prepare(
        'update portal_clients set clerk_user_id = ?, updated_at = ? where id = ?',
      )
      .bind(user.id, nowIso(), row.id)
      .run();
  }

  viewer.client = { ...row, active: row.active === 1, clerk_user_id: user.id };
  return viewer;
}

/** Files are served through the authorized route, never a public URL. */
function withDownloadUrls(files: PortalFileRow[]): PortalFileView[] {
  return files.map((file) => ({
    ...file,
    downloadUrl: `/api/portal/files/${file.id}`,
  }));
}

export async function loadClientWorkspace(
  clientId: string,
): Promise<ClientWorkspace | null> {
  const db = getDb();
  if (!db) return null;

  try {
    const projects = (
      await db
        .prepare(
          'select * from portal_projects where client_id = ? order by created_at asc',
        )
        .bind(clientId)
        .all<PortalProjectRow>()
    ).results;

    if (projects.length === 0) {
      return { projects: [], updates: [], requests: [], files: [] };
    }

    const ids = projects.map((project) => project.id);
    const [updates, requests, files] = await Promise.all([
      db
        .prepare(
          `select * from portal_updates
           where project_id in (${placeholders(ids.length)})
           order by created_at desc limit 50`,
        )
        .bind(...ids)
        .all<PortalUpdateRow>(),
      db
        .prepare(
          `select * from portal_change_requests
           where client_id = ? order by created_at desc limit 100`,
        )
        .bind(clientId)
        .all<PortalChangeRequestRow>(),
      db
        .prepare(
          `select * from portal_files
           where client_id = ? order by created_at desc limit 100`,
        )
        .bind(clientId)
        .all<PortalFileRow>(),
    ]);

    return {
      projects,
      updates: updates.results,
      requests: requests.results,
      files: withDownloadUrls(files.results),
    };
  } catch (error) {
    console.error('[portal] workspace load failed', error);
    return null;
  }
}

export type AdminOverview = {
  clients: PortalClientRow[];
  projects: PortalProjectRow[];
  requests: PortalChangeRequestRow[];
  files: PortalFileView[];
};

export async function loadAdminOverview(): Promise<AdminOverview | null> {
  const db = getDb();
  if (!db) return null;

  try {
    const [clients, projects, requests, files] = await Promise.all([
      db
        .prepare('select * from portal_clients order by created_at')
        .all<Omit<PortalClientRow, 'active'> & { active: number }>(),
      db
        .prepare('select * from portal_projects order by created_at')
        .all<PortalProjectRow>(),
      db
        .prepare(
          'select * from portal_change_requests order by created_at desc limit 200',
        )
        .all<PortalChangeRequestRow>(),
      db
        .prepare(
          'select * from portal_files order by created_at desc limit 100',
        )
        .all<PortalFileRow>(),
    ]);

    return {
      clients: clients.results.map((c) => ({ ...c, active: c.active === 1 })),
      projects: projects.results,
      requests: requests.results,
      files: withDownloadUrls(files.results),
    };
  } catch (error) {
    console.error('[portal] admin load failed', error);
    return null;
  }
}

/**
 * A conversation, newest message first (the UI reverses it). `ready` is false
 * when the messages table is not there yet (migration 0003 not applied), so
 * the rest of the portal keeps working and the panel says messaging is off.
 */
export type PortalThread = {
  ready: boolean;
  messages: PortalMessageRow[];
};

const threadOff: PortalThread = { ready: false, messages: [] };

/** One client's messages, scoped by the client id from the Clerk session. */
export async function loadClientMessages(
  clientId: string,
): Promise<PortalThread> {
  const db = getDb();
  if (!db) return threadOff;

  try {
    const { results } = await db
      .prepare(
        `select * from portal_messages
         where client_id = ? order by created_at desc limit 200`,
      )
      .bind(clientId)
      .all<PortalMessageRow>();
    return { ready: true, messages: results };
  } catch (error) {
    console.error('[portal] messages load failed', error);
    return threadOff;
  }
}

/** Every client's recent messages, for the studio inbox. */
export async function loadAdminMessages(): Promise<PortalThread> {
  const db = getDb();
  if (!db) return threadOff;

  try {
    const { results } = await db
      .prepare(
        'select * from portal_messages order by created_at desc limit 1000',
      )
      .all<PortalMessageRow>();
    return { ready: true, messages: results };
  } catch (error) {
    console.error('[portal] admin messages load failed', error);
    return threadOff;
  }
}

/** Marks one side's unread messages to the other side as read. */
export async function markMessagesRead(
  clientId: string,
  author: 'client' | 'studio',
): Promise<void> {
  const db = getDb();
  if (!db) return;

  try {
    await db
      .prepare(
        `update portal_messages set read_at = ?
         where client_id = ? and author = ? and read_at is null`,
      )
      .bind(nowIso(), clientId, author)
      .run();
  } catch (error) {
    console.error('[portal] mark read failed', error);
  }
}

/** Pulls real File entries out of a form field, ignoring empty pickers. */
export function readUploads(form: FormData, field: string): File[] {
  return form
    .getAll(field)
    .filter((entry): entry is File => entry instanceof File && entry.size > 0);
}

/** Validates files before anything is written. Returns an error message or null. */
export function checkUploads(files: File[]): string | null {
  if (files.length > PORTAL_LIMITS.filesPerSubmission) {
    return `Attach up to ${PORTAL_LIMITS.filesPerSubmission} files at a time.`;
  }
  let total = 0;
  for (const file of files) {
    total += file.size;
    if (file.size > PORTAL_LIMITS.fileBytes) {
      return `${file.name} is over the 25 MB limit.`;
    }
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (!ALLOWED_UPLOADS[ext]) {
      return `${file.name} is not a supported file type.`;
    }
  }
  if (total > PORTAL_LIMITS.submissionBytes) {
    return 'Files in one upload must total 25 MB or less.';
  }
  return null;
}

function safeName(name: string): string {
  const cleaned = name
    .normalize('NFKD')
    .replace(/[^\w.\- ]+/g, '')
    .replace(/\s+/g, '-')
    .slice(-120);
  return cleaned || 'file';
}

/**
 * Stores already-validated files in the private R2 bucket and records them in
 * D1. Returns how many were stored.
 */
export async function storeUploads(
  files: File[],
  context: {
    clientId: string;
    projectId: string;
    changeRequestId?: string | null;
    note?: string | null;
    uploadedBy: 'client' | 'studio';
  },
): Promise<number> {
  const db = getDb();
  const bucket = getUploadsBucket();
  if (!db || !bucket) throw new Error('storage_unavailable');

  let stored = 0;
  for (const file of files) {
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    const contentType = ALLOWED_UPLOADS[ext];
    const id = crypto.randomUUID();
    const path = `${context.clientId}/${context.projectId}/${id}-${safeName(file.name)}`;

    try {
      await bucket.put(path, await file.arrayBuffer(), {
        httpMetadata: { contentType },
      });
    } catch (error) {
      console.error('[portal] upload failed', error);
      throw new Error('upload_failed');
    }

    try {
      await db
        .prepare(
          `insert into portal_files
            (id, project_id, client_id, change_request_id, storage_path,
             file_name, content_type, size_bytes, note, uploaded_by, created_at)
           values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          id,
          context.projectId,
          context.clientId,
          context.changeRequestId ?? null,
          path,
          file.name.slice(0, 200),
          contentType,
          file.size,
          context.note ?? null,
          context.uploadedBy,
          nowIso(),
        )
        .run();
    } catch (error) {
      await bucket.delete(path);
      console.error('[portal] file record failed', error);
      throw new Error('upload_failed');
    }
    stored += 1;
  }
  return stored;
}
