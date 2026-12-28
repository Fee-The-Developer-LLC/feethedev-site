/**
 * Rules for two boxes King Fee can turn on for one client:
 *
 *   Links        their website and their social media and business profiles.
 *   Connections  their connectors, with steps for each AI app, and the tasks
 *                the studio assigns (the first are Google Workspace ones).
 *
 * Pure: rows and typed form text in, plain objects out. Keep this file free of
 * runtime imports: scripts/portal-connections.test.mjs loads it in Node.
 */
import type {
  PortalClientLinkRow,
  PortalClientTaskRow,
  PortalProjectRow,
} from '@/lib/db/types';

export const CONNECTION_LIMITS = {
  linkLabel: 60,
  url: 500,
  taskTitle: 120,
  taskDetails: 500,
  /** The most links, and the most tasks, one client can have showing. */
  links: 30,
  tasks: 40,
} as const;

export type LinkGroupId = 'site' | 'social' | 'other';

export const LINK_GROUPS: readonly { id: LinkGroupId; label: string }[] = [
  { id: 'site', label: 'Website' },
  { id: 'social', label: 'Social and business profiles' },
  { id: 'other', label: 'More links' },
];

/** What a link can be. The order here is the order a client sees. */
export const LINK_KINDS = [
  { id: 'website', label: 'Website', group: 'site' },
  { id: 'instagram', label: 'Instagram', group: 'social' },
  { id: 'facebook', label: 'Facebook', group: 'social' },
  { id: 'tiktok', label: 'TikTok', group: 'social' },
  { id: 'youtube', label: 'YouTube', group: 'social' },
  { id: 'linkedin', label: 'LinkedIn', group: 'social' },
  { id: 'x', label: 'X', group: 'social' },
  { id: 'threads', label: 'Threads', group: 'social' },
  { id: 'pinterest', label: 'Pinterest', group: 'social' },
  { id: 'google-business', label: 'Google Business Profile', group: 'social' },
  { id: 'yelp', label: 'Yelp', group: 'social' },
  { id: 'other', label: 'Other', group: 'other' },
] as const satisfies readonly {
  id: string;
  label: string;
  group: LinkGroupId;
}[];
export type LinkKindId = (typeof LINK_KINDS)[number]['id'];

/** What a task is about. Open tasks are grouped under these headings. */
export const TASK_TOPICS = [
  { id: 'google-workspace', label: 'Google Workspace' },
  { id: 'ai-apps', label: 'AI apps' },
  { id: 'social', label: 'Social media' },
  { id: 'website', label: 'Website' },
  { id: 'other', label: 'Other' },
] as const;
export type TaskTopicId = (typeof TASK_TOPICS)[number]['id'];

/** The lead admin of the Google Workspace account that clients are users in. */
export const WORKSPACE_ADMIN = 'ceo@feethedeveloper.com';

/**
 * Ready-made Google Workspace tasks. None is assigned until King Fee ticks it
 * for a client. Each link is Google's own address for that app.
 */
export const WORKSPACE_TASKS = [
  {
    key: 'gw-sign-in',
    title: 'Sign in to your Google Workspace account',
    details: `Use the business address Fee The Developer set up for you, not a personal Gmail address.
Your Google Workspace administrator is Fee The Developer: ${WORKSPACE_ADMIN}. If you cannot sign in, write to that address. Never send anyone your password.`,
    link: 'https://accounts.google.com/',
  },
  {
    key: 'gw-gmail',
    title: 'Open your business email in Gmail',
    details: 'Sign in with your business address and check that mail arrives.',
    link: 'https://mail.google.com/',
  },
  {
    key: 'gw-calendar',
    title: 'Open Google Calendar',
    details: 'Sign in with your business address.',
    link: 'https://calendar.google.com/',
  },
  {
    key: 'gw-drive',
    title: 'Open your shared drive',
    details:
      'Sign in with your business address and check you can see your shared drive.',
    link: 'https://drive.google.com/drive/shared-drives',
  },
  {
    key: 'gw-chat',
    title: 'Open Google Chat',
    details: 'Sign in with your business address.',
    link: 'https://chat.google.com/',
  },
  {
    key: 'gw-tasks',
    title: 'Open Google Tasks',
    details: 'Sign in with your business address.',
    link: 'https://tasks.google.com/',
  },
] as const;
export type WorkspaceTaskKey = (typeof WORKSPACE_TASKS)[number]['key'];

