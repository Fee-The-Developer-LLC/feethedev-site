'use server';

import { revalidatePath } from 'next/cache';

import { getDb, nowIso } from '@/lib/db';
import { notifyStudioOfTaskDone } from '@/lib/portal/notify';
import { getPortalViewer } from '@/lib/portal/server';
import type { ActionResult } from '@/lib/portal/shared';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const failed = (message: string): ActionResult => ({ ok: false, message });

/**
 * A client marks one of their own tasks done, or takes that back. The client
 * id comes from the sign-in, never from the form, so a task id from another
 * client changes nothing.
 */
export async function setTaskDone(form: FormData): Promise<ActionResult> {
  const viewer = await getPortalViewer();
  const db = getDb();
  if (!viewer?.client || !db) {
    return failed('Your session expired. Sign in again.');
  }
  const { client } = viewer;

  const taskId = form.get('taskId');
  if (typeof taskId !== 'string' || !UUID.test(taskId)) {
    return failed('Refresh the page and try again.');
  }
  const markDone = form.get('done') === '1';

  try {
    // Only while their Connections box is on: a page left open after the
    // studio hid the box changes nothing.
    const task = await db
      .prepare(
        `select title, done_by from portal_client_tasks
         where id = ? and client_id = ? and removed_at is null
           and exists (
             select 1 from portal_client_boxes
             where client_id = ? and box = 'connections'
           )`,
      )
      .bind(taskId, client.id, client.id)
      .first<{ title: string; done_by: 'client' | 'studio' | null }>();
    if (!task) {
      return failed('That task is no longer on your list. Refresh the page.');
    }

    if (!markDone) {
      if (task.done_by === 'studio') {
        return failed(
          'Fee The Developer marked this one done. Send a message if that is wrong.',
        );
      }
      await db
        .prepare(
          `update portal_client_tasks set done_at = null, done_by = null
           where id = ? and client_id = ? and removed_at is null
             and done_by = 'client'`,
        )
        .bind(taskId, client.id)
        .run();
      revalidatePath('/dashboard');
      revalidatePath('/dashboard/admin');
      return { ok: true, message: 'Moved back to your list.' };
    }

    const result = await db
      .prepare(
        `update portal_client_tasks set done_at = ?, done_by = 'client'
         where id = ? and client_id = ? and removed_at is null
           and done_at is null`,
      )
      .bind(nowIso(), taskId, client.id)
      .run();
    // Only the click that changed it tells the studio, so a double click or a
    // task that was already done sends nothing.
    if (result.meta.changes) {
      // The mark is saved by now; an alert that fails must not report it as
      // unsaved.
      try {
        await notifyStudioOfTaskDone({
          clientId: client.id,
          clientName: client.display_name,
          company: client.company,
          title: task.title,
        });
      } catch (error) {
        console.error('[portal] task alert failed', error);
      }
    }
    revalidatePath('/dashboard');
    revalidatePath('/dashboard/admin');
    return { ok: true, message: 'Marked done.' };
  } catch (error) {
    console.error('[portal] task update failed', error);
    return failed('We could not save that. Try again in a minute.');
  }
}
