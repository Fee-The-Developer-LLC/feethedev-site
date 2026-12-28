/**
 * What the client dashboard and studio admin menus list. Pure, so a test can
 * hold every entry against the sections the pages draw.
 *   npm run portal:test
 *
 * A menu only points at things. Who may open an admin page is decided on the
 * server, by the page and by every action (`viewer.isAdmin`).
 */

export type PortalNavIcon =
  | 'overview'
  | 'messages'
  | 'assistant'
  | 'projects'
  | 'updates'
  | 'requests'
  | 'edit'
  | 'files'
  | 'upload'
  | 'website'
  | 'status'
  | 'analytics'
  | 'folder'
  | 'services'
  | 'connections'
  | 'links'
  | 'payments'
  | 'plan'
  | 'calendar'
  | 'support'
  | 'inbox'
  | 'send'
  | 'client'
  | 'add'
  | 'tools';

export type PortalNavItem = {
  /** The id of the section it goes to, or of the page itself. */
  id: string;
  label: string;
  /** A shorter label for the phone bar. */
  short?: string;
  href: string;
  icon: PortalNavIcon;
  /** `new` stands out: something is waiting to be read. */
  badge?: { text: string; note: string; tone: 'new' | 'quiet' };
};

export type PortalNavGroup = { title: string | null; items: PortalNavItem[] };

export const ADMIN_HOME = '/dashboard/admin';
export const ADMIN_INBOX = '/dashboard/admin/inbox';

function count(
  value: number,
  note: string,
  tone: 'new' | 'quiet',
): PortalNavItem['badge'] {
  return value > 0
    ? { text: value > 99 ? '99+' : String(value), note, tone }
    : undefined;
}

/** Keeps the entries that apply and drops groups left empty. */
function groups(
  list: [title: string | null, items: (PortalNavItem | false)[]][],
): PortalNavGroup[] {
  return list
    .map(([title, items]) => ({
      title,
      items: items.filter((item): item is PortalNavItem => item !== false),
    }))
    .filter((group) => group.items.length > 0);
}

export type ClientNavContext = {
  hasProject: boolean;
  newMessages: number;
  openRequests: number;
  /** Steps left in the Connections box, or null while the box is off. */
  openTasks: number | null;
  assistant: boolean;
  siteEditor: { draft: boolean } | null;
  links: boolean;
  payments: boolean;
  plan: boolean;
  sharedFolder: boolean;
};

/** Every section this client's dashboard shows, and nothing it does not. */
export function clientNav(context: ClientNavContext): PortalNavGroup[] {
  const at = (
    id: string,
    label: string,
    icon: PortalNavIcon,
    badge?: PortalNavItem['badge'],
  ): PortalNavItem => ({ id, label, icon, href: `#${id}`, badge });
  const project = context.hasProject;

  return groups([
    [
      null,
      [
        at('overview', 'Overview', 'overview'),
        at(
          'messages',
          'Messages',
          'messages',
          count(context.newMessages, 'new', 'new'),
        ),
        { ...at('book-time', 'Book time', 'calendar'), short: 'Book' },
        context.assistant && at('assistant', 'Assistant', 'assistant'),
      ],
    ],
    [
      'Your project',
      [
        at('projects', 'Projects', 'projects'),
        at('updates', 'Updates', 'updates'),
        project && at('request-change', 'Request a change', 'edit'),
        at(
          'requests',
          'Requests',
          'requests',
          count(context.openRequests, 'open', 'quiet'),
        ),
        project && at('upload-files', 'Upload files', 'upload'),
        at('files', 'Files', 'files'),
      ],
    ],
    [
      'Your website',
      [
        project && at('website-panel', 'Website', 'website'),
        project && at('site-wellness-panel', 'Site status', 'status'),
        project && at('analytics', 'Analytics', 'analytics'),
        context.siteEditor !== null &&
          at(
            'site-editor',
            'Site editor',
            'edit',
            context.siteEditor.draft
              ? { text: 'Draft', note: 'saved', tone: 'quiet' }
              : undefined,
          ),
        project &&
          context.sharedFolder &&
          at('shared-folder', 'Shared folder', 'folder'),
      ],
    ],
    [
      'Your account',
      [
        at('services', 'Services', 'services'),
        context.plan && at('plan', 'Plan', 'plan'),
        context.payments && at('payments', 'Payments', 'payments'),
        context.openTasks !== null &&
          at(
            'connections',
            'Connections',
            'connections',
            count(context.openTasks, 'to do', 'quiet'),
          ),
        context.links && at('links', 'Links', 'links'),
        at('support', 'Support', 'support'),
      ],
    ],
  ]);
}

