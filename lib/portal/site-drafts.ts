/**
 * The steps of the site editor: read a client's site, save a change as a draft
 * (one commit on a branch named portal/<id>, and a pull request), publish it
 * (merge that pull request) or close it.
 *
 * Every function takes the database and the GitHub client, so the same steps
 * run in the dashboard and in a check without either. The caller decides who
 * is asking: the client id always comes from the sign-in, never from a form.
 *
 * What may change is decided in lib/portal/site-editor.ts. This file never
 * writes outside the site's stylesheet and pictures folder, never deletes a
 * branch that is not a draft, and merges only the commit it made.
 */
import type { PortalClientSiteRow, PortalSiteChangeRow } from '@/lib/db/types';

import { GitHubError, blobSha, type GitHub, type GitHubPull } from './github';
import {
  SITE_EDITOR_LIMITS,
  applyColors,
  draftRef,
  imageKindOf,
  imageProblem,
  pullProblem,
  pullText,
  parseSummary,
  readColors,
  type ChangeSummary,
  type ColorChange,
  type ImageKind,
  type SiteColor,
} from './site-editor';

type Db = NonNullable<ReturnType<typeof import('@/lib/db').getDb>>;

export type Outcome = { ok: boolean; status: number; message: string };

const ok = (message: string): Outcome => ({ ok: true, status: 200, message });
const no = (status: number, message: string): Outcome => ({
  ok: false,
  status,
  message,
});

const UNREACHABLE =
  'We could not reach your site’s code just now. Try again in a minute.';
const STALE =
  'Your site changed since this draft was saved. Discard it and save your change again.';
const HAS_DRAFT = 'You already have a draft. Publish it or discard it first.';
const BUSY = 'Your site’s code is busy just now. Try again in a few minutes.';
const BLOCKED =
  'This draft could not be published. Send Fee The Developer a message so it can be looked at.';
const MISSING =
  'The site editor cannot find this draft in your site’s code. Discard it and save your change again.';
const PUBLISHED_ALREADY = 'This change is already published.';

/** What to say when a step fails, and whether it was the missing migration. */
function failure(what: string, error: unknown): Outcome {
  // A GitHubError carries a status and a short label, never the token.
  console.error(`[portal] site editor ${what} failed`, error);
  if (String(error).includes('no such table')) {
    return no(503, 'The site editor needs database update 0010.');
  }
  if (error instanceof GitHubError) {
    if (error.rateLimited) return no(503, BUSY);
    if (error.status === 401 || error.status === 403) {
      return no(
        503,
        'The site editor lost its access to your site’s code. Fee The Developer has to reconnect it.',
      );
    }
    return no(502, UNREACHABLE);
  }
  return no(500, 'We could not save that. Try again in a minute.');
}

/** True when GitHub says the thing asked for is not there. */
const gone = (error: unknown) =>
  error instanceof GitHubError &&
  (error.status === 404 || error.status === 410);

/**
 * Who published a change that was found already merged. A draft waiting for
 * the studio can only have been published by the studio.
 */
const publisher = (
  change: PortalSiteChangeRow,
  by: 'client' | 'studio',
): 'client' | 'studio' => (change.status === 'waiting' ? 'studio' : by);

/** A client's site, only while their Site editor box is on. */
export async function siteFor(
  db: Db,
  clientId: string,
): Promise<PortalClientSiteRow | null> {
  return db
    .prepare(
      `select * from portal_client_sites
       where client_id = ?
         and exists (
           select 1 from portal_client_boxes
           where client_id = ? and box = 'site-editor'
         )`,
    )
    .bind(clientId, clientId)
    .first<PortalClientSiteRow>();
}

/** A client's draft: the one change saved and not yet published or closed. */
export async function draftFor(
  db: Db,
  clientId: string,
): Promise<PortalSiteChangeRow | null> {
  return db
    .prepare(
      `select * from portal_site_changes
       where client_id = ? and status in ('open', 'waiting')`,
    )
    .bind(clientId)
    .first<PortalSiteChangeRow>();
}

export type SiteImage = {
  name: string;
  kind: ImageKind;
  bytes: number;
  /** The git blob id of the picture on the site now. */
  sha: string;
};

export type SiteState = {
  /** The commit the site's branch points at. */
  baseSha: string;
  /** The stylesheet, or null when it cannot be edited here. */
  css: string | null;
  colors: SiteColor[];
  images: SiteImage[];
  /** Files in the pictures folder that are not offered to the client. */
  skipped: number;
};

function decodeCss(bytes: Uint8Array): string | null {
  if (bytes.length > SITE_EDITOR_LIMITS.cssBytes) return null;
  try {
    // A byte-order mark is kept, so the file goes back exactly as it came.
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
      bytes,
    );
  } catch {
    return null;
  }
}

