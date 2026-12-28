'use server';

import { revalidatePath } from 'next/cache';

import { getDb, nowIso } from '@/lib/db';
import {
  CONNECTION_LIMITS,
  parseLinkInput,
  parseTaskInput,
  workspaceTask,
} from '@/lib/portal/connections';
import { getPortalViewer } from '@/lib/portal/server';
import type { ActionResult } from '@/lib/portal/shared';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Db = NonNullable<ReturnType<typeof getDb>>;
type Box = 'links' | 'connections' | 'assistant';

const denied: ActionResult = { ok: false, message: 'Studio access required.' };
const failed = (message: string): ActionResult => ({ ok: false, message });
const refresh = failed('Refresh the page and try again.');

/**
 * Form text. The cap is above every limit, so a long paste reaches the rules
 * in lib/portal/connections.ts and is refused with a reason, not cut here.
 */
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

function done(message: string): ActionResult {
  revalidatePath('/dashboard');
  revalidatePath('/dashboard/admin');
  return { ok: true, message };
}

/** What to say when a write fails; names the migration when it is missing. */
function couldNot(what: string, error: unknown): ActionResult {
  console.error(`[portal] ${what} failed`, error);
  const missing = String(error).includes('no such table');
  return failed(
    `Could not ${what}.${missing ? ' This needs database update 0009.' : ''}`,
  );
}

async function clientName(db: Db, clientId: string): Promise<string | null> {
  const row = await db
    .prepare('select display_name from portal_clients where id = ?')
    .bind(clientId)
    .first<{ display_name: string }>();
  return row?.display_name ?? null;
}

/** A reminder when something was saved to a box the client cannot see yet. */
async function boxNote(
  db: Db,
  clientId: string,
  box: 'links' | 'connections',
): Promise<string> {
  const on = await db
    .prepare(
      'select box from portal_client_boxes where client_id = ? and box = ?',
    )
    .bind(clientId, box)
    .first();
  if (on) return '';
  return box === 'links'
    ? ' Their Links box is off, so they do not see it yet.'
    : ' Their Connections box is off, so they do not see it yet.';
}

/** How many of a client's links or tasks are showing (not removed). */
async function showing(
  db: Db,
  table: 'portal_client_links' | 'portal_client_tasks',
  clientId: string,
): Promise<number> {
  const row = await db
    .prepare(
      `select count(*) as total from ${table}
       where client_id = ? and removed_at is null`,
    )
    .bind(clientId)
    .first<{ total: number }>();
  return row?.total ?? 0;
}

/** The ready-made tasks on a client's list now, to do or done. */
async function presetsOnList(db: Db, clientId: string): Promise<Set<string>> {
  const { results } = await db
    .prepare(
      `select preset from portal_client_tasks
       where client_id = ? and removed_at is null and preset is not null`,
    )
    .bind(clientId)
    .all<{ preset: string }>();
  return new Set(results.map((row) => row.preset));
}

/** Turns the Links, Connections and Assistant boxes on or off for one client. */
export async function saveClientBoxes(form: FormData): Promise<ActionResult> {
  const db = await requireAdmin();
  if (!db) return denied;

  const clientId = text(form, 'clientId');
  if (!UUID.test(clientId)) return failed('Pick a client.');
  const want: Record<Box, boolean> = {
    links: form.get('links') === 'on',
    connections: form.get('connections') === 'on',
    assistant: form.get('assistant') === 'on',
  };

  const now = nowIso();
  try {
    const name = await clientName(db, clientId);
    if (!name) return failed('That client no longer exists.');
    const set = (box: Box) =>
      want[box]
        ? db
            .prepare(
              `insert into portal_client_boxes (client_id, box, created_at)
               values (?, ?, ?)
               on conflict (client_id, box) do nothing`,
            )
            .bind(clientId, box, now)
        : db
            .prepare(
              'delete from portal_client_boxes where client_id = ? and box = ?',
            )
            .bind(clientId, box);
    await db.batch([set('links'), set('connections'), set('assistant')]);
    return done(
      `Saved for ${name}. Links box ${want.links ? 'showing' : 'hidden'}, Connections box ${want.connections ? 'showing' : 'hidden'}, Assistant ${want.assistant ? 'showing' : 'hidden'}.`,
    );
  } catch (error) {
    return couldNot('save the boxes', error);
  }
}

