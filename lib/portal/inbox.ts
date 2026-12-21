import 'server-only';

import { getDb, getDriveConfig } from '@/lib/db';
import type { DriveSyncKind, DriveSyncStatus } from '@/lib/db/types';

export type InboxKind = DriveSyncKind;
export const INBOX_KINDS: InboxKind[] = [
  'intake',
  'request',
  'message',
  'file',
];
export const INBOX_KIND_LABELS: Record<InboxKind, string> = {
  intake: 'New intakes',
  request: 'Change requests',
  message: 'Messages',
  file: 'Files',
};

export type InboxItem = {
  kind: InboxKind;
  id: string;
  title: string;
  summary: string;
  who: string;
  project: string | null;
  status: string;
  createdAt: string;
  drive: DriveSyncStatus | 'pending';
  driveError: string | null;
};

export type Inbox = {
  items: InboxItem[];
  counts: Record<InboxKind, number>;
  drive: {
    configured: boolean;
    pending: number;
    failed: number;
    skipped: number;
  };
};

const LIMIT = 40;

type Row = {
  id: string;
  title: string;
  summary: string;
  who: string;
  project: string | null;
  status: string;
  created_at: string;
  drive_status: DriveSyncStatus | null;
  drive_error: string | null;
};

const clip = (value: string, max = 180) =>
  value.length > max ? `${value.slice(0, max - 1)}…` : value;

/**
 * One feed for everything clients send: /start intakes, change requests,
 * messages and files, each with its Drive copy status. Tolerates a missing
 * drive_sync table (migration 0005 not applied yet) by showing "pending".
 */
export async function loadInbox(kind: InboxKind | null): Promise<Inbox | null> {
  const db = getDb();
  if (!db) return null;

  const queries: Record<InboxKind, string> = {
    intake: `select i.id, i.name as title, i.goals as summary,
        i.email as who, i.service as project, i.status, i.created_at,
        d.status as drive_status, d.last_error as drive_error
      from project_intakes i
      left join drive_sync d on d.kind = 'intake' and d.ref_id = i.id
      order by i.created_at desc limit ${LIMIT}`,
    request: `select r.id, r.title, r.details as summary,
        c.display_name as who, p.name as project, r.status, r.created_at,
        d.status as drive_status, d.last_error as drive_error
      from portal_change_requests r
      join portal_clients c on c.id = r.client_id
      join portal_projects p on p.id = r.project_id
      left join drive_sync d on d.kind = 'request' and d.ref_id = r.id
      order by r.created_at desc limit ${LIMIT}`,
    message: `select m.id, substr(m.body, 1, 60) as title, m.body as summary,
        c.display_name as who, p.name as project,
        case when m.author = 'client' and m.read_at is null then 'unread'
             else m.author end as status, m.created_at,
        d.status as drive_status, d.last_error as drive_error
      from portal_messages m
      join portal_clients c on c.id = m.client_id
      left join portal_projects p on p.id = m.project_id
      left join drive_sync d on d.kind = 'message' and d.ref_id = m.id
      order by m.created_at desc limit ${LIMIT}`,
    file: `select f.id, f.file_name as title, coalesce(f.note, '') as summary,
        c.display_name as who, p.name as project, f.uploaded_by as status,
        f.created_at, d.status as drive_status, d.last_error as drive_error
      from portal_files f
      join portal_clients c on c.id = f.client_id
      join portal_projects p on p.id = f.project_id
      left join drive_sync d on d.kind = 'file' and d.ref_id = f.id
      order by f.created_at desc limit ${LIMIT}`,
  };

  const wanted = kind ? [kind] : INBOX_KINDS;
  const items: InboxItem[] = [];
  let ledger = true;

  for (const k of wanted) {
    let rows: Row[];
    try {
      rows = (await db.prepare(queries[k]).all<Row>()).results;
    } catch {
      // drive_sync missing: re-run without the ledger columns.
      ledger = false;
      const bare = queries[k]
        .replace(
          /,\s*d\.status as drive_status, d\.last_error as drive_error/,
          '',
        )
        .replace(/left join drive_sync d on [^\n]+\n/, '');
      try {
        rows = (
          await db
            .prepare(bare)
            .all<Omit<Row, 'drive_status' | 'drive_error'>>()
        ).results.map((r) => ({ ...r, drive_status: null, drive_error: null }));
      } catch (error) {
        console.error('[inbox] query failed', k, error);
        rows = [];
      }
    }
    for (const r of rows) {
      items.push({
        kind: k,
        id: r.id,
        title: clip(r.title, 80),
        summary: clip(r.summary),
        who: r.who,
        project: r.project,
        status: r.status,
        createdAt: r.created_at,
        drive: r.drive_status ?? 'pending',
        driveError: r.drive_error,
      });
    }
  }
  items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const counts: Record<InboxKind, number> = {
    intake: 0,
    request: 0,
    message: 0,
    file: 0,
  };
  const countSql: Record<InboxKind, string> = {
    intake: `select count(*) as n from project_intakes where status = 'received'`,
    request: `select count(*) as n from portal_change_requests
              where status in ('submitted','in_review')`,
    message: `select count(*) as n from portal_messages
              where author = 'client' and read_at is null`,
    file: `select count(*) as n from portal_files where uploaded_by = 'client'`,
  };
  for (const k of INBOX_KINDS) {
    try {
      counts[k] =
        (await db.prepare(countSql[k]).first<{ n: number }>())?.n ?? 0;
    } catch {
      counts[k] = 0;
    }
  }

  const drive = {
    configured: getDriveConfig() !== null,
    pending: 0,
    failed: 0,
    skipped: 0,
  };
  for (const item of items) {
    if (!ledger || item.drive === 'pending') drive.pending += 1;
    else if (item.drive === 'failed') drive.failed += 1;
    else if (item.drive === 'skipped') drive.skipped += 1;
  }
  return { items, counts, drive };
}
