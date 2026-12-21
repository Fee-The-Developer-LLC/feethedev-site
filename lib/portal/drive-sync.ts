import 'server-only';

import { getDb, getDriveConfig, getUploadsBucket, nowIso } from '@/lib/db';
import {
  DriveError,
  createDriveFile,
  ensureSubfolder,
  openDriveSession,
  type DriveSession,
} from '@/lib/drive/google';
import type { DriveSyncKind } from '@/lib/db/types';

/**
 * Copies portal records into each client's own Google Drive folder.
 *
 * D1 stays the working copy; the folder linked on the client's project
 * (portal_projects.drive_folder_url) receives a readable copy of every change
 * request, message and uploaded file, so the client's records live in their
 * own Drive. /start intakes go to DRIVE_INTAKE_FOLDER_ID.
 *
 * It is a pull: it looks for records with no `synced` row in drive_sync, so
 * the submit actions are untouched, a failed copy is retried on the next run,
 * and running it twice never duplicates a file. Each Drive copy is a snapshot
 * taken when it was synced; later status changes stay in the portal.
 */

/** Files above this size are left for a manual copy (Worker memory and CPU). */
export const DRIVE_SYNC_MAX_FILE_BYTES = 10 * 1024 * 1024;
const PER_KIND_LIMIT = 10;
const FOLDER_ID = /\/drive\/folders\/([A-Za-z0-9_-]{10,100})/;

export type DriveSyncSummary = {
  configured: boolean;
  synced: number;
  failed: number;
  skipped: number;
  /** Records still waiting after this run (more than one batch pending). */
  more: boolean;
};

type Job = {
  kind: DriveSyncKind;
  refId: string;
  clientId: string | null;
  projectId: string | null;
  /** Drive folder URL on the project, or null for intakes. */
  folderUrl: string | null;
  subfolder: string;
  fileName: string;
  contentType: string;
  /** Returns the bytes or text to store, or throws DriveSkip. */
  content: () => Promise<ArrayBuffer | string>;
};

class DriveSkip extends Error {}

function slug(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'record'
  );
}

function stamp(iso: string): string {
  return iso.slice(0, 16).replace('T', '_').replace(':', '');
}

function lines(rows: Array<[string, string | null | undefined]>): string {
  return rows
    .filter(([, value]) => value)
    .map(([label, value]) => `- **${label}:** ${value}`)
    .join('\n');
}

type RequestJoin = {
  id: string;
  client_id: string;
  project_id: string;
  title: string;
  details: string;
  page_url: string | null;
  priority: string;
  status: string;
  created_at: string;
  drive_folder_url: string | null;
  project_name: string;
  display_name: string;
  company: string | null;
};

type MessageJoin = {
  id: string;
  client_id: string;
  project_id: string | null;
  author: string;
  body: string;
  created_at: string;
  display_name: string;
  company: string | null;
  project_name: string | null;
  drive_folder_url: string | null;
};

type FileJoin = {
  id: string;
  client_id: string;
  project_id: string;
  storage_path: string;
  file_name: string;
  content_type: string;
  size_bytes: number;
  note: string | null;
  uploaded_by: string;
  created_at: string;
  drive_folder_url: string | null;
};

type IntakeRow = {
  id: string;
  name: string;
  email: string;
  company: string | null;
  service: string;
  budget_range: string | null;
  timeline: string | null;
  goals: string;
  source: string;
  created_at: string;
};

const notSynced = (kind: DriveSyncKind, alias: string) =>
  `left join drive_sync d on d.kind = '${kind}' and d.ref_id = ${alias}.id
   where (d.id is null or d.status != 'synced')`;

