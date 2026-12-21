'use server';

import { revalidatePath } from 'next/cache';

import { getDb, nowIso } from '@/lib/db';
import type { ProjectIntakeStatus } from '@/lib/db/types';
import { syncRecordsToDrive } from '@/lib/portal/drive-sync';
import { getPortalViewer } from '@/lib/portal/server';
import type { ActionResult } from '@/lib/portal/shared';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const INTAKE_STATUSES: ProjectIntakeStatus[] = [
  'received',
  'acknowledged',
  'qualified',
  'scheduled',
  'closed',
  'spam',
];

async function requireAdmin() {
  const viewer = await getPortalViewer();
  const db = getDb();
  if (!viewer?.isAdmin || !db) return null;
  return db;
}

const denied: ActionResult = { ok: false, message: 'Studio access required.' };

/** Copies new records into each client's Drive folder. Admin only. */
export async function syncDriveNow(): Promise<ActionResult> {
  if (!(await requireAdmin())) return denied;
  const result = await syncRecordsToDrive();
  revalidatePath('/dashboard/admin/inbox');
  if (!result.configured) {
    return {
      ok: false,
      message:
        'Drive sync is not connected yet. The Google credentials are not set on this Worker.',
    };
  }
  const parts = [
    `${result.synced} copied`,
    result.skipped
      ? `${result.skipped} skipped (no folder linked or file too large)`
      : '',
    result.failed ? `${result.failed} failed` : '',
    result.more ? 'more are waiting: run it again' : '',
  ].filter(Boolean);
  return {
    ok: result.failed === 0,
    message: parts.join(', ') + '.',
  };
}

export async function updateIntakeStatus(
  form: FormData,
): Promise<ActionResult> {
  const db = await requireAdmin();
  if (!db) return denied;
  const id = String(form.get('id') ?? '');
  const status = String(form.get('status') ?? '') as ProjectIntakeStatus;
  if (!UUID.test(id) || !INTAKE_STATUSES.includes(status)) {
    return { ok: false, message: 'Pick a valid status.' };
  }
  await db
    .prepare(
      'update project_intakes set status = ?, updated_at = ? where id = ?',
    )
    .bind(status, nowIso(), id)
    .run();
  revalidatePath('/dashboard/admin/inbox');
  return { ok: true, message: 'Intake updated.' };
}
