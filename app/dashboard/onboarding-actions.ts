'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';

import { getDb, nowIso } from '@/lib/db';
import { onboardingServiceNames } from '@/lib/catalog';
import {
  notifyStudioOfLinkRequest,
  notifyStudioOfOnboarding,
} from '@/lib/portal/notify';
import {
  LINK_REQUEST_COOKIE,
  firstProject,
  linkRequestPending,
  parseLinkRequest,
  parseOnboarding,
  welcomeUpdate,
} from '@/lib/portal/onboarding';
import { getPortalViewer } from '@/lib/portal/server';
import type { ActionResult } from '@/lib/portal/shared';
import { siteConfig } from '@/lib/site-config';

/**
 * A signed-in account with no client record sets up its own workspace: client
 * record, first project in discovery, a welcome note and a studio alert. The
 * client is tied to the verified email they signed in with, so an account can
 * only ever claim its own address. A record the studio switched off stays off.
 */
export async function startOnboarding(form: FormData): Promise<ActionResult> {
  const viewer = await getPortalViewer();
  if (!viewer) return { ok: false, message: 'Sign in again to continue.' };
  if (viewer.client) {
    return { ok: true, message: 'Your workspace is already set up.' };
  }
  if (viewer.switchedOffClientId) {
    return {
      ok: false,
      message: 'Fee The Developer paused this workspace. Your history is kept.',
    };
  }
  const email = viewer.verifiedEmails[0];
  if (!email) {
    return { ok: false, message: 'Verify your email address first.' };
  }

  const read = (field: string) => {
    const value = form.get(field);
    return typeof value === 'string' ? value : '';
  };
  const parsed = parseOnboarding(read, onboardingServiceNames);
  if (!parsed.ok) {
    return { ok: false, message: parsed.message, fields: parsed.fields };
  }
  const input = parsed.value;

  const db = getDb();
  if (!db) {
    return {
      ok: false,
      message: 'Setup is unavailable right now. Try again soon.',
    };
  }

  const clientId = crypto.randomUUID();
  const projectId = crypto.randomUUID();
  const project = firstProject(input);
  const welcome = welcomeUpdate(
    input.displayName.split(' ')[0] || input.displayName,
    siteConfig.consultationPrice,
  );
  const now = nowIso();

  try {
    // "on conflict do nothing" keeps a record the studio already made (or
    // switched off) exactly as it is; the lookup below tells which happened.
    await db
      .prepare(
        `insert into portal_clients
          (id, email, display_name, company, tier, clerk_user_id, active, created_at, updated_at)
         values (?, ?, ?, ?, 'standard', ?, 1, ?, ?)
         on conflict (email) do nothing`,
      )
      .bind(
        clientId,
        email,
        input.displayName,
        input.company,
        viewer.userId,
        now,
        now,
      )
      .run();

    const owner = await db
      .prepare('select id from portal_clients where email = ?')
      .bind(email)
      .first<{ id: string }>();
    if (owner?.id !== clientId) {
      revalidatePath('/dashboard');
      return { ok: true, message: 'Your workspace is already set up.' };
    }

    await db.batch([
      db
        .prepare(
          `insert into portal_projects
            (id, client_id, name, site_url, status, summary, next_milestone, created_at, updated_at)
           values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          projectId,
          clientId,
          project.name,
          project.siteUrl,
          project.status,
          project.summary,
          project.nextMilestone,
          now,
          now,
        ),
      db
        .prepare(
          `insert into portal_updates (id, project_id, kind, title, body, created_at)
           values (?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          projectId,
          welcome.kind,
          welcome.title,
          welcome.body,
          now,
        ),
    ]);
  } catch (error) {
    console.error('[portal] onboarding failed', error);
    // Leave no half-made client behind, so the next attempt starts clean.
    // The id is this attempt's own, so a studio-made record is never touched.
    await db
      .prepare('delete from portal_clients where id = ?')
      .bind(clientId)
      .run()
      .catch(() => undefined);
    return {
      ok: false,
      message: 'Could not set up your workspace. Try again.',
    };
  }

  await notifyStudioOfOnboarding({
    clientId,
    clientName: input.displayName,
    company: input.company,
    email,
    service: input.service,
    goals: input.goals,
    veteran: input.veteran,
  });

  revalidatePath('/dashboard');
  return { ok: true, message: 'Your workspace is ready.' };
}

/**
 * A current client signed in without a workspace asks the studio to connect
 * it. No record is created and nothing is charged: the studio checks who it is
 * and attaches the existing record in admin by this verified email.
 */
export async function requestClientLink(form: FormData): Promise<ActionResult> {
  const viewer = await getPortalViewer();
  if (!viewer) return { ok: false, message: 'Sign in again to continue.' };
  if (viewer.client) {
    return { ok: true, message: 'Your workspace is already connected.' };
  }
  if (viewer.switchedOffClientId) {
    return {
      ok: false,
      message: 'Fee The Developer paused this workspace. Your history is kept.',
    };
  }
  const email = viewer.verifiedEmails[0];
  if (!email) {
    return { ok: false, message: 'Verify your email address first.' };
  }

  const jar = await cookies();
  if (linkRequestPending(jar.get(LINK_REQUEST_COOKIE)?.value, viewer.userId)) {
    revalidatePath('/dashboard');
    return {
      ok: true,
      message: 'Your request is already with Fee The Developer.',
    };
  }

  const read = (field: string) => {
    const value = form.get(field);
    return typeof value === 'string' ? value : '';
  };
  const parsed = parseLinkRequest(read);
  if (!parsed.ok) {
    return { ok: false, message: parsed.message, fields: parsed.fields };
  }

  const delivered = await notifyStudioOfLinkRequest({
    userId: viewer.userId,
    email,
    ...parsed.value,
  });
  if (!delivered) {
    return {
      ok: false,
      message: 'Could not reach Fee The Developer just now. Try again soon.',
    };
  }

  jar.set(LINK_REQUEST_COOKIE, viewer.userId, {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/dashboard',
    maxAge: 60 * 60 * 24 * 30,
  });
  revalidatePath('/dashboard');
  return {
    ok: true,
    message: 'Sent. Fee The Developer will connect your workspace.',
  };
}