/** The colors and pictures a client may change, as the site's branch has them. */
export async function readSite(
  gh: GitHub,
  site: PortalClientSiteRow,
): Promise<SiteState> {
  const baseSha = await gh.branchHead(site.repo, site.branch);
  const [file, folder] = await Promise.all([
    gh.readFile(site.repo, site.colors_path, baseSha),
    gh.listFolder(site.repo, site.images_path, baseSha),
  ]);
  const css = decodeCss(file.bytes);
  const images: SiteImage[] = [];
  let skipped = 0;
  for (const item of folder) {
    if (item.type !== 'file') continue;
    const kind = imageKindOf(item.name);
    if (kind && images.length < SITE_EDITOR_LIMITS.listedImages) {
      images.push({ name: item.name, kind, bytes: item.size, sha: item.sha });
    } else {
      skipped += 1;
    }
  }
  return { baseSha, css, colors: css ? readColors(css) : [], images, skipped };
}

export type DraftInput = {
  /** Made by the browser, so a retry saves one draft. */
  submissionId: string;
  /** Made by the server. Names the branch. */
  changeId: string;
  colors: ColorChange[];
  images: { name: string; bytes: Uint8Array }[];
  note: string | null;
  now: string;
};

/** Saves a change as a draft: one commit, one branch, one pull request. */
export async function createDraft(
  db: Db,
  gh: GitHub,
  site: PortalClientSiteRow,
  input: DraftInput,
): Promise<Outcome> {
  const { repo } = site;
  const head = draftRef(input.changeId);
  let branch: 'none' | 'trying' | 'made' = 'none';
  let pullNumber: number | null = null;
  const replayOf = () =>
    db
      .prepare(
        'select client_id from portal_site_changes where submission_id = ?',
      )
      .bind(input.submissionId)
      .first<{ client_id: string }>();

  try {
    const replay = await replayOf();
    if (replay) {
      // The same save sent again. Someone else's id is never answered.
      return replay.client_id === site.client_id
        ? ok('Draft saved.')
        : no(400, 'Refresh the page and try again.');
    }
    if (await draftFor(db, site.client_id)) return no(409, HAS_DRAFT);

    if (!input.colors.length && !input.images.length) {
      return no(400, 'Change a color or pick a new picture first.');
    }
    if (input.images.length > SITE_EDITOR_LIMITS.images) {
      return no(
        400,
        `Replace up to ${SITE_EDITOR_LIMITS.images} pictures in one change.`,
      );
    }
    if (new Set(input.images.map((i) => i.name)).size !== input.images.length) {
      return no(400, 'A picture was picked twice.');
    }

    const state = await readSite(gh, site);
    const files: { path: string; bytes: Uint8Array }[] = [];
    let changed: ColorChange[] = [];

    if (input.colors.length) {
      if (state.css === null) {
        return no(
          422,
          'Your site colors cannot be changed here yet. Send a message instead.',
        );
      }
      const applied = applyColors(state.css, input.colors);
      if (!applied.ok) return no(400, applied.message);
      changed = applied.value.changed;
      if (changed.length) {
        files.push({
          path: site.colors_path,
          bytes: new TextEncoder().encode(applied.value.css),
        });
      }
    }

    for (const image of input.images) {
      const listed = state.images.find((item) => item.name === image.name);
      if (!listed) {
        return no(400, `${image.name} is not one of your site pictures.`);
      }
      const problem = imageProblem(image.name, image.bytes);
      if (problem) return no(400, problem);
      if ((await blobSha(image.bytes)) === listed.sha) {
        return no(
          400,
          `The new picture for ${image.name} is the same as the one on your site.`,
        );
      }
      files.push({
        path: `${site.images_path}/${image.name}`,
        bytes: image.bytes,
      });
    }
    if (!files.length) {
      return no(400, 'Nothing changed. Pick a different color or picture.');
    }

    const summary: ChangeSummary = {
      colors: changed,
      images: input.images.map((i) => ({
        name: i.name,
        bytes: i.bytes.length,
      })),
      note: input.note,
    };
    const stored = JSON.stringify(summary);
    if (stored.length > SITE_EDITOR_LIMITS.summary) {
      return no(
        400,
        'That is too many changes for one draft. Change fewer colors, publish, then change the rest.',
      );
    }
    const text = pullText(summary);

    const baseTree = await gh.commitTree(repo, state.baseSha);
    const blobs: { path: string; sha: string }[] = [];
    for (const file of files) {
      blobs.push({
        path: file.path,
        sha: await gh.createBlob(repo, file.bytes),
      });
    }
    const tree = await gh.createTree(repo, baseTree, blobs);
    const commit = await gh.createCommit(
      repo,
      text.commit,
      tree,
      state.baseSha,
    );
    // Marked before the call: a call that times out may still have made it.
    branch = 'trying';
    await gh.createBranch(repo, head, commit);
    branch = 'made';
    pullNumber = await gh.openPull(repo, {
      title: text.title,
      body: text.body,
      head,
      base: site.branch,
    });

    await db
      .prepare(
        `insert into portal_site_changes
          (id, submission_id, client_id, repo, branch, head_ref, base_sha,
           head_sha, pr_number, summary, status, created_at)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)`,
      )
      .bind(
        input.changeId,
        input.submissionId,
        site.client_id,
        repo,
        site.branch,
        head,
        state.baseSha,
        commit,
        pullNumber,
        stored,
        input.now,
      )
      .run();
    return ok('Draft saved.');
  } catch (error) {
    // Never leave a pull request or a branch that no record points to.
    const closed =
      pullNumber === null ||
      (await gh.closePull(repo, pullNumber).then(
        () => true,
        () => false,
      ));
    const removed =
      branch === 'none' ||
      (await gh.deleteBranch(repo, head).then(
        () => true,
        () => false,
      ));
    if (!closed || (!removed && branch === 'made')) {
      // Nothing can publish these, since no record points to them, but
      // someone has to remove them by hand.
      console.error(
        `[portal] site draft clean-up incomplete: pull request ${pullNumber ?? 'none'}, branch ${head}`,
      );
    }
    if (String(error).includes('UNIQUE constraint failed')) {
      // Two saves at once. The same save twice: the other one saved it.
      const twin = await replayOf().catch(() => null);
      if (twin?.client_id === site.client_id) return ok('Draft saved.');
      return String(error).includes('submission_id')
        ? no(400, 'Refresh the page and try again.')
        : no(409, HAS_DRAFT);
    }
    return failure('draft', error);
  }
}

