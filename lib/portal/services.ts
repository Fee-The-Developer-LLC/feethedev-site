/**
 * Rules for "Your services" on the client dashboard: which cards show, which
 * button each one gets, what is offered next, and what the admin form accepts.
 *
 * Keep this file free of runtime imports: scripts/portal-services.test.mjs
 * loads it directly in Node. `lib/portal/service-view.ts` supplies the price
 * list and turns artwork ids into images.
 */
import type {
  PortalClientServiceRow,
  PortalProjectRow,
  PortalServiceStatus,
} from '@/lib/db/types';

export const SERVICE_LIMITS = {
  title: 120,
  link: 500,
  features: 12,
  feature: 120,
  note: 300,
} as const;

export const SERVICE_STATUSES: { id: PortalServiceStatus; label: string }[] = [
  { id: 'setup', label: 'Being set up' },
  { id: 'active', label: 'Active' },
  { id: 'paused', label: 'Paused' },
  { id: 'ended', label: 'Ended' },
];

/** The public Fee The Developer MCP server. Needs no sign-in. */
export const FTD_MCP_URL = 'https://mcp.feethedeveloper.com/mcp';

/** Assignable services that are not on the price list. */
export const MCP_SERVICES = [
  {
    key: 'mcp-public',
    label: 'Company MCP server (public)',
    description:
      'Your company’s own MCP server. AI apps can use it without signing in.',
    signIn: false,
  },
  {
    key: 'mcp-private',
    label: 'Company MCP server (private, sign-in)',
    description:
      'Your company’s own MCP server. People sign in before an AI app can use it.',
    signIn: true,
  },
] as const;

/** The name clients see for either kind. */
export const MCP_SERVICE_NAME = 'Company MCP server';

/**
 * Price list groups King Fee can assign. Starter Sites and Business Websites
 * are left out: the automatic Website card already covers them.
 */
export const ASSIGNABLE_LINES: readonly string[] = [
  'ai',
  'systems',
  'presence',
  'care',
];

const mcpService = (key: string) =>
  MCP_SERVICES.find((service) => service.key === key);

/** Published facts about a service, or undefined when it is not for sale. */
export type ServiceFacts = {
  name: string;
  line: string;
  description: string;
  includes: string[];
  price: string;
  /** A monthly item the buyer must also take, e.g. plugin maintenance. */
  upkeep: string | null;
  href: string;
};
export type FactsFor = (key: string) => ServiceFacts | undefined;

export type ServiceAction =
  | { kind: 'connect'; address: string; signIn: boolean }
  | { kind: 'open'; href: string; label: 'Open' | 'Visit' }
  | { kind: 'ask' }
  | { kind: 'projects' };

export type ServiceCard = {
  id: string;
  name: string;
  /** Asset library id here; an image path once service-view.ts resolves it. */
  art: string;
  status: { label: string; tone: 'live' | 'progress' | 'idle' };
  features: string[];
  description: string | null;
  note: string | null;
  action: ServiceAction;
};

export type Suggestion = {
  key: string;
  name: string;
  art: string;
  price: string;
  upkeep: string | null;
  href: string;
};

export type ProjectSite = Pick<PortalProjectRow, 'site_url' | 'status'>;

const ART = {
  plugin: 'gears-surrounding-glowing-neural-55c25d43',
  code: 'glowing-code-brackets-on-cube-6b7f15f4',
  charts: 'floating-dashboard-with-bar-charts-b3d74149',
  place: 'chrome-map-pin-above-storefront-ef4ca26c',
  street: 'isometric-3d-miniature-street-bu-5cd330fa',
  payment: 'payment-card-with-check-mark-31acfea4',
  cloud: 'glass-cloud-linked-to-documents-b0d493d9',
  laptop: 'open-laptop-with-floating-panels-cca7f476',
  browser: 'floating-browser-window-glowing-960a9dfc',
  data: 'holographic-data-tunnel-streamin-7b1f2363',
  globe: 'holographic-globe-with-orbit-rings-31c85b13',
  server: 'glass-server-room-with-racks-aa80aea5',
  network: 'abstract-digital-landscape-with-38cc65cf',
} as const;

