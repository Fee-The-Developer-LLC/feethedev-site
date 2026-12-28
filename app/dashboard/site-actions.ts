'use server';

import { revalidatePath } from 'next/cache';

import { getDb, getSiteEditorToken, nowIso } from '@/lib/db';
import type {
  PortalClientRow,
  PortalClientSiteRow,
  PortalSiteChangeRow,
} from '@/lib/db/types';
import { gitHub } from '@/lib/portal/github';
import { notifyStudioOfSiteChange } from '@/lib/portal/notify';
import { getPortalViewer } from '@/lib/portal/server';
import {
  closeDraft,
  draftFor,
  publishDraft,
  siteFor,
} from '@/lib/portal/site-drafts';
import { parseSummary, summaryLines } from '@/lib/portal/site-editor';
import type { ActionResult } from '@/lib/portal/shared';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const failed = (message: string): ActionResult => ({ ok: false, message });
const GONE = 'That draft is no longer here. Refresh the page.';
const NOT_READY =
  'The site editor is not connected yet. Fee The Developer is setting it up.';

function refreshed(result: ActionResult): ActionResult {
  revalidatePath('/dashboard');
  revalidatePath('/dashboard/admin');
  return result;
}

/**
 * The signed-in client's site and draft. The client id comes from the
 * sign-in, never from the form, and the draft has to be the one on the page.
 */
async function ownDraft(form: FormData): Promise<
  | { stop: ActionResult }
  | {
      client: PortalClientRow;
      db: NonNullable<ReturnType<typeof getDb>>;
      site: PortalClientSiteRow;
      draft: PortalSiteChangeRow;
    }
> {
  const viewer = await getPortalViewer();
  const db = getDb();
  if (!viewer?.client || !db) {
    return { stop: failed('Your session expired. Sign in again.') };
  }
  const changeId = form.get('changeId');
  if (typeof changeId !== 'string' || !UUID.test(changeId)) {
    return { stop: failed('Refresh the page and try again.') };
  }
  try {
    const site = await siteFor(db, viewer.client.id);
    if (!site)
      return { stop: failed('The site editor is not on for this account.') };
    const draft = await draftFor(db, viewer.client.id);
    if (!draft || draft.id !== changeId.toLowerCase()) {
      return { stop: failed(GONE) };
    }
    return { client: viewer.client, db, site, draft };
  } catch (error) {
    console.error('[portal] site draft lookup failed', error);
    return { stop: failed('We could not load that. Try again in a minute.') };
  }
}

async function tellStudio(
  input: Omit<Parameters<typeof notifyStudioOfSiteChange>[0], 'lines' | 'note'>,
  summary: string,
) {
  // The change is saved by now; an alert that fails must not report it lost.
  try {
    const parsed = parseSummary(summary);
    await notifyStudioOfSiteChange({
      ...input,
      lines: parsed ? summaryLines(parsed) : [],
      note: parsed?.note ?? null,
    });
  } catch (error) {
    console.error('[portal] site change alert failed', error);
  }
}

/**
 * A client publishes their draft. When the studio publishes for this client,
 * the draft is sent to the studio and nothing is merged here.
 */
export async function publishSiteDraft(form: FormData): Promise<ActionResult> {
  const own = await ownDraft(form);
  if ('stop' in own) return own.stop;
  const { client, db, site, draft } = own;
  const who = {
    clientId: client.id,
    clientName: client.display_name,
    company: client.company,
    needsDeploy: site.auto_deploy !== 1,
  };

  if (draft.status === 'waiting') {
    return failed(
      'Fee The Developer has this one. You will see it here when it is published.',
    );
  }

  if (site.publish_mode === 'studio') {
    try {
      const result = await db
        .prepare(
          `update portal_site_changes set status = 'waiting'
           where id = ? and client_id = ? and status = 'open'`,
        )
        .bind(draft.id, client.id)
        .run();
      if (result.meta.changes) {
        await tellStudio({ ...who, kind: 'waiting' }, draft.summary);
      }
      return refreshed({
        ok: true,
        message: 'Sent to Fee The Developer to publish.',
      });
    } catch (error) {
      console.error('[portal] site draft send failed', error);
      return failed('We could not send that. Try again in a minute.');
    }
  }

  const token = getSiteEditorToken();
  if (!token) return failed(NOT_READY);
  const result = await publishDraft(
    db,
    gitHub(token),
    site,
    draft,
    'client',
    nowIso(),
  );
  // Told by the call that recorded it, so a second click tells nobody.
  if (result.ok && result.tell) {
    await tellStudio({ ...who, kind: 'published' }, draft.summary);
  }
  return refreshed({ ok: result.ok, message: result.message });
}

/** A client discards their draft, whether or not the studio has it. */
export async function discardSiteDraft(form: FormData): Promise<ActionResult> {
  const own = await ownDraft(form);
  if ('stop' in own) return own.stop;
  const { client, db, site, draft } = own;
  const token = getSiteEditorToken();
  if (!token) return failed(NOT_READY);
  const result = await closeDraft(
    db,
    gitHub(token),
    draft,
    'discarded',
    'client',
    nowIso(),
  );
  // A discard that finds the change published a moment ago records it, so
  // it is the call that tells the studio.
  if (result.tell) {
    await tellStudio(
      {
        clientId: client.id,
        clientName: client.display_name,
        company: client.company,
        needsDeploy: site.auto_deploy !== 1,
        kind: 'published',
      },
      draft.summary,
    );
  }
  return refreshed({ ok: result.ok, message: result.message });
}
