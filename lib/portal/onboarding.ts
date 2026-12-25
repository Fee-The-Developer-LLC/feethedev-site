/**
 * Self-serve onboarding on the client dashboard: what a new client sends, what
 * gets created for them, and which booking schedule they see.
 *
 * Keep this file free of runtime imports: scripts/portal-onboarding.test.mjs
 * loads it directly in Node. app/dashboard/onboarding-actions.ts does the
 * database work.
 */

export const ONBOARDING_LIMITS = {
  name: 200,
  company: 200,
  service: 120,
  siteUrl: 500,
  timeline: 120,
  goalsMin: 20,
  goalsMax: 5000,
  summary: 2000,
} as const;

export type OnboardingInput = {
  displayName: string;
  company: string | null;
  service: string;
  siteUrl: string | null;
  timeline: string | null;
  goals: string;
  /** Asked for the veteran discount; verification steps follow by email. */
  veteran: boolean;
};

export type OnboardingParse =
  | { ok: true; value: OnboardingInput }
  | { ok: false; fields: (keyof OnboardingInput)[]; message: string };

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

/** A site link is optional; when given it must be a plain https URL. */
export function normalizeSiteUrl(raw: string): string | null | undefined {
  const value = raw.trim();
  if (!value) return null;
  try {
    const url = new URL(
      /^https?:\/\//i.test(value) ? value : `https://${value}`,
    );
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return undefined;
    if (!url.hostname.includes('.') || url.username || url.password) {
      return undefined;
    }
    url.protocol = 'https:';
    url.hash = '';
    const text = url.toString();
    return text.length <= ONBOARDING_LIMITS.siteUrl ? text : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Checks the onboarding form. `services` is the list a client can pick from,
 * so a forged value never reaches the database.
 */
export function parseOnboarding(
  read: Reader,
  services: readonly string[],
): OnboardingParse {
  const displayName = oneLine(read('displayName'));
  const company = oneLine(read('company')) || null;
  const service = oneLine(read('service'));
  const siteUrl = normalizeSiteUrl(read('siteUrl'));
  const timeline = oneLine(read('timeline')) || null;
  const goals = clean(read('goals'));
  const veteran = read('veteran') === 'on';

  const fields: (keyof OnboardingInput)[] = [];
  if (!displayName || displayName.length > ONBOARDING_LIMITS.name) {
    fields.push('displayName');
  }
  if (company && company.length > ONBOARDING_LIMITS.company) {
    fields.push('company');
  }
  if (!services.includes(service)) fields.push('service');
  if (siteUrl === undefined) fields.push('siteUrl');
  if (timeline && timeline.length > ONBOARDING_LIMITS.timeline) {
    fields.push('timeline');
  }
  if (
    goals.length < ONBOARDING_LIMITS.goalsMin ||
    goals.length > ONBOARDING_LIMITS.goalsMax
  ) {
    fields.push('goals');
  }

  if (fields.length > 0) {
    const messages: Record<keyof OnboardingInput, string> = {
      displayName: 'Add your name.',
      company: 'Shorten the business name.',
      service: 'Pick what you need.',
      siteUrl: 'Check the website link, or leave it empty.',
      timeline: 'Shorten the timeline.',
      goals: `Tell us a little more about the goal (at least ${ONBOARDING_LIMITS.goalsMin} characters).`,
      veteran: 'Check the veteran box.',
    };
    return { ok: false, fields, message: messages[fields[0]] };
  }

  return {
    ok: true,
    value: {
      displayName,
      company,
      service,
      siteUrl: siteUrl ?? null,
      timeline,
      goals,
      veteran,
    },
  };
}

/** The first project a new client gets. */
export function firstProject(input: OnboardingInput) {
  const name = (input.company ?? input.displayName).slice(
    0,
    ONBOARDING_LIMITS.name,
  );
  const summary = [
    `Asked for: ${input.service}`,
    input.timeline ? `Timeline: ${input.timeline}` : null,
    input.veteran
      ? 'Veteran discount requested: send verification steps'
      : null,
    '',
    input.goals,
  ]
    .filter((line): line is string => line !== null)
    .join('\n')
    .slice(0, ONBOARDING_LIMITS.summary);
  return {
    name,
    siteUrl: input.siteUrl,
    status: 'discovery' as const,
    summary,
    nextMilestone: 'Book your consultation',
  };
}

/** The welcome note that opens the project's update feed. */
export function welcomeUpdate(firstName: string, consultPrice: string | null) {
  const consult = consultPrice
    ? `Book your ${consultPrice} consultation`
    : 'Book your consultation';
  return {
    kind: 'note' as const,
    title: 'Welcome to your client workspace',
    body: [
      `Welcome, ${firstName}. Your workspace is set up, and everything with Fee The Developer runs through it from here.`,
      '',
      'Next steps:',
      `1. ${consult} with the calendar on this page.`,
      '2. Upload your logo, photos and anything you want on the site.',
      '3. Send requests and messages from this dashboard. Replies come here too.',
    ].join('\n'),
  };
}

/**
 * New clients book the paid consultation. Once any project has moved past
 * discovery, they are a working client and book client time instead.
 */
export function bookingKindFor(
  projects: readonly { status: string }[],
): 'consult' | 'client' {
  return projects.some((project) => project.status !== 'discovery')
    ? 'client'
    : 'consult';
}

/**
 * "I already work with Fee The Developer": a signed-in account with no client
 * record asks the studio to connect its existing workspace. Nothing is created
 * and nothing is charged. The studio confirms who it is and attaches the record
 * in admin by the verified email, so typing another client's name or email
 * never opens their workspace.
 */
export const LINK_REQUEST_COOKIE = 'ftd_link_request';

export const LINK_REQUEST_LIMITS = {
  name: 200,
  company: 200,
  note: 1000,
} as const;

export type LinkRequestInput = {
  displayName: string;
  company: string | null;
  note: string | null;
};

export type LinkRequestParse =
  | { ok: true; value: LinkRequestInput }
  | { ok: false; fields: (keyof LinkRequestInput)[]; message: string };

export function parseLinkRequest(read: Reader): LinkRequestParse {
  const displayName = oneLine(read('displayName'));
  const company = oneLine(read('company')) || null;
  const note = clean(read('note')) || null;

  const fields: (keyof LinkRequestInput)[] = [];
  if (!displayName || displayName.length > LINK_REQUEST_LIMITS.name) {
    fields.push('displayName');
  }
  if (company && company.length > LINK_REQUEST_LIMITS.company) {
    fields.push('company');
  }
  if (note && note.length > LINK_REQUEST_LIMITS.note) fields.push('note');

  if (fields.length > 0) {
    const messages: Record<keyof LinkRequestInput, string> = {
      displayName: 'Add your name.',
      company: 'Shorten the business name.',
      note: `Shorten the note (${LINK_REQUEST_LIMITS.note} characters at most).`,
    };
    return { ok: false, fields, message: messages[fields[0]] };
  }
  return { ok: true, value: { displayName, company, note } };
}

/**
 * The request is remembered per account, so a second account on the same
 * browser does not inherit it. The cookie only changes what this account sees
 * (a waiting card in place of the setup form); it grants no access.
 */
export function linkRequestPending(
  cookieValue: string | undefined,
  userId: string,
): boolean {
  return Boolean(cookieValue) && cookieValue === userId;
}