/** Adds one link to a client's Links box. */
export async function addClientLink(form: FormData): Promise<ActionResult> {
  const db = await requireAdmin();
  if (!db) return denied;

  const submissionId = text(form, 'submissionId');
  const clientId = text(form, 'clientId');
  if (!UUID.test(submissionId)) return refresh;
  if (!UUID.test(clientId)) return failed('Pick a client.');
  const input = parseLinkInput({
    kind: text(form, 'kind'),
    label: text(form, 'label'),
    url: text(form, 'url'),
  });
  if (!input.ok) return failed(input.message);
  const { kind, label, url } = input.value;

  try {
    const name = await clientName(db, clientId);
    if (!name) return failed('That client no longer exists.');
    // The limit is checked inside the insert, so two links saved at the same
    // moment cannot both take the last place.
    const saved = await db
      .prepare(
        `insert into portal_client_links
          (id, submission_id, client_id, kind, label, url, created_at)
         select ?, ?, ?, ?, ?, ?, ?
         where (
           select count(*) from portal_client_links
           where client_id = ? and removed_at is null
         ) < ?
         on conflict (submission_id) do nothing`,
      )
      .bind(
        crypto.randomUUID(),
        submissionId,
        clientId,
        kind,
        label,
        url,
        nowIso(),
        clientId,
        CONNECTION_LIMITS.links,
      )
      .run();
    if (!saved.meta.changes) {
      // A double click sends the same submission id: say it is saved.
      const repeat = await db
        .prepare('select id from portal_client_links where submission_id = ?')
        .bind(submissionId)
        .first();
      if (repeat) return done('That link is already saved.');
      return failed(
        `A client can have ${CONNECTION_LIMITS.links} links. Remove one first.`,
      );
    }
    return done(
      `Link added for ${name}.${await boxNote(db, clientId, 'links')}`,
    );
  } catch (error) {
    return couldNot('add the link', error);
  }
}

/** "Remove": the link stops showing and the row is kept. */
export async function removeClientLink(form: FormData): Promise<ActionResult> {
  const db = await requireAdmin();
  if (!db) return denied;

  const linkId = text(form, 'linkId');
  if (!UUID.test(linkId)) return refresh;

  try {
    const result = await db
      .prepare(
        `update portal_client_links set removed_at = ?
         where id = ? and removed_at is null`,
      )
      .bind(nowIso(), linkId)
      .run();
    if (!result.meta.changes) return failed('That link was already removed.');
    return done('Link removed.');
  } catch (error) {
    return couldNot('remove the link', error);
  }
}

/** Assigns one typed task to a client. */
export async function addClientTask(form: FormData): Promise<ActionResult> {
  const db = await requireAdmin();
  if (!db) return denied;

  const submissionId = text(form, 'submissionId');
  const clientId = text(form, 'clientId');
  if (!UUID.test(submissionId)) return refresh;
  if (!UUID.test(clientId)) return failed('Pick a client.');
  const input = parseTaskInput({
    topic: text(form, 'topic'),
    title: text(form, 'title'),
    details: text(form, 'details'),
    link: text(form, 'link'),
  });
  if (!input.ok) return failed(input.message);
  const { topic, title, details, link } = input.value;

  try {
    const name = await clientName(db, clientId);
    if (!name) return failed('That client no longer exists.');
    // The limit is checked inside the insert, as for links.
    const saved = await db
      .prepare(
        `insert into portal_client_tasks
          (id, submission_id, client_id, topic, title, details, link_url,
           created_at)
         select ?, ?, ?, ?, ?, ?, ?, ?
         where (
           select count(*) from portal_client_tasks
           where client_id = ? and removed_at is null
         ) < ?
         on conflict (submission_id) do nothing`,
      )
      .bind(
        crypto.randomUUID(),
        submissionId,
        clientId,
        topic,
        title,
        details,
        link,
        nowIso(),
        clientId,
        CONNECTION_LIMITS.tasks,
      )
      .run();
    if (!saved.meta.changes) {
      const repeat = await db
        .prepare('select id from portal_client_tasks where submission_id = ?')
        .bind(submissionId)
        .first();
      if (repeat) return done('That task is already assigned.');
      return failed(
        `A client can have ${CONNECTION_LIMITS.tasks} tasks. Remove one first.`,
      );
    }
    return done(
      `Task assigned to ${name}.${await boxNote(db, clientId, 'connections')}`,
    );
  } catch (error) {
    return couldNot('assign the task', error);
  }
}

/**
 * Assigns the ticked ready-made Google Workspace tasks to a client. One that
 * is already on their list, to do or done, is not added again.
 */