export const workspaceTask = (key: string) =>
  WORKSPACE_TASKS.find((task) => task.key === key);

type Parsed<T> = { ok: true; value: T } | { ok: false; message: string };
const refuse = (message: string): Parsed<never> => ({ ok: false, message });

/**
 * A link a client can be sent to: https, a real host, and no sign-in details
 * in it. Returns the address as the browser will read it.
 */
export function parseLink(raw: string): Parsed<string> {
  const value = raw.trim();
  if (!value) return refuse('Add the link.');
  if (value.length > CONNECTION_LIMITS.url) {
    return refuse(
      `Keep the link to ${CONNECTION_LIMITS.url} characters or fewer.`,
    );
  }
  if (!/^https:\/\//i.test(value)) {
    return refuse('The link has to start with https://.');
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return refuse('That link is not a web address.');
  }
  if (url.protocol !== 'https:' || !url.hostname.includes('.')) {
    return refuse('That link is not a web address.');
  }
  if (url.username || url.password) {
    return refuse('Take the sign-in name and password out of the link.');
  }
  if (url.href.length > CONNECTION_LIMITS.url) {
    return refuse(
      `Keep the link to ${CONNECTION_LIMITS.url} characters or fewer.`,
    );
  }
  return { ok: true, value: url.href };
}

export type LinkInput = { kind: LinkKindId; label: string | null; url: string };

/** The admin "Add a link" form. Over a limit is refused, not cut. */
export function parseLinkInput(raw: {
  kind: string;
  label: string;
  url: string;
}): Parsed<LinkInput> {
  const kind = LINK_KINDS.find((item) => item.id === raw.kind);
  if (!kind) return refuse('Pick what kind of link this is.');
  const label = raw.label.trim();
  if (label.length > CONNECTION_LIMITS.linkLabel) {
    return refuse(
      `Keep the name to ${CONNECTION_LIMITS.linkLabel} characters or fewer.`,
    );
  }
  const url = parseLink(raw.url);
  if (!url.ok) return url;
  return {
    ok: true,
    value: { kind: kind.id, label: label || null, url: url.value },
  };
}

export type TaskInput = {
  topic: TaskTopicId;
  title: string;
  details: string | null;
  link: string | null;
};

/** The admin "Add a task" form. Over a limit is refused, not cut. */
export function parseTaskInput(raw: {
  topic: string;
  title: string;
  details: string;
  link: string;
}): Parsed<TaskInput> {
  const topic = TASK_TOPICS.find((item) => item.id === raw.topic);
  if (!topic) return refuse('Pick what the task is about.');
  const title = raw.title.trim();
  // Counted as the database counts it: an emoji is one character, not two.
  if ([...title].length < 3) return refuse('Say what the client needs to do.');
  if (title.length > CONNECTION_LIMITS.taskTitle) {
    return refuse(
      `Keep the task to ${CONNECTION_LIMITS.taskTitle} characters or fewer. Put the rest in the details.`,
    );
  }
  const details = raw.details.trim();
  if (details.length > CONNECTION_LIMITS.taskDetails) {
    return refuse(
      `Keep the details to ${CONNECTION_LIMITS.taskDetails} characters or fewer.`,
    );
  }
  let link: string | null = null;
  if (raw.link.trim()) {
    const parsed = parseLink(raw.link);
    if (!parsed.ok) return parsed;
    link = parsed.value;
  }
  return {
    ok: true,
    value: { topic: topic.id, title, details: details || null, link },
  };
}

/** "instagram.com/name": a link without its scheme, www, query or last slash. */
export function shownLink(url: string): string {
  return url
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/[?#].*$/, '')
    .replace(/\/+$/, '');
}

export type LinkItem = {
  id: string;
  kind: LinkKindId;
  /** The name on the button: the studio's name for it, or the kind. */
  name: string;
  url: string;
  /** The address as text, so the client can see where it goes. */
  shown: string;
};

export type LinksView = {
  groups: { id: LinkGroupId; label: string; items: LinkItem[] }[];
  count: number;
};

/**
 * One page, however its address was typed: no scheme, www or last slash. The
 * query and the part after # stay, since they can lead to a different page.
 */
function pageKey(address: string): string | null {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return null;
  }
  return (
    url.hostname.replace(/^www\./, '') +
    url.pathname.replace(/\/+$/, '') +
    url.search +
    url.hash
  );
}

