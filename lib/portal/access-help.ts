/**
 * "Can't sign in?" help: the one way in for clients who are locked out of the
 * dashboard (lost email access, a paused workspace, sign-in errors). It alerts
 * the studio and shows no direct email, phone or WhatsApp.
 *
 * Keep this file free of runtime imports: scripts/portal-access-help.test.mjs
 * loads it directly in Node. app/access-help/actions.ts sends the alert.
 */

export const ACCESS_HELP_LIMITS = {
  name: 200,
  email: 320,
  issueMin: 10,
  issueMax: 2000,
} as const;

export const ACCESS_HELP_COOKIE = 'ftd_access_help';

export type AccessHelpInput = {
  name: string;
  email: string;
  issue: string;
};

export type AccessHelpParse =
  | { ok: true; value: AccessHelpInput }
  | { ok: false; spam: true }
  | {
      ok: false;
      spam: false;
      fields: (keyof AccessHelpInput)[];
      message: string;
    };

type Reader = (field: string) => string;

const clean = (value: string) =>
  Array.from(value)
    .map((char) => {
      const code = char.charCodeAt(0);
      return code < 32 && char !== '\n' ? ' ' : char;
    })
    .join('')
    .trim();

const oneLine = (value: string) => clean(value).replace(/\s+/g, ' ');

const EMAIL =
  /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]+$/;

/**
 * The `website` field is a hidden trap: people never see it, so anything in it
 * means a bot filled the form. That attempt looks successful and sends nothing.
 */
export function parseAccessHelp(read: Reader): AccessHelpParse {
  if (read('website').trim()) return { ok: false, spam: true };

  const name = oneLine(read('name'));
  const email = oneLine(read('email')).toLowerCase();
  const issue = clean(read('issue'));

  const fields: (keyof AccessHelpInput)[] = [];
  if (!name || name.length > ACCESS_HELP_LIMITS.name) fields.push('name');
  if (email.length > ACCESS_HELP_LIMITS.email || !EMAIL.test(email)) {
    fields.push('email');
  }
  if (
    issue.length < ACCESS_HELP_LIMITS.issueMin ||
    issue.length > ACCESS_HELP_LIMITS.issueMax
  ) {
    fields.push('issue');
  }

  if (fields.length > 0) {
    const messages: Record<keyof AccessHelpInput, string> = {
      name: 'Add your name.',
      email: 'Check the email address you use with Fee The Developer.',
      issue: `Tell us a little more about what happens (at least ${ACCESS_HELP_LIMITS.issueMin} characters).`,
    };
    return { ok: false, spam: false, fields, message: messages[fields[0]] };
  }
  return { ok: true, value: { name, email, issue } };
}
