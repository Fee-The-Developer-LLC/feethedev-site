import 'server-only';

import { getPortalChatWebhook, getPortalMailer } from '@/lib/db';
import type { PortalClientRow, PortalPriority } from '@/lib/db/types';
import type { BillingAlert } from '@/lib/portal/billing';
import { PRIORITY_LABELS, formatBytes } from '@/lib/portal/shared';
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

function clientLabel(name: string, company: string | null): string {
  return oneLine(company ? `${name} (${company})` : name, 120);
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

const CHAT_ATTEMPTS = 3;

/** Posts to the studio's Chat space. Posts with the same threadKey share a thread. */
async function postToGoogleChat(
  text: string,
  threadKey?: string,
): Promise<boolean> {
  const webhook = getPortalChatWebhook();
  if (!webhook) return false;
  if (threadKey) {
    webhook.searchParams.set(
      'messageReplyOption',
      'REPLY_MESSAGE_FALLBACK_TO_NEW_THREAD',
    );
  }
  const body = JSON.stringify({
    // Chat reads <users/all> as a mention and <url|label> as a disguised link,
    // and has no escape for "<", so client text never carries a real one.
    text: text.replaceAll('<', '‹'),
    ...(threadKey && { thread: { threadKey } }),
  });
  const send = () =>
    fetch(webhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body,
      signal: AbortSignal.timeout(5000),
    });
  try {
    let response = await send();
    // A space takes about one post per second.
    for (let n = 1; response.status === 429 && n < CHAT_ATTEMPTS; n += 1) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      response = await send();
    }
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
  const who = clientLabel(input.clientName, input.company);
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

const studioInbox = (kind: 'request' | 'file') =>
  new URL(`/dashboard/admin/inbox?kind=${kind}`, siteConfig.siteUrl).toString();

/**
 * Google Chat alert for a new change request. Fails soft: the request is
 * already saved. `fileCount` is how many files the browser is about to attach.
 */
export async function notifyStudioOfChangeRequest(input: {
  requestId: string;
  clientName: string;
  company: string | null;
  projectName: string;
  title: string;
  details: string;
  priority: PortalPriority;
  pageUrl: string | null;
  fileCount: number;
}): Promise<boolean> {
  const lines = [
    `${clientLabel(input.clientName, input.company)} requested a change.`,
    `Project: ${oneLine(input.projectName, 120)}`,
    `Priority: ${PRIORITY_LABELS[input.priority]}`,
    input.pageUrl ? `Page: ${oneLine(input.pageUrl, 500)}` : null,
    input.fileCount > 0 ? `Files being attached: ${input.fileCount}` : null,
    '',
    oneLine(input.title, 200),
    input.details.slice(0, 2000),
    '',
    `Open the studio inbox: ${studioInbox('request')}`,
  ].filter((line): line is string => line !== null);
  return postToGoogleChat(lines.join('\n'), `request-${input.requestId}`);
}

/**
 * Google Chat alert for a file a client shared on its own. Files attached to a
 * request are announced by the request. One thread per project per day keeps a
 * batch together. Fails soft: the file is already stored.
 */
export async function notifyStudioOfClientFile(input: {
  clientName: string;
  company: string | null;
  projectId: string;
  projectName: string;
  fileName: string;
  sizeBytes: number;
  note: string | null;
}): Promise<boolean> {
  const lines = [
    `${clientLabel(input.clientName, input.company)} uploaded a file.`,
    `Project: ${oneLine(input.projectName, 120)}`,
    `File: ${oneLine(input.fileName, 200)} (${formatBytes(input.sizeBytes)})`,
    input.note ? `Note: ${oneLine(input.note, 500)}` : null,
    `Open the studio inbox: ${studioInbox('file')}`,
  ].filter((line): line is string => line !== null);
  const day = new Date().toISOString().slice(0, 10);
  return postToGoogleChat(lines.join('\n'), `files-${input.projectId}-${day}`);
}

/**
 * Google Chat alert for a task a client marked done in their Connections box.
 * One thread per client per day keeps a run of them together. Fails soft: the
 * task is already saved and shows as done in admin.
 */
export async function notifyStudioOfTaskDone(input: {
  clientId: string;
  clientName: string;
  company: string | null;
  title: string;
}): Promise<boolean> {
  const tasks = new URL('/dashboard/admin#client-links', siteConfig.siteUrl);
  const lines = [
    `${clientLabel(input.clientName, input.company)} marked a task done.`,
    `Task: ${oneLine(input.title, 120)}`,
    `See their list: ${tasks.toString()}`,
  ];
  const day = new Date().toISOString().slice(0, 10);
  return postToGoogleChat(lines.join('\n'), `tasks-${input.clientId}-${day}`);
}

/**
 * Google Chat alert for the site editor: a client published a change, or sent
 * one to the studio to publish. Fails soft: it also shows in admin.
 */
export async function notifyStudioOfSiteChange(input: {
  clientId: string;
  clientName: string;
  company: string | null;
  kind: 'published' | 'waiting';
  lines: string[];
  /** What the client wrote about the change, if anything. */
  note: string | null;
  /** True when the site does not deploy by itself after a merge. */
  needsDeploy: boolean;
}): Promise<boolean> {
  const admin = new URL('/dashboard/admin#client-site', siteConfig.siteUrl);
  const lines = [
    `${clientLabel(input.clientName, input.company)} ${
      input.kind === 'published'
        ? 'published a change to their site.'
        : 'sent a site change for you to publish.'
    }`,
    ...input.lines.slice(0, 8).map((line) => `• ${oneLine(line, 120)}`),
    ...(input.note ? [`Their note: ${oneLine(input.note, 200)}`] : []),
    ...(input.kind === 'published' && input.needsDeploy
      ? ['The site does not deploy by itself: deploy it to put this live.']
      : []),
    `See it: ${admin.toString()}`,
  ];
  const day = new Date().toISOString().slice(0, 10);
  return postToGoogleChat(lines.join('\n'), `site-${input.clientId}-${day}`);
}

const BILLING_TEXT: Record<BillingAlert['kind'], string> = {
  started: 'started a monthly service.',
  cancelled: 'cancelled a monthly service.',
  'payment-failed': 'had a monthly payment fail.',
  refund: 'was refunded a monthly payment.',
  dispute: 'disputed a monthly payment with their bank.',
  fraud: 'made a monthly payment that Stripe warns may be fraud.',
  'maybe-paid':
    'tried to start a monthly service that someone with their email may already pay for.',
};

/** Google Chat alert about a monthly plan. Fails soft: it is also in admin. */
export async function notifyStudioOfBilling(input: {
  kind: BillingAlert['kind'];
  client: Pick<PortalClientRow, 'display_name' | 'company'> | null;
  service: string;
}): Promise<boolean> {
  const { kind, client, service } = input;
  const who = client
    ? clientLabel(client.display_name, client.company)
    : 'Someone not attached to a client';
  const plans = new URL('/dashboard/admin#plans', siteConfig.siteUrl);
  return postToGoogleChat(
    [
      `${who} ${BILLING_TEXT[kind]}`,
      `Service: ${oneLine(service, 300)}`,
      `Open plans and payments: ${plans.toString()}`,
    ].join('\n'),
  );
}

/**
 * Google Chat alert for a client who set up their own workspace on the
 * dashboard. Fails soft: the client record is already saved.
 */
export async function notifyStudioOfOnboarding(input: {
  clientId: string;
  clientName: string;
  company: string | null;
  email: string;
  service: string;
  goals: string;
  veteran: boolean;
}): Promise<boolean> {
  const lines = [
    `${clientLabel(input.clientName, input.company)} set up a client workspace.`,
    `Email: ${oneLine(input.email, 320)}`,
    `Asked for: ${oneLine(input.service, 120)}`,
    input.veteran
      ? 'Veteran discount requested: email verification steps.'
      : null,
    '',
    input.goals.slice(0, 1500),
    '',
    `Review in studio admin: ${siteConfig.siteUrl}/dashboard/admin`,
  ].filter((line): line is string => line !== null);
  return postToGoogleChat(lines.join('\n'), `onboarding-${input.clientId}`);
}

/**
 * A signed-in account says it is already a client. The name, business and note
 * are the person's own words and unverified; only the email is verified by
 * sign-in. The studio confirms the match before attaching any record.
 */
export async function notifyStudioOfLinkRequest(input: {
  userId: string;
  email: string;
  displayName: string;
  company: string | null;
  note: string | null;
}): Promise<boolean> {
  const who = clientLabel(input.displayName, input.company);
  const lines = [
    `${who} says they already work with Fee The Developer and asked to connect their workspace.`,
    `Verified sign-in email: ${oneLine(input.email, 320)}`,
    'Name, business and note are their own words and not verified. Confirm who this is before attaching a client record to this email.',
    input.note ? '' : null,
    input.note ? input.note.slice(0, 1000) : null,
    '',
    `Attach in studio admin: ${siteConfig.siteUrl}/dashboard/admin`,
  ].filter((line): line is string => line !== null);
  const text = lines.join('\n');
  if (await postToGoogleChat(text, `link-${oneLine(input.userId, 80)}`)) {
    return true;
  }
  return emailStudio(who, text);
}

/**
 * Someone who can't sign in asked for help. Nothing here is verified: the
 * email is what they typed, so check it against the client record before
 * replying or changing any account.
 */
export async function notifyStudioOfAccessHelp(input: {
  name: string;
  email: string;
  issue: string;
}): Promise<boolean> {
  const who = oneLine(input.name, 120);
  const lines = [
    `${who} can't sign in to the client dashboard and asked for help.`,
    `Email they gave (not verified): ${oneLine(input.email, 320)}`,
    'Check this against the client record before replying or changing any account.',
    '',
    input.issue.slice(0, 2000),
    '',
    `Client records: ${siteConfig.siteUrl}/dashboard/admin`,
  ];
  const text = lines.join('\n');
  if (await postToGoogleChat(text, `access-${oneLine(input.email, 320)}`)) {
    return true;
  }
  return emailStudio(who, text);
}