/**
 * The Links box: the client's site first, then the links the studio added
 * that were not removed. A site shows once however many projects were done on
 * it, and a site address that breaks the link rules is left out. An added
 * website link to a page already listed is not shown twice.
 */
export function linksView(
  rows: PortalClientLinkRow[],
  projects: Pick<PortalProjectRow, 'id' | 'name' | 'site_url'>[],
): LinksView {
  const sites = new Map<string, { id: string; project: string; url: string }>();
  for (const project of projects) {
    const link = parseLink(project.site_url ?? '');
    if (!link.ok) continue;
    const key = pageKey(link.value);
    if (!key || sites.has(key)) continue;
    sites.set(key, {
      id: `site-${project.id}`,
      project: project.name,
      url: link.value,
    });
  }
  const items: LinkItem[] = [...sites.values()].map((site) => ({
    id: site.id,
    kind: 'website',
    name: sites.size > 1 ? site.project : 'Website',
    url: site.url,
    shown: shownLink(site.url),
  }));

  const order = (kind: string) => {
    const at = LINK_KINDS.findIndex((item) => item.id === kind);
    return at === -1 ? LINK_KINDS.length : at;
  };
  const added = rows
    .filter((row) => !row.removed_at)
    .sort(
      (a, b) =>
        order(a.kind) - order(b.kind) ||
        a.created_at.localeCompare(b.created_at),
    );
  for (const row of added) {
    const kind = LINK_KINDS.find((item) => item.id === row.kind);
    if (kind?.id === 'website' && sites.has(pageKey(row.url) ?? '')) continue;
    items.push({
      id: row.id,
      // A kind that is no longer on the list still shows, under More links.
      kind: kind?.id ?? 'other',
      name: row.label ?? kind?.label ?? 'Link',
      url: row.url,
      shown: shownLink(row.url),
    });
  }

  const groupOf = (kind: LinkKindId) =>
    LINK_KINDS.find((item) => item.id === kind)?.group ?? 'other';
  const groups = LINK_GROUPS.map((group) => ({
    ...group,
    items: items.filter((item) => groupOf(item.kind) === group.id),
  })).filter((group) => group.items.length > 0);
  return { groups, count: items.length };
}

export type TaskItem = {
  id: string;
  topic: TaskTopicId;
  /** The ready-made task it came from, which has its own steps. */
  preset: string | null;
  title: string;
  details: string | null;
  link: string | null;
  /** When it was marked done, as stored. Null while it is still to do. */
  doneAt: string | null;
  doneBy: 'client' | 'studio' | null;
};

export type TasksView = {
  /** Still to do, under their topic, in the order they were assigned. */
  groups: { id: TaskTopicId; label: string; items: TaskItem[] }[];
  /** Done, newest first. */
  done: TaskItem[];
  total: number;
  doneCount: number;
};

/** A client's tasks that were not removed, split into to do and done. */
export function tasksView(rows: PortalClientTaskRow[]): TasksView {
  const items: TaskItem[] = rows
    .filter((row) => !row.removed_at)
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .map((row) => ({
      id: row.id,
      topic: TASK_TOPICS.find((topic) => topic.id === row.topic)?.id ?? 'other',
      preset: row.preset,
      title: row.title,
      details: row.details,
      link: row.link_url,
      doneAt: row.done_at,
      doneBy: row.done_at ? (row.done_by ?? 'studio') : null,
    }));
  const open = items.filter((item) => !item.doneAt);
  const done = items
    .filter((item) => item.doneAt)
    .sort((a, b) => (b.doneAt as string).localeCompare(a.doneAt as string));
  return {
    groups: TASK_TOPICS.map((topic) => ({
      id: topic.id,
      label: topic.label,
      items: open.filter((item) => item.topic === topic.id),
    })).filter((group) => group.items.length > 0),
    done,
    total: items.length,
    doneCount: done.length,
  };
}
