'use server';

import { cookies } from 'next/headers';

import { ACCESS_HELP_COOKIE, parseAccessHelp } from '@/lib/portal/access-help';
import { notifyStudioOfAccessHelp } from '@/lib/portal/notify';
import type { ActionResult } from '@/lib/portal/shared';

const SENT = 'Sent. Fee The Developer will reply to the email you gave.';

/**
 * Sends a locked-out client's request to the studio. One request per browser
 * per hour, so the form can't be used to flood the studio's alerts.
 */
export async function requestAccessHelp(form: FormData): Promise<ActionResult> {
  const read = (field: string) => {
    const value = form.get(field);
    return typeof value === 'string' ? value : '';
  };
  const parsed = parseAccessHelp(read);
  if (!parsed.ok && parsed.spam) return { ok: true, message: SENT };
  if (!parsed.ok) {
    return { ok: false, message: parsed.message, fields: parsed.fields };
  }

  const jar = await cookies();
  if (jar.get(ACCESS_HELP_COOKIE)?.value) {
    return {
      ok: true,
      message: 'Your request is already with Fee The Developer.',
    };
  }

  const delivered = await notifyStudioOfAccessHelp(parsed.value);
  if (!delivered) {
    return {
      ok: false,
      message: 'Could not reach Fee The Developer just now. Try again soon.',
    };
  }

  jar.set(ACCESS_HELP_COOKIE, '1', {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/access-help',
    maxAge: 60 * 60,
  });
  return { ok: true, message: SENT };
}
