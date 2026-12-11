import 'server-only';

import { getPortalMailer } from '@/lib/db';
import { siteConfig } from '@/lib/site-config';

/** Collapses control characters and whitespace so a value is safe in a header. */
function oneLine(value: string, max: number): string {
  const cleaned = Array.from(value)
    .map((char) => {
      const code = char.charCodeAt(0);
      return code < 32 || code === 127 ? ' ' : char;
    })
    .join('');
  return cleaned.replace(/\s+/g, ' ').trim().slice(0, max);
}

/**
 * Emails the studio when a client sends a portal message.
 *
 * Fails soft: returns false without sending when the PORTAL_EMAIL binding or
 * the PORTAL_NOTIFY_FROM / PORTAL_NOTIFY_TO settings are missing, or when the
 * send fails. The message is already stored either way, and the studio inbox
 * in /dashboard/admin shows it as unread.
 */
export async function notifyStudioOfClientMessage(input: {
  clientName: string;
  company: string | null;
  projectName: string | null;
  body: string;
}): Promise<boolean> {
  const mailer = getPortalMailer();
  if (!mailer) return false;

  const who = oneLine(
    input.company ? `${input.clientName} (${input.company})` : input.clientName,
    120,
  );
  const inbox = new URL('/dashboard/admin#messages', siteConfig.siteUrl);
  const lines = [
    `${who} sent a message in the client portal.`,
    input.projectName ? `Project: ${oneLine(input.projectName, 120)}` : null,
    '',
    input.body.slice(0, 2000),
    '',
    `Reply in the studio inbox: ${inbox.toString()}`,
  ].filter((line): line is string => line !== null);

  try {
    await mailer.binding.send({
      from: { email: mailer.from, name: 'Fee The Developer portal' },
      to: mailer.to,
      subject: `New portal message from ${who}`,
      text: lines.join('\n'),
    });
    return true;
  } catch (error) {
    console.error('[portal] message notification failed', error);
    return false;
  }
}