export async function assignWorkspaceTasks(
  form: FormData,
): Promise<ActionResult> {
  const db = await requireAdmin();
  if (!db) return denied;

  const submissionId = text(form, 'submissionId');
  const clientId = text(form, 'clientId');
  if (!UUID.test(submissionId)) return refresh;
  if (!UUID.test(clientId)) return failed('Pick a client.');
  const ticked = new Set(
    form
      .getAll('preset')
      .filter((key): key is string => typeof key === 'string'),
  );
  const presets = [...ticked].flatMap((key) => workspaceTask(key) ?? []);
  if (presets.length === 0) return failed('Tick at least one task.');

  try {
    const name = await clientName(db, clientId);
    if (!name) return failed('That client no longer exists.');
    const before = await presetsOnList(db, clientId);
    const fresh = presets.filter((preset) => !before.has(preset.key));
    const full = failed(
      `A client can have ${CONNECTION_LIMITS.tasks} tasks. Remove some first.`,
    );
    if (
      fresh.length > 0 &&
      (await showing(db, 'portal_client_tasks', clientId)) + fresh.length >
        CONNECTION_LIMITS.tasks
    ) {
      return full;
    }
    if (fresh.length > 0) {
      // One millisecond apart, so they keep this order on the client's list.
      // Each insert checks again that the task is not on the list and that
      // the list has room, in case another save landed in between.
      const start = Date.now();
      await db.batch(
        fresh.map((preset, index) =>
          db
            .prepare(
              `insert into portal_client_tasks
                (id, submission_id, client_id, topic, preset, title, details,
                 link_url, created_at)
               select ?, ?, ?, 'google-workspace', ?, ?, ?, ?, ?
               where not exists (
                 select 1 from portal_client_tasks
                 where client_id = ? and preset = ? and removed_at is null
               ) and (
                 select count(*) from portal_client_tasks
                 where client_id = ? and removed_at is null
               ) < ?
               on conflict (submission_id) do nothing`,
            )
            .bind(
              crypto.randomUUID(),
              `${submissionId}:${preset.key}`,
              clientId,
              preset.key,
              preset.title,
              preset.details,
              preset.link,
              new Date(start + index).toISOString(),
              clientId,
              preset.key,
              clientId,
              CONNECTION_LIMITS.tasks,
            ),
        ),
      );
    }
    // Read back what is on the list now, so the answer is what was saved.
    const after = fresh.length > 0 ? await presetsOnList(db, clientId) : before;
    const added = fresh.filter((preset) => after.has(preset.key)).length;
    const blocked = fresh.length - added;
    const already = presets.length - fresh.length;
    // Not added means the list filled up meanwhile, or this form was sent
    // again after its task was removed.
    const isFull =
      blocked > 0 &&
      (await showing(db, 'portal_client_tasks', clientId)) >=
        CONNECTION_LIMITS.tasks;
    if (added === 0 && blocked > 0) return isFull ? full : refresh;
    const parts = [
      added > 0
        ? `${added} ${added === 1 ? 'task' : 'tasks'} assigned to ${name}.`
        : `Nothing new for ${name}.`,
      already > 0 ? `${already} already on their list.` : '',
      blocked > 0
        ? isFull
          ? `${blocked} not added: a client can have ${CONNECTION_LIMITS.tasks} tasks.`
          : `${blocked} not added. Refresh the page and try again.`
        : '',
    ].filter(Boolean);
    return done(
      `${parts.join(' ')}${await boxNote(db, clientId, 'connections')}`,
    );
  } catch (error) {
    return couldNot('assign the tasks', error);
  }
}

/** "Remove": the task leaves the client's list and the row is kept. */
export async function removeClientTask(form: FormData): Promise<ActionResult> {
  const db = await requireAdmin();
  if (!db) return denied;

  const taskId = text(form, 'taskId');
  if (!UUID.test(taskId)) return refresh;

  try {
    const result = await db
      .prepare(
        `update portal_client_tasks set removed_at = ?
         where id = ? and removed_at is null`,
      )
      .bind(nowIso(), taskId)
      .run();
    if (!result.meta.changes) return failed('That task was already removed.');
    return done('Task removed.');
  } catch (error) {
    return couldNot('remove the task', error);
  }
}

/** The studio marks a client's task done, or puts it back on their list. */
export async function setClientTaskStatus(
  form: FormData,
): Promise<ActionResult> {
  const db = await requireAdmin();
  if (!db) return denied;

  const taskId = text(form, 'taskId');
  if (!UUID.test(taskId)) return refresh;
  const markDone = form.get('done') === '1';

  try {
    const result = markDone
      ? await db
          .prepare(
            `update portal_client_tasks set done_at = ?, done_by = 'studio'
             where id = ? and removed_at is null and done_at is null`,
          )
          .bind(nowIso(), taskId)
          .run()
      : await db
          .prepare(
            `update portal_client_tasks set done_at = null, done_by = null
             where id = ? and removed_at is null and done_at is not null`,
          )
          .bind(taskId)
          .run();
    if (!result.meta.changes) {
      return failed(
        markDone
          ? 'That task is already done, or was removed.'
          : 'That task is already on their list, or was removed.',
      );
    }
    return done(markDone ? 'Marked done.' : 'Back on their list.');
  } catch (error) {
    return couldNot('change the task', error);
  }
}
