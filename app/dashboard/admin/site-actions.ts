'use server';

import { revalidatePath } from 'next/cache';

import { getDb, getSiteEditorToken, nowIso } from '@/lib/db';
import type { PortalClientSiteRow, PortalSiteChangeRow } from '@/lib/db/types';
import { GitHubError, gitHub } from '@/lib/portal/github';
import { getPortalViewer } from '@/lib/portal/server';
import { closeDraft, publishDraft, readSite } from '@/lib/portal/site-drafts';
import { AI_APPS, parseSiteSettings } from '@/lib/portal/site-editor';
import type { ActionResult } from '@/lib/portal/shared';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Db = NonNullable<ReturnType<typeof getDb>>;

const denied: ActionResult = { ok: false, message: 'Studio access required.' };
const failed = (message: string): ActionResult => ({ ok: false, message });
const NO_TOKEN =
  'The GitHub token is not set. Add the Worker secret PORTAL_SITE_EDITOR_GITHUB_TOKEN.';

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
    `Could not ${what}.${missing ? ' This needs database update 0010.' : ''}`,
  );
}

async function clientName(db: Db, clientId: string): Promise<string | null> {
  const row = await db
    .prepare('select display_name from portal_clients where id = ?')
    .bind(clientId)
    .first<{ display_name: string }>();
  return row?.display_name ?? null;
}

/** Saves where one client's site lives, who publishes, and the box switch. */
export async function saveClientSite(form: FormData): Promise<ActionResult> {
  const db = await requireAdmin();
  if (!db) return denied;

  const clientId = text(form, 'clientId');
  if (!UUID.test(clientId)) return failed('Pick a client.');
  const parsed = parseSiteSettings({
    repo: text(form, 'repo'),
    branch: text(form, 'branch'),
    colorsPath: text(form, 'colorsPath'),
    imagesPath: text(form, 'imagesPath'),
    siteUrl: text(form, 'siteUrl'),
    imagesWebPath: text(form, 'imagesWebPath'),
    publishMode: text(form, 'publishMode'),
    autoDeploy: form.get('autoDeploy') === 'on',
  });
  if (!parsed.ok) return failed(parsed.message);
  const site = parsed.value;
  const show = form.get('show') === 'on';

  const now = nowIso();
  try {
    const name = await clientName(db, clientId);
    if (!name) return failed('That client no longer exists.');
    await db.batch([
      db
        .prepare(
          `insert into portal_client_sites
            (client_id, repo, branch, colors_path, images_path, site_url,
             images_web_path, publish_mode, auto_deploy, created_at, updated_at)
           values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           on conflict (client_id) do update set
             repo = excluded.repo,
             branch = excluded.branch,
             colors_path = excluded.colors_path,
             images_path = excluded.images_path,
             site_url = excluded.site_url,
             images_web_path = excluded.images_web_path,
             publish_mode = excluded.publish_mode,
             auto_deploy = excluded.auto_deploy,
             updated_at = excluded.updated_at`,
        )
        .bind(
          clientId,
          site.repo,
          site.branch,
          site.colorsPath,
          site.imagesPath,
          site.siteUrl,
          site.imagesWebPath,
          site.publishMode,
          site.autoDeploy ? 1 : 0,
          now,
          now,
        ),
      show
        ? db
            .prepare(
              `insert into portal_client_boxes (client_id, box, created_at)
               values (?, 'site-editor', ?)
               on conflict (client_id, box) do nothing`,
            )
            .bind(clientId, now)
        : db
            .prepare(
              `delete from portal_client_boxes
               where client_id = ? and box = 'site-editor'`,
            )
            .bind(clientId),
    ]);
    return done(
      `Saved for ${name}. Site editor box ${show ? 'showing' : 'hidden'}. ${
        site.publishMode === 'client'
          ? 'They publish without waiting for you.'
          : 'Each change waits for you to publish it.'
      }`,
    );
  } catch (error) {
    return couldNot('save the site settings', error);
  }
}

