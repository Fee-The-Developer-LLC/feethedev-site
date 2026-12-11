import 'server-only';

import { getPortalChatWebhook, getPortalMailer } from '@/lib/db';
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

type ClientMessageAlert = {
  clientName: string;
  company: string | null;
  projectName: string | null;
  body: string;
};

async function emailStudio(who: string, text: string): Promise<boolean> {
  const mailer = getPortalMailer();
  if (!mailer) return false;
  try {
    await mailer.binding.send({
      from: { email: mailer.from, name: 'Fee The Developer portal' },
      to: mailer.to,
      subject: `New portal message from ${who}`,
      text,
    });
    return true;
  } catch (error) {
    console.error('[portal] email alert failed', error);
    return false;
  }
}

async function postToGoogleChat(text: string): Promise<boolean> {
  const webhook = getPortalChatWebhook();
  if (!webhook) return false;
  try {
    const response = await fetch(webhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) {
      // Never log the webhook URL: it carries the space's key and token.
      console.error('[portal] Google Chat alert failed', response.status);
      return false;
    }
    return true;
  } catch (error) {
    console.error(
      '[portal] Google Chat alert failed',
      error instanceof Error ? error.name : 'unknown error',
    );
    return false;
  }
}

/**
 * Tells the studio that a client sent a portal message, by email and in a
 * Google Chat space, whichever are configured.
 *
 * Fails soft: a channel that is not configured or fails is skipped. The
 * message is already stored either way, and the studio inbox in
 * /dashboard/admin shows it as unread. Returns true if any channel sent.
 */
export async function notifyStudioOfClientMessage(
  input: ClientMessageAlert,
): Promise<boolean> {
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
  const text = lines.join('\n');

  const results = await Promise.all([
    emailStudio(who, text),
    postToGoogleChat(text),
  ]);
  return results.some(Boolean);
}