async function collectJobs(): Promise<Job[]> {
  const db = getDb();
  if (!db) return [];
  const jobs: Job[] = [];

  const requests = await db
    .prepare(
      `select r.id, r.client_id, r.project_id, r.title, r.details, r.page_url,
              r.priority, r.status, r.created_at, p.drive_folder_url,
              p.name as project_name, c.display_name, c.company
       from portal_change_requests r
       join portal_projects p on p.id = r.project_id
       join portal_clients c on c.id = r.client_id
       ${notSynced('request', 'r')}
       order by (d.id is not null), r.created_at limit ?`,
    )
    .bind(PER_KIND_LIMIT + 1)
    .all<RequestJoin>();
  for (const r of requests.results) {
    jobs.push({
      kind: 'request',
      refId: r.id,
      clientId: r.client_id,
      projectId: r.project_id,
      folderUrl: r.drive_folder_url,
      subfolder: 'Requests',
      fileName: `${stamp(r.created_at)}_request_${slug(r.title)}.md`,
      contentType: 'text/markdown',
      content: async () =>
        `# Change request: ${r.title}\n\n${lines([
          [
            'Client',
            r.company ? `${r.display_name} (${r.company})` : r.display_name,
          ],
          ['Project', r.project_name],
          ['Priority', r.priority],
          ['Status when copied', r.status],
          ['Page', r.page_url],
          ['Submitted', r.created_at],
          ['Record', r.id],
        ])}\n\n${r.details}\n`,
    });
  }

  const messages = await db
    .prepare(
      `select m.id, m.client_id, m.project_id, m.author, m.body, m.created_at,
              c.display_name, c.company, p.name as project_name,
              coalesce(p.drive_folder_url, (
                select p2.drive_folder_url from portal_projects p2
                where p2.client_id = m.client_id and p2.drive_folder_url is not null
                order by p2.created_at limit 1)) as drive_folder_url
       from portal_messages m
       join portal_clients c on c.id = m.client_id
       left join portal_projects p on p.id = m.project_id
       ${notSynced('message', 'm')}
       order by (d.id is not null), m.created_at limit ?`,
    )
    .bind(PER_KIND_LIMIT + 1)
    .all<MessageJoin>();
  for (const m of messages.results) {
    jobs.push({
      kind: 'message',
      refId: m.id,
      clientId: m.client_id,
      projectId: m.project_id,
      folderUrl: m.drive_folder_url,
      subfolder: 'Messages',
      fileName: `${stamp(m.created_at)}_message_${m.author}.md`,
      contentType: 'text/markdown',
      content: async () =>
        `# Message from the ${m.author === 'client' ? 'client' : 'studio'}\n\n${lines(
          [
            [
              'Client',
              m.company ? `${m.display_name} (${m.company})` : m.display_name,
            ],
            ['Project', m.project_name],
            ['Sent', m.created_at],
            ['Record', m.id],
          ],
        )}\n\n${m.body}\n`,
    });
  }

  const files = await db
    .prepare(
      `select f.id, f.client_id, f.project_id, f.storage_path, f.file_name,
              f.content_type, f.size_bytes, f.note, f.uploaded_by, f.created_at,
              p.drive_folder_url
       from portal_files f
       join portal_projects p on p.id = f.project_id
       ${notSynced('file', 'f')}
       order by (d.id is not null), f.created_at limit ?`,
    )
    .bind(PER_KIND_LIMIT + 1)
    .all<FileJoin>();
  for (const f of files.results) {
    jobs.push({
      kind: 'file',
      refId: f.id,
      clientId: f.client_id,
      projectId: f.project_id,
      folderUrl: f.drive_folder_url,
      subfolder:
        f.uploaded_by === 'client' ? 'Uploads from client' : 'Shared by studio',
      fileName: `${f.id.slice(0, 8)}_${f.file_name.replace(/[\\/:*?"<>|]+/g, '_')}`,
      contentType: f.content_type,
      content: async () => {
        if (f.size_bytes > DRIVE_SYNC_MAX_FILE_BYTES) {
          throw new DriveSkip('Over 10 MB: copy this file by hand.');
        }
        const object = await getUploadsBucket()?.get(f.storage_path);
        if (!object) throw new DriveSkip('File is not in storage.');
        return new Response(object.body).arrayBuffer();
      },
    });
  }

  const config = getDriveConfig();
  const intakes = await db
    .prepare(
      `select i.id, i.name, i.email, i.company, i.service, i.budget_range,
              i.timeline, i.goals, i.source, i.created_at
       from project_intakes i
       ${notSynced('intake', 'i')} and i.status != 'spam'
       order by (d.id is not null), i.created_at limit ?`,
    )
    .bind(PER_KIND_LIMIT + 1)
    .all<IntakeRow>();
  for (const i of intakes.results) {
    jobs.push({
      kind: 'intake',
      refId: i.id,
      clientId: null,
      projectId: null,
      folderUrl: config?.intakeFolderId
        ? `https://drive.google.com/drive/folders/${config.intakeFolderId}`
        : null,
      subfolder: 'Intakes',
      fileName: `${stamp(i.created_at)}_intake_${slug(i.name)}.md`,
      contentType: 'text/markdown',
      content: async () =>
        `# New project intake: ${i.name}\n\n${lines([
          ['Email', i.email],
          ['Company', i.company],
          ['Service', i.service],
          ['Budget', i.budget_range],
          ['Timeline', i.timeline],
          ['Source', i.source],
          ['Received', i.created_at],
          ['Record', i.id],
        ])}\n\n${i.goals}\n`,
    });
  }
  return jobs;
}