/** Reads the client's site with the token, and says what it found. */
export async function testClientSite(form: FormData): Promise<ActionResult> {
  const db = await requireAdmin();
  if (!db) return denied;
  const clientId = text(form, 'clientId');
  if (!UUID.test(clientId)) return failed('Pick a client.');
  const token = getSiteEditorToken();
  if (!token) return failed(NO_TOKEN);

  let site: PortalClientSiteRow | null;
  try {
    site = await db
      .prepare('select * from portal_client_sites where client_id = ?')
      .bind(clientId)
      .first<PortalClientSiteRow>();
  } catch (error) {
    return couldNot('read the site settings', error);
  }
  if (!site) return failed('Save the site settings first.');

  const gh = gitHub(token);
  let found: Awaited<ReturnType<typeof gh.repo>>;
  try {
    found = await gh.repo(site.repo);
  } catch (error) {
    const status = error instanceof GitHubError ? error.status : 0;
    return failed(
      status === 401
        ? 'GitHub refused the token. It may have expired.'
        : status === 404 || status === 403
          ? `The token cannot see ${site.repo}. Give it access to that repository.`
          : 'GitHub could not be reached. Try again in a minute.',
    );
  }
  // A draft is refused at publish unless it comes from the repository saved
  // here, so a renamed repository has to be saved under its new name.
  if (found.fullName.toLowerCase() !== site.repo.toLowerCase()) {
    return failed(
      `That repository is now ${found.fullName}. Save the site settings with the new name.`,
    );
  }
  if (found.archived) {
    return failed(
      `${found.fullName} is archived on GitHub, so nothing can be changed in it.`,
    );
  }
  try {
    const state = await readSite(gh, site);
    if (state.css === null) {
      return failed(
        `${site.colors_path} was found but cannot be read as text, or is too large.`,
      );
    }
    if (!found.squashAllowed) {
      return failed(
        `Connected, but squash merging is switched off for ${found.fullName}, so drafts could not be published. Allow squash merging in the repository's settings on GitHub.`,
      );
    }
    return {
      ok: true,
      message: `Connected. ${state.colors.length} colors and ${state.images.length} pictures can be changed.${
        state.skipped
          ? ` ${state.skipped} other ${state.skipped === 1 ? 'file' : 'files'} in the pictures folder ${state.skipped === 1 ? 'is' : 'are'} not offered: only PNG, JPEG and WebP with plain names can be replaced.`
          : ''
      } Writing is checked by the first draft.`,
    };
  } catch (error) {
    const status = error instanceof GitHubError ? error.status : 0;
    return failed(
      status === 404
        ? `The repository was found, but not the branch ${site.branch}, ${site.colors_path} or ${site.images_path}.`
        : 'The repository was found but could not be read. Check the token has Contents access.',
    );
  }
}

/** The studio publishes or declines a client's draft. */
export async function decideSiteDraft(form: FormData): Promise<ActionResult> {
  const db = await requireAdmin();
  if (!db) return denied;
  const changeId = text(form, 'changeId');
  if (!UUID.test(changeId)) return failed('Refresh the page and try again.');
  const decision = text(form, 'decision');
  if (decision !== 'publish' && decision !== 'decline') {
    return failed('Refresh the page and try again.');
  }
  const publish = decision === 'publish';
  const token = getSiteEditorToken();
  if (!token) return failed(NO_TOKEN);

  let change: PortalSiteChangeRow | null;
  let site: PortalClientSiteRow | null = null;
  try {
    change = await db
      .prepare(
        `select * from portal_site_changes
         where id = ? and status in ('open', 'waiting')`,
      )
      .bind(changeId)
      .first<PortalSiteChangeRow>();
    if (change) {
      site = await db
        .prepare('select * from portal_client_sites where client_id = ?')
        .bind(change.client_id)
        .first<PortalClientSiteRow>();
    }
  } catch (error) {
    return couldNot('read that draft', error);
  }
  if (!change)
    return failed('That draft is no longer waiting. Refresh the page.');

  const gh = gitHub(token);
  const now = nowIso();
  if (!publish) {
    const result = await closeDraft(db, gh, change, 'declined', 'studio', now);
    return result.ok ? done(result.message) : failed(result.message);
  }
  if (!site) return failed('That client has no site settings now.');
  const result = await publishDraft(db, gh, site, change, 'studio', now);
  if (!result.ok) return failed(result.message);
  return done(
    site.auto_deploy === 1
      ? 'Published. The site deploys by itself.'
      : 'Merged. This site does not deploy by itself: deploy it to put the change live.',
  );
}

/** Saves which AI apps a client uses, so their steps show first. */
export async function saveClientApps(form: FormData): Promise<ActionResult> {
  const db = await requireAdmin();
  if (!db) return denied;
  const clientId = text(form, 'clientId');
  if (!UUID.test(clientId)) return failed('Pick a client.');
  const picked = AI_APPS.filter((app) => form.get(`app:${app.id}`) === 'on');

  const now = nowIso();
  try {
    const name = await clientName(db, clientId);
    if (!name) return failed('That client no longer exists.');
    await db.batch([
      db
        .prepare('delete from portal_client_apps where client_id = ?')
        .bind(clientId),
      ...picked.map((app) =>
        db
          .prepare(
            `insert into portal_client_apps (client_id, app, created_at)
             values (?, ?, ?)`,
          )
          .bind(clientId, app.id, now),
      ),
    ]);
    return done(
      picked.length
        ? `Saved for ${name}. ${picked.map((app) => app.label).join(' and ')} show first.`
        : `Saved for ${name}. No app shows first.`,
    );
  } catch (error) {
    return couldNot('save their apps', error);
  }
}