/** Marks a draft published. True when this call is the one that did. */
async function recordPublished(
  db: Db,
  change: PortalSiteChangeRow,
  mergedSha: string | null,
  by: 'client' | 'studio',
  now: string,
): Promise<boolean> {
  const result = await db
    .prepare(
      `update portal_site_changes
       set status = 'published', merged_sha = ?, decided_by = ?, decided_at = ?
       where id = ? and status in ('open', 'waiting')`,
    )
    .bind(mergedSha?.length === 40 ? mergedSha : null, by, now, change.id)
    .run();
  return result.meta.changes === 1;
}

export type Published = Outcome & {
  summary?: ChangeSummary | null;
  /**
   * True when the studio should be told now: this call is the one that
   * recorded the change as published. A second click, or the slower of two
   * publishes at once, records nothing and tells nobody.
   */
  tell?: boolean;
};

/** The draft's branch, refused unless it is under portal/. */
function safeDraftRef(change: PortalSiteChangeRow): string {
  if (!/^portal\/[0-9a-f-]{36}$/i.test(change.head_ref)) {
    throw new Error('not a draft branch');
  }
  return change.head_ref;
}

const removeDraftBranch = (gh: GitHub, change: PortalSiteChangeRow) =>
  gh.deleteBranch(change.repo, safeDraftRef(change)).catch(() => undefined);

/**
 * Publishes a draft: checks the pull request is still the one commit this
 * server made, then merges it. `by` is who pressed the button.
 */