const ART_BY_KEY: Record<string, string> = {
  'mcp-public': ART.network,
  'mcp-private': ART.network,
  'ai-plugin-chatgpt': ART.globe,
  'ai-plugin-github': ART.code,
  'ai-plugin-microsoft-365': ART.laptop,
  'ai-assistant-or-chatbot-setup': ART.plugin,
  'full-business-system': ART.laptop,
  'lead-capture-and-crm-automation': ART.laptop,
  'business-analytics-dashboard': ART.charts,
  'custom-public-data-collection-tool': ART.data,
  'payments-and-back-end-integration': ART.payment,
  'ga4-property-review-audit': ART.charts,
  'ga4-setup-and-validation': ART.charts,
  'google-workspace-and-business-email': ART.cloud,
  'contact-category-location-alignment': ART.street,
  'cloud-management': ART.cloud,
  'public-data-monitoring-and-alerts': ART.data,
  'developer-change-block': ART.code,
};

const ART_BY_LINE: Record<string, string> = {
  ai: ART.plugin,
  systems: ART.code,
  presence: ART.place,
  care: ART.browser,
};

/** Asset library id of the illustration for a service. Never a person. */
export function serviceArt(key: string, line?: string): string {
  return ART_BY_KEY[key] ?? (line && ART_BY_LINE[line]) ?? ART.code;
}

const FTD_MCP_CARD: ServiceCard = {
  id: 'ftd-mcp',
  name: 'Fee The Developer MCP',
  art: ART.server,
  // Not "Connected": the site cannot know whether they have added it.
  status: { label: 'Included', tone: 'live' },
  features: [
    'Services and published prices',
    'Quote estimates',
    'Project planning',
    'Guides and standards',
  ],
  description: null,
  note: null,
  action: { kind: 'connect', address: FTD_MCP_URL, signIn: false },
};

const STATUS_TONE = {
  setup: 'progress',
  active: 'live',
  paused: 'idle',
  ended: 'idle',
} as const;

function assignedCard(
  row: PortalClientServiceRow,
  factsFor: FactsFor,
): ServiceCard {
  const mcp = mcpService(row.service_key);
  const facts = factsFor(row.service_key);
  const typed = row.features?.split('\n').filter(Boolean) ?? [];
  const features = typed.length > 0 ? typed : (facts?.includes ?? []);
  const action: ServiceAction = !row.link_url
    ? { kind: 'ask' }
    : mcp
      ? { kind: 'connect', address: row.link_url, signIn: mcp.signIn }
      : { kind: 'open', href: row.link_url, label: 'Open' };

  return {
    id: row.id,
    name: row.title ?? facts?.name ?? row.service_name,
    art: serviceArt(row.service_key, facts?.line),
    status: {
      label:
        SERVICE_STATUSES.find((status) => status.id === row.status)?.label ??
        row.status,
      tone: STATUS_TONE[row.status] ?? 'idle',
    },
    features,
    description:
      features.length > 0
        ? null
        : (mcp?.description ?? facts?.description ?? null),
    note: row.note,
    action,
  };
}

const isLive = (project: ProjectSite) =>
  project.status === 'live' || project.status === 'care';

/** One entry per website, however many projects were done on it. */
function websites(projects: ProjectSite[]) {
  const sites = new Map<
    string,
    { address: string; href: string; live: boolean }
  >();
  for (const project of projects) {
    if (!project.site_url) continue;
    let url: URL;
    try {
      url = new URL(project.site_url);
    } catch {
      continue;
    }
    if (url.protocol !== 'https:') continue;
    const address =
      url.hostname.replace(/^www\./, '') + url.pathname.replace(/\/+$/, '');
    const seen = sites.get(address);
    sites.set(address, {
      address,
      href: seen?.href ?? project.site_url,
      live: isLive(project) || Boolean(seen?.live),
    });
  }
  return [...sites.values()];
}

/** How many different websites a client's projects link to. */
export const countWebsites = (projects: ProjectSite[]): number =>
  websites(projects).length;

function websiteCard(projects: ProjectSite[]): ServiceCard | null {
  const sites = websites(projects);
  if (sites.length === 0) return null;
  const live = sites.filter((site) => site.live).length;
  const only = sites.length === 1 ? sites[0] : null;
  return {
    id: 'website',
    name: only ? 'Website' : 'Websites',
    art: ART.browser,
    status: {
      label:
        live === 0
          ? 'In progress'
          : only
            ? 'Live'
            : `${live} of ${sites.length} live`,
      tone: live === 0 ? 'progress' : 'live',
    },
    features: [],
    description: only ? only.address : `${sites.length} websites`,
    note: null,
    action: only
      ? { kind: 'open', href: only.href, label: 'Visit' }
      : { kind: 'projects' },
  };
}

/**
 * Assigned services first (oldest first), then the MCP, then the website.
 * Null means that part could not be read; the automatic MCP card still shows.
 */