async function record(
  job: Job,
  status: 'synced' | 'failed' | 'skipped',
  driveFileId: string | null,
  error: string | null,
) {
  const db = getDb();
  if (!db) return;
  const now = nowIso();
  await db
    .prepare(
      `insert into drive_sync
        (id, kind, ref_id, client_id, project_id, status, drive_file_id,
         attempts, last_error, created_at, synced_at)
       values (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
       on conflict (kind, ref_id) do update set
         status = excluded.status,
         drive_file_id = excluded.drive_file_id,
         attempts = drive_sync.attempts + 1,
         last_error = excluded.last_error,
         synced_at = excluded.synced_at`,
    )
    .bind(
      crypto.randomUUID(),
      job.kind,
      job.refId,
      job.clientId,
      job.projectId,
      status,
      driveFileId,
      error ? error.slice(0, 500) : null,
      now,
      status === 'synced' ? now : null,
    )
    .run();
}

export async function syncRecordsToDrive(): Promise<DriveSyncSummary> {
  const summary: DriveSyncSummary = {
    configured: false,
    synced: 0,
    failed: 0,
    skipped: 0,
    more: false,
  };
  const config = getDriveConfig();
  if (!config || !getDb()) return summary;
  summary.configured = true;

  const all = await collectJobs();
  const perKind = new Map<DriveSyncKind, number>();
  const batch: Job[] = [];
  for (const job of all) {
    const count = perKind.get(job.kind) ?? 0;
    if (count >= PER_KIND_LIMIT) {
      summary.more = true;
      continue;
    }
    perKind.set(job.kind, count + 1);
    batch.push(job);
  }

  let session: DriveSession | null = null;
  const folders = new Map<string, string>();

  for (const job of batch) {
    const parent = job.folderUrl?.match(FOLDER_ID)?.[1];
    if (!parent) {
      await record(
        job,
        'skipped',
        null,
        'No Drive folder is linked for this record.',
      );
      summary.skipped += 1;
      continue;
    }
    try {
      const body = await job.content();
      session ??= await openDriveSession(config);
      const key = `${parent}/${job.subfolder}`;
      let folderId = folders.get(key);
      if (!folderId) {
        folderId = await ensureSubfolder(session, parent, job.subfolder);
        folders.set(key, folderId);
      }
      const fileId = await createDriveFile(
        session,
        folderId,
        job.fileName,
        job.contentType,
        body,
      );
      await record(job, 'synced', fileId, null);
      summary.synced += 1;
    } catch (error) {
      if (error instanceof DriveSkip) {
        await record(job, 'skipped', null, error.message);
        summary.skipped += 1;
        continue;
      }
      const message =
        error instanceof DriveError ? error.message : 'Drive copy failed.';
      console.error('[drive-sync] copy failed', job.kind, job.refId, message);
      await record(job, 'failed', null, message);
      summary.failed += 1;
      // Bad sign-in or no access: stop instead of failing every record.
      if (
        error instanceof DriveError &&
        [400, 401, 403].includes(error.status)
      ) {
        summary.more = true;
        break;
      }
    }
  }
  return summary;
}