export async function publishDraft(
  db: Db,
  gh: GitHub,
  site: PortalClientSiteRow,
  change: PortalSiteChangeRow,
  by: 'client' | 'studio',
  now: string,
): Promise<Published> {
  const summary = parseSummary(change.summary);
  const done: Published = {
    ...ok(
      site.auto_deploy === 1
        ? 'Published. Your site shows the change in a few minutes.'
        : 'Published. It shows on your site once Fee The Developer puts it live.',
    ),
    summary,
  };
  /** Found merged with the commit this server made: record it. */
  const found = async (pull: GitHubPull): Promise<Published> => {
    const moved = await recordPublished(
      db,
      change,
      pull.mergeCommitSha,
      publisher(change, by),
      now,
    );
    await removeDraftBranch(gh, change);
    return { ...done, tell: moved };
  };

  try {
    let pull: GitHubPull;
    try {
      pull = await gh.getPull(change.repo, change.pr_number);
    } catch (error) {
      if (!gone(error)) throw error;
      console.error(`[portal] site draft ${change.id} not found`, error);
      return no(409, MISSING);
    }
    // Merged earlier, and the record was not saved. Save it now.
    if (pull.merged && pull.headSha === change.head_sha) return found(pull);

    const files = await gh.pullFiles(change.repo, change.pr_number);
    const problem = pullProblem({ pull, files, change, site });
    if (problem) {
      console.error(`[portal] site draft ${change.id} refused: ${problem}`);
      return no(
        409,
        'This draft can no longer be published. Discard it and save your change again.',
      );
    }

    let mergedSha: string | null;
    try {
      mergedSha = await gh.mergePull(change.repo, change.pr_number, {
        sha: change.head_sha,
        title: `${pullText(summary ?? { colors: [], images: [], note: null }).title} (#${change.pr_number})`,
      });
    } catch (error) {
      if (
        !(error instanceof GitHubError) ||
        ![405, 409, 422].includes(error.status)
      ) {
        throw error;
      }
      console.error(`[portal] site draft ${change.id} not mergeable`, error);
      // Another publish may have merged it a moment ago.
      const after = await gh
        .getPull(change.repo, change.pr_number)
        .catch(() => null);
      if (after?.merged && after.headSha === change.head_sha) {
        return found(after);
      }
      // GitHub says it would merge cleanly, so a repository setting stops it
      // and saving the change again would not help.
      return no(409, after?.mergeable === true ? BLOCKED : STALE);
    }
    if (!mergedSha) return no(409, BLOCKED);

    // It is live in the code. If the record cannot be saved the studio is
    // still told, and the next visit records it from GitHub.
    const moved = await recordPublished(db, change, mergedSha, by, now).catch(
      (error) => {
        console.error('[portal] site publish not recorded', error);
        return true;
      },
    );
    await removeDraftBranch(gh, change);
    return { ...done, tell: moved };
  } catch (error) {
    return failure('publish', error);
  }
}

/**
 * Closes a draft without publishing it: the client discards it, or the studio
 * declines it. The pull request is closed and the draft's branch removed.
 */
export async function closeDraft(
  db: Db,
  gh: GitHub,
  change: PortalSiteChangeRow,
  status: 'discarded' | 'declined',
  by: 'client' | 'studio',
  now: string,
): Promise<Published> {
  /**
   * A refusal that will not change by waiting: the pull request or the
   * repository is gone, or (for the studio, which can see why) the
   * repository no longer takes changes. The draft is closed here anyway, so
   * a client is never left with a draft nobody can remove.
   */
  const final = (error: unknown) =>
    gone(error) ||
    (by === 'studio' &&
      error instanceof GitHubError &&
      error.status === 403 &&
      !error.rateLimited);
  const published = async (pull: GitHubPull): Promise<Published> => {
    const who = publisher(change, by);
    const moved = await recordPublished(
      db,
      change,
      pull.mergeCommitSha,
      who,
      now,
    );
    await removeDraftBranch(gh, change);
    // The client's own publish landed first and this call recorded it, so
    // this is the call that tells the studio.
    return { ...no(409, PUBLISHED_ALREADY), tell: moved && who === 'client' };
  };

  try {
    let pull: GitHubPull | null = null;
    try {
      pull = await gh.getPull(change.repo, change.pr_number);
    } catch (error) {
      if (!final(error)) throw error;
      console.error(`[portal] site draft ${change.id} closed unseen`, error);
    }
    if (pull?.merged && pull.headSha === change.head_sha) {
      return published(pull);
    }
    // Only ever the draft's own pull request.
    if (pull?.state === 'open' && pull.headRef === change.head_ref) {
      try {
        const closed = await gh.closePull(change.repo, change.pr_number);
        if (closed.merged) {
          // Published in the moment between the read and the close. Read
          // again when the answer to the close does not say which commit.
          const seen =
            closed.headSha === change.head_sha
              ? closed
              : await gh.getPull(change.repo, change.pr_number);
          if (seen.merged && seen.headSha === change.head_sha) {
            return published(seen);
          }
        }
      } catch (error) {
        if (!final(error)) throw error;
        console.error(`[portal] site draft ${change.id} left open`, error);
      }
    }
    if (pull) await removeDraftBranch(gh, change);
    const result = await db
      .prepare(
        `update portal_site_changes
         set status = ?, decided_by = ?, decided_at = ?
         where id = ? and status in ('open', 'waiting')`,
      )
      .bind(status, by, now, change.id)
      .run();
    if (result.meta.changes !== 1) {
      // Someone else settled it first. Say what it is now.
      const row = await db
        .prepare('select status from portal_site_changes where id = ?')
        .bind(change.id)
        .first<{ status: string }>();
      if (row?.status === 'published') return no(409, PUBLISHED_ALREADY);
    }
    return ok(status === 'discarded' ? 'Draft discarded.' : 'Draft declined.');
  } catch (error) {
    return failure('close', error);
  }
}
