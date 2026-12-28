import { NextResponse } from 'next/server';

import {
  finishEvenIfClosed,
  getDb,
  getSiteEditorToken,
  nowIso,
} from '@/lib/db';
import { GitHubError, gitHub } from '@/lib/portal/github';
import { getPortalViewer } from '@/lib/portal/server';
import { createDraft, readSite, siteFor } from '@/lib/portal/site-drafts';
import {
  SITE_EDITOR_LIMITS,
  colorLabel,
  fullHex,
  parseColorChanges,
} from '@/lib/portal/site-editor';
import { isSameOrigin } from '@/lib/same-origin';

/**
 * The client site editor.
 *
 *   GET   the colors and pictures the signed-in client may change, read from
 *         their site's repository.
 *   POST  saves a change as a draft: a branch and a pull request in that
 *         repository. Sent as a form so pictures travel with it.
 *
 * The client comes from the Clerk session, and their site from their own row,
 * so a browser can only ever read or change its own client's site. Publishing
 * and discarding a draft are server actions in app/dashboard/site-actions.ts.
 */

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Every picture at its limit, the colors and the form's own overhead. */
const MAX_BODY =
  SITE_EDITOR_LIMITS.images * SITE_EDITOR_LIMITS.imageBytes + 512 * 1024;
const NOT_READY =
  'The site editor is not connected yet. Fee The Developer is setting it up.';

/**
 * A brake on one client asking again and again. Every read makes three GitHub
 * calls with a token all clients share, so one browser stuck in a loop could
 * use up the hour's allowance for everyone. It is kept in memory, so it holds
 * per Worker instance: a brake, not a guarantee.
 */
const WINDOW_MS = 10 * 60 * 1000;
const LIMITS = { read: 60, save: 30 } as const;
const recent = new Map<string, number[]>();

function tooMany(kind: keyof typeof LIMITS, clientId: string): boolean {
  const now = Date.now();
  const key = `${kind}:${clientId}`;
  const times = (recent.get(key) ?? []).filter((at) => now - at < WINDOW_MS);
  const over = times.length >= LIMITS[kind];
  if (!over) times.push(now);
  recent.set(key, times);
  if (recent.size > 500) {
    for (const [other, seen] of recent) {
      if (!seen.some((at) => now - at < WINDOW_MS)) recent.delete(other);
    }
  }
  return over;
}

const reply = (body: Record<string, unknown>, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
const refuse = (status: number, message: string) => reply({ message }, status);

/** The signed-in client's site and a GitHub client, or the reply to send. */
async function open(kind: keyof typeof LIMITS) {
  const viewer = await getPortalViewer();
  if (!viewer?.client) {
    return { stop: refuse(401, 'Your session expired. Sign in again.') };
  }
  if (tooMany(kind, viewer.client.id)) {
    return {
      stop: refuse(
        429,
        'That is a lot of tries in a few minutes. Wait a few minutes, then try again.',
      ),
    };
  }
  const db = getDb();
  if (!db) return { stop: refuse(503, NOT_READY) };
  let site;
  try {
    site = await siteFor(db, viewer.client.id);
  } catch (error) {
    console.error('[portal] site editor lookup failed', error);
    return { stop: refuse(503, NOT_READY) };
  }
  if (!site) {
    return { stop: refuse(404, 'The site editor is not on for this account.') };
  }
  const token = getSiteEditorToken();
  if (!token) return { stop: refuse(503, NOT_READY) };
  return { db, site, gh: gitHub(token) };
}

export async function GET() {
  const ready = await open('read');
  if ('stop' in ready) return ready.stop;
  const { site, gh } = ready;

  try {
    const state = await readSite(gh, site);
    return reply({
      colors: state.colors.map((color) => ({
        name: color.name,
        label: colorLabel(color.name),
        value: fullHex(color.value),
      })),
      images: state.images.map((image) => ({
        name: image.name,
        kind: image.kind,
        bytes: image.bytes,
        url: `${site.site_url}${site.images_web_path}/${encodeURIComponent(image.name)}`,
      })),
    });
  } catch (error) {
    console.error('[portal] site editor read failed', error);
    return error instanceof GitHubError && error.rateLimited
      ? refuse(
          503,
          'Your site’s code is busy just now. Try again in a few minutes.',
        )
      : refuse(
          502,
          'We could not read your site just now. Try again in a minute.',
        );
  }
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return refuse(403, 'Request not allowed.');
  if (Number(request.headers.get('content-length')) > MAX_BODY) {
    return refuse(413, 'Those pictures are too large to send together.');
  }
  const ready = await open('save');
  if ('stop' in ready) return ready.stop;
  const { db, site, gh } = ready;

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return refuse(400, 'Refresh the page and try again.');
  }
  // The header above can be missing or wrong, so the form itself is measured.
  let sent = 0;
  for (const [, value] of form.entries()) {
    sent += typeof value === 'string' ? value.length : value.size;
  }
  if (sent > MAX_BODY) {
    return refuse(413, 'Those pictures are too large to send together.');
  }

  const submissionId = form.get('submissionId');
  if (typeof submissionId !== 'string' || !UUID.test(submissionId)) {
    return refuse(400, 'Refresh the page and try again.');
  }
  const colors = parseColorChanges(form.get('colors'));
  if (!colors.ok) return refuse(400, colors.message);

  const images: { name: string; bytes: Uint8Array }[] = [];
  let total = 0;
  for (const [field, value] of form.entries()) {
    if (!field.startsWith('image:')) continue;
    if (typeof value === 'string') {
      return refuse(400, 'Refresh the page and try again.');
    }
    if (images.length >= SITE_EDITOR_LIMITS.images) {
      return refuse(
        400,
        `Replace up to ${SITE_EDITOR_LIMITS.images} pictures in one change.`,
      );
    }
    total += value.size;
    if (value.size > SITE_EDITOR_LIMITS.imageBytes || total > MAX_BODY) {
      return refuse(413, 'One of those pictures is over 2 MB.');
    }
    images.push({
      name: field.slice('image:'.length),
      bytes: new Uint8Array(await value.arrayBuffer()),
    });
  }

  const typed = form.get('note');
  const note =
    typeof typed === 'string'
      ? typed.trim().replace(/\s+/g, ' ').slice(0, SITE_EDITOR_LIMITS.note)
      : '';

  const saving = createDraft(db, gh, site, {
    submissionId: submissionId.toLowerCase(),
    changeId: crypto.randomUUID(),
    colors: colors.value,
    images,
    note: note || null,
    now: nowIso(),
  });
  // A closed tab must not leave a branch or a pull request half made.
  finishEvenIfClosed(saving);
  const result = await saving;
  return reply({ message: result.message }, result.status);
}