export function buildServiceCards(
  rows: PortalClientServiceRow[] | null,
  projects: ProjectSite[] | null,
  factsFor: FactsFor,
): ServiceCard[] {
  const website = websiteCard(projects ?? []);
  return [
    ...(rows ?? [])
      .filter((row) => row.status !== 'ended')
      .map((row) => assignedCard(row, factsFor)),
    FTD_MCP_CARD,
    ...(website ? [website] : []),
  ];
}

const MAINTENANCE = 'website-maintenance-and-support';
const SUGGESTED = [
  'ai-plugin-claude',
  'ai-plugin-chatgpt',
  MAINTENANCE,
  'google-business-profile-setup',
  'business-analytics-dashboard',
];

/**
 * Up to three published services the client does not have yet. Nothing when
 * either list is null (unreadable): they may already have what we would offer.
 */
export function suggestServices(
  rows: PortalClientServiceRow[] | null,
  projects: ProjectSite[] | null,
  factsFor: FactsFor,
): Suggestion[] {
  if (!rows || !projects) return [];
  const owned = new Set(
    rows.filter((row) => row.status !== 'ended').map((row) => row.service_key),
  );
  if (owned.has('ai-plugin-all-platforms')) {
    owned.add('ai-plugin-claude').add('ai-plugin-chatgpt');
  }
  if (
    projects.some((project) => project.status === 'care') ||
    [...owned].some((key) => factsFor(key)?.line === 'care')
  ) {
    owned.add(MAINTENANCE);
  }

  return SUGGESTED.filter((key) => !owned.has(key))
    .flatMap((key) => {
      const facts = factsFor(key);
      if (!facts) return [];
      const { name, line, price, upkeep, href } = facts;
      return [{ key, name, art: serviceArt(key, line), price, upkeep, href }];
    })
    .slice(0, 3);
}

export type ServiceInput = {
  title: string | null;
  status: PortalServiceStatus;
  link: string | null;
  /** One per line. */
  features: string | null;
  note: string | null;
};

/** An error message, or null when the link is safe to show a client. */
function linkProblem(link: string, isMcp: boolean): string | null {
  if (link.length > SERVICE_LIMITS.link) {
    return `Keep the link under ${SERVICE_LIMITS.link} characters.`;
  }
  // new URL() quietly repairs 'https:a.test', so check the text itself too.
  let url: URL | null = null;
  try {
    if (/^https:\/\//i.test(link)) url = new URL(link);
  } catch {
    // Not a link at all; refused below.
  }
  if (!url) return 'The link must start with https://';
  if (url.username || url.password) {
    return 'Remove the username and password from the link.';
  }
  if (isMcp && /[?#]/.test(link)) {
    return 'Use the plain MCP address, with nothing after a ? or #. That part can carry a key.';
  }
  return null;
}

/**
 * Checks the admin form. Anything over a limit is refused with a reason, not
 * cut short, so a client never sees half a link or half a sentence.
 */
export function parseServiceInput(raw: {
  serviceKey: string;
  title: string;
  status: string;
  link: string;
  features: string;
  note: string;
}): { ok: true; value: ServiceInput } | { ok: false; message: string } {
  const refuse = (message: string) => ({ ok: false as const, message });
  const isMcp = Boolean(mcpService(raw.serviceKey));
  const status = SERVICE_STATUSES.find((entry) => entry.id === raw.status)?.id;
  const title = raw.title.trim();
  const link = raw.link.trim();
  const note = raw.note.trim();
  const features = raw.features
    .split(/\r\n|\r|\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (!status) return refuse('Pick a status.');
  if (title.length > SERVICE_LIMITS.title) {
    return refuse(`Keep the title under ${SERVICE_LIMITS.title} characters.`);
  }
  if (note.length > SERVICE_LIMITS.note) {
    return refuse(`Keep the note under ${SERVICE_LIMITS.note} characters.`);
  }
  if (features.length > SERVICE_LIMITS.features) {
    return refuse(`List up to ${SERVICE_LIMITS.features} features.`);
  }
  if (features.some((line) => line.length > SERVICE_LIMITS.feature)) {
    return refuse(
      `Keep each feature under ${SERVICE_LIMITS.feature} characters.`,
    );
  }
  if (link) {
    const problem = linkProblem(link, isMcp);
    if (problem) return refuse(problem);
  } else if (isMcp && status === 'active') {
    return refuse('Add the server address before you set this to Active.');
  }

  return {
    ok: true,
    value: {
      title: title || null,
      status,
      link: link || null,
      features: features.join('\n') || null,
      note: note || null,
    },
  };
}