/** The four a client uses most, for the phone bar. Menu holds the rest. */
export const CLIENT_TABS = ['overview', 'messages', 'requests', 'book-time'];

export type AdminNavContext = {
  /** On the inbox page the sections are on another page. */
  page: 'home' | 'inbox';
  unread: number;
  openRequests: number;
  /** Plans show only once Stripe is set up. */
  plans: boolean;
  /** Whether anything has been uploaded yet. */
  files: boolean;
};

/** The inbox page, then every section of studio admin in page order. */
export function adminNav(context: AdminNavContext): PortalNavGroup[] {
  const at = (
    id: string,
    label: string,
    icon: PortalNavIcon,
    badge?: PortalNavItem['badge'],
  ): PortalNavItem => ({
    id,
    label,
    icon,
    href: context.page === 'home' ? `#${id}` : `${ADMIN_HOME}#${id}`,
    badge,
  });

  return groups([
    [
      null,
      [
        {
          id: 'inbox',
          label: 'Inbox and Drive',
          short: 'Inbox',
          icon: 'inbox',
          href: ADMIN_INBOX,
        },
      ],
    ],
    [
      'Day to day',
      [
        at(
          'messages',
          'Messages',
          'messages',
          count(context.unread, 'unread', 'new'),
        ),
        {
          ...at(
            'requests',
            'Change requests',
            'requests',
            count(context.openRequests, 'open', 'quiet'),
          ),
          short: 'Requests',
        },
        at('post-update', 'Post an update', 'updates'),
        at('share-files', 'Share files', 'send'),
        at('projects', 'Projects', 'projects'),
      ],
    ],
    [
      'Per client',
      [
        at('client-services', 'Services', 'services'),
        context.plans && at('plans', 'Plans and payments', 'plan'),
        at('client-boxes', 'Boxes and balances', 'payments'),
        at('client-links', 'Links and connections', 'links'),
        at('client-site', 'Site editor and AI apps', 'edit'),
        at('client-site-tools', 'Site tools', 'tools'),
      ],
    ],
    [
      'Set up',
      [
        at('attach-client', 'Attach a client', 'client'),
        at('new-project', 'Open a project', 'add'),
        context.files && at('recent-files', 'Recent files', 'files'),
      ],
    ],
  ]);
}

export const ADMIN_TABS = ['messages', 'requests', 'projects', 'inbox'];

/** The sections of the dashboard before a workspace is attached. */
export function setupNav(context: {
  /** False while a link request waits, or the workspace is paused. */
  forms: boolean;
  plan: boolean;
}): { id: string; label: string }[] {
  return [
    ...(context.forms
      ? [
          { id: 'existing-client', label: "I'm already a client" },
          { id: 'get-started', label: 'Set up a workspace' },
        ]
      : []),
    ...(context.plan ? [{ id: 'plan', label: 'Plan' }] : []),
    { id: 'services', label: 'Services' },
    { id: 'community', label: 'Community' },
  ];
}

/** The entries a phone bar shows, in the order given. */
export function tabItems(
  nav: PortalNavGroup[],
  ids: readonly string[],
): PortalNavItem[] {
  const items = nav.flatMap((group) => group.items);
  return ids.flatMap((id) => items.find((item) => item.id === id) ?? []);
}

export type SectionBox = { id: string; top: number; bottom: number };

/**
 * The section being read, from where each one sits in the window. `line` is
 * just under the top bar. Sections can sit side by side, so the one that
 * started last wins. Null above the first section.
 */
export function sectionInView(
  boxes: SectionBox[],
  line: number,
  atEnd: boolean,
): string | null {
  const started = atEnd ? boxes : boxes.filter((box) => box.top <= line);
  const reading = started.filter((box) => box.bottom > line);
  const from = reading.length > 0 ? reading : started;
  let current: SectionBox | null = null;
  for (const box of from) {
    if (!current || box.top > current.top) current = box;
  }
  return current?.id ?? null;
}
