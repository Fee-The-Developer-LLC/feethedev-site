import 'server-only';

import { currentUser } from '@clerk/nextjs/server';

import { getDb, nowIso, placeholders } from '@/lib/db';
import type {
  PortalChangeRequestRow,
  PortalClientAppRow,
  PortalClientBalanceRow,
  PortalClientBoxRow,
  PortalClientLinkRow,
  PortalClientPaymentRow,
  PortalClientRow,
  PortalClientServiceRow,
  PortalClientSiteRow,
  PortalClientTaskRow,
  PortalFileRow,
  PortalMessageRow,
  PortalProjectRow,
  PortalSiteChangeRow,
  PortalUpdateRow,
} from '@/lib/db/types';

/**
 * Studio accounts that can manage every client. Set PORTAL_ADMIN_EMAILS as a
 * comma-separated list to override. Only verified Clerk emails count.
 */
const adminEmails = new Set(
  (
    process.env.PORTAL_ADMIN_EMAILS ??
    'ceo@feethedeveloper.com,feebeatz215@gmail.com'
  )
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean),
);

export type PortalViewer = {
  userId: string;
  firstName: string | null;
  verifiedEmails: string[];
  isAdmin: boolean;
  client: PortalClientRow | null;
  /** True when `client` is null because the lookup failed, not for lack of one. */
  clientLookupFailed: boolean;
  /**
   * Their record when the studio switched it off. It opens nothing but billing,
   * so they can still see and cancel what they pay for.
   */
  switchedOffClientId: string | null;
  /** True when their emails match more than one record like the one used. */
  severalClients: boolean;
};

export type PortalFileView = PortalFileRow & { downloadUrl: string | null };

export type ClientWorkspace = {
  projects: PortalProjectRow[];
  updates: PortalUpdateRow[];
  requests: PortalChangeRequestRow[];
  files: PortalFileView[];
};

/**
 * Resolves the signed-in Clerk user to a portal client by verified email.
 * Returns null when nobody is signed in. `client` is null when the account is
 * not attached to a client record (or the database is not configured).
 */
export async function getPortalViewer(): Promise<PortalViewer | null> {
  const user = await currentUser();
  if (!user) return null;

  // The primary address first: receipts go to it.
  const verifiedEmails = [...user.emailAddresses]
    .sort(
      (a, b) =>
        Number(b.id === user.primaryEmailAddressId) -
        Number(a.id === user.primaryEmailAddressId),
    )
    .filter((address) => address.verification?.status === 'verified')
    .map((address) => address.emailAddress.trim().toLowerCase());

  const viewer: PortalViewer = {
    userId: user.id,
    firstName: user.firstName,
    verifiedEmails,
    isAdmin: verifiedEmails.some((email) => adminEmails.has(email)),
    client: null,
    clientLookupFailed: false,
    switchedOffClientId: null,
    severalClients: false,
  };

  if (verifiedEmails.length === 0) return viewer;
  const db = getDb();
  if (!db) return { ...viewer, clientLookupFailed: true };

  let rows: (Omit<PortalClientRow, 'active'> & { active: number })[];
  try {
    ({ results: rows } = await db
      .prepare(
        `select * from portal_clients
         where email in (${placeholders(verifiedEmails.length)})
         order by active desc, email limit 2`,
      )
      .bind(...verifiedEmails)
      .all());
  } catch (error) {
    console.error('[portal] client lookup failed', error);
    return { ...viewer, clientLookupFailed: true };
  }
  const [row, second] = rows;
  if (!row) return viewer;
  viewer.severalClients = second?.active === row.active;
  if (row.active !== 1) {
    viewer.switchedOffClientId = row.id;
    return viewer;
  }

  // Record which Clerk account claimed the record, for the audit trail.
  if (row.clerk_user_id !== user.id) {
    await db
      .prepare(
        'update portal_clients set clerk_user_id = ?, updated_at = ? where id = ?',
      )
      .bind(user.id, nowIso(), row.id)
      .run();
  }

  viewer.client = { ...row, active: row.active === 1, clerk_user_id: user.id };
  return viewer;
}

/** Files are served through the authorized route, never a public URL. */
function withDownloadUrls(files: PortalFileRow[]): PortalFileView[] {
  return files.map((file) => ({
    ...file,
    downloadUrl: `/api/portal/files/${file.id}`,
  }));
}

export async function loadClientWorkspace(
  clientId: string,
): Promise<ClientWorkspace | null> {
  const db = getDb();
  if (!db) return null;

  try {
    const projects = (
      await db
        .prepare(
          'select * from portal_projects where client_id = ? order by created_at asc',
        )
        .bind(clientId)
        .all<PortalProjectRow>()
    ).results;

    if (projects.length === 0) {
      return { projects: [], updates: [], requests: [], files: [] };
    }

    const ids = projects.map((project) => project.id);
    const [updates, requests, files] = await Promise.all([
      db
        .prepare(
          `select * from portal_updates
           where project_id in (${placeholders(ids.length)})
           order by created_at desc limit 50`,
        )
        .bind(...ids)
        .all<PortalUpdateRow>(),
      db
        .prepare(
          `select * from portal_change_requests
           where client_id = ? order by created_at desc limit 100`,
        )
        .bind(clientId)
        .all<PortalChangeRequestRow>(),
      db
        .prepare(
          `select * from portal_files
           where client_id = ? order by created_at desc limit 100`,
        )
        .bind(clientId)
        .all<PortalFileRow>(),
    ]);

    return {
      projects,
      updates: updates.results,
      requests: requests.results,
      files: withDownloadUrls(files.results),
    };
  } catch (error) {
    console.error('[portal] workspace load failed', error);
    return null;
  }
}

export type AdminOverview = {
  clients: PortalClientRow[];
  projects: PortalProjectRow[];
  requests: PortalChangeRequestRow[];
  files: PortalFileView[];
};

export async function loadAdminOverview(): Promise<AdminOverview | null> {
  const db = getDb();
  if (!db) return null;

  try {
    const [clients, projects, requests, files] = await Promise.all([
      db
        .prepare('select * from portal_clients order by created_at')
        .all<Omit<PortalClientRow, 'active'> & { active: number }>(),
      db
        .prepare('select * from portal_projects order by created_at')
        .all<PortalProjectRow>(),
      db
        .prepare(
          'select * from portal_change_requests order by created_at desc limit 200',
        )
        .all<PortalChangeRequestRow>(),
      db
        .prepare(
          'select * from portal_files order by created_at desc limit 100',
        )
        .all<PortalFileRow>(),
    ]);

    return {
      clients: clients.results.map((c) => ({ ...c, active: c.active === 1 })),
      projects: projects.results,
      requests: requests.results,
      files: withDownloadUrls(files.results),
    };
  } catch (error) {
    console.error('[portal] admin load failed', error);
    return null;
  }
}

/**
 * One client's services, oldest first, scoped by the client id from the Clerk
 * session. Null when they could not be read (for example, before migration
 * 0006), so the dashboard can still load without claiming the client has none.
 */
export async function loadClientServices(
  clientId: string,
): Promise<PortalClientServiceRow[] | null> {
  const db = getDb();
  if (!db) return null;

  try {
    const { results } = await db
      .prepare(
        `select * from portal_client_services
         where client_id = ? order by created_at, id`,
      )
      .bind(clientId)
      .all<PortalClientServiceRow>();
    return results;
  } catch (error) {
    console.error('[portal] services load failed', error);
    return null;
  }
}

/** Every client's services, for the studio. Null when they cannot be read. */
export async function loadAdminServices(): Promise<
  PortalClientServiceRow[] | null
> {
  const db = getDb();
  if (!db) return null;

  try {
    const { results } = await db
      .prepare('select * from portal_client_services order by created_at, id')
      .all<PortalClientServiceRow>();
    return results;
  } catch (error) {
    console.error('[portal] admin services load failed', error);
    return null;
  }
}

/** True for the error D1 gives before a migration has been applied. */
const tableMissing = (error: unknown) =>
  String(error).includes('no such table');

export type ClientBalance = {
  balance: PortalClientBalanceRow;
  payments: PortalClientPaymentRow[];
  /** Whether the studio turned the payment meter on for this client. */
  shown: boolean;
};

/**
 * One client's balance, its payments and whether the meter is switched on,
 * scoped by the client id from the Clerk session. Null when the client has no
 * balance or it could not be read (for example, before migration 0008): the
 * dashboard then shows no meter instead of a wrong one.
 */
export async function loadClientBalance(
  clientId: string,
): Promise<ClientBalance | null> {
  const db = getDb();
  if (!db) return null;

  try {
    const balance = await db
      .prepare('select * from portal_client_balances where client_id = ?')
      .bind(clientId)
      .first<PortalClientBalanceRow>();
    if (!balance) return null;

    const [payments, box] = await Promise.all([
      db
        .prepare(
          `select * from portal_client_payments
           where client_id = ? order by paid_on desc, created_at desc`,
        )
        .bind(clientId)
        .all<PortalClientPaymentRow>(),
      db
        .prepare(
          `select box from portal_client_boxes
           where client_id = ? and box = 'payments'`,
        )
        .bind(clientId)
        .first(),
    ]);
    return { balance, payments: payments.results, shown: Boolean(box) };
  } catch (error) {
    if (!tableMissing(error)) {
      console.error('[portal] balance load failed', error);
    }
    return null;
  }
}

export type AdminBalances = {
  balances: PortalClientBalanceRow[];
  payments: PortalClientPaymentRow[];
  boxes: PortalClientBoxRow[];
};

/**
 * Every client's balance, payments (removed ones included) and box switches,
 * for studio admins. Null when they could not be read (before migration 0008).
 */
export async function loadAdminBalances(): Promise<AdminBalances | null> {
  const db = getDb();
  if (!db) return null;

  try {
    const [balances, payments, boxes] = await Promise.all([
      db
        .prepare(
          'select * from portal_client_balances order by created_at, client_id',
        )
        .all<PortalClientBalanceRow>(),
      db
        .prepare(
          `select * from portal_client_payments
           order by paid_on desc, created_at desc`,
        )
        .all<PortalClientPaymentRow>(),
      db.prepare('select * from portal_client_boxes').all<PortalClientBoxRow>(),
    ]);
    return {
      balances: balances.results,
      payments: payments.results,
      boxes: boxes.results,
    };
  } catch (error) {
    if (!tableMissing(error)) {
      console.error('[portal] admin balances load failed', error);
    }
    return null;
  }
}

export type ClientExtras = {
  /** Ids of the boxes the studio turned on for this client. */
  boxes: string[];
  links: PortalClientLinkRow[];
  tasks: PortalClientTaskRow[];
};

/**
 * One client's box switches with their links and tasks that were not removed,
 * scoped by the client id from the Clerk session. Null when they could not be
 * read (for example, before migration 0009): the dashboard then shows neither
 * the Links box nor the Connections box.
 */
export async function loadClientExtras(
  clientId: string,
): Promise<ClientExtras | null> {
  const db = getDb();
  if (!db) return null;

  try {
    const [boxes, links, tasks] = await Promise.all([
      db
        .prepare('select box from portal_client_boxes where client_id = ?')
        .bind(clientId)
        .all<{ box: string }>(),
      db
        .prepare(
          `select * from portal_client_links
           where client_id = ? and removed_at is null
           order by created_at, id`,
        )
        .bind(clientId)
        .all<PortalClientLinkRow>(),
      db
        .prepare(
          `select * from portal_client_tasks
           where client_id = ? and removed_at is null
           order by created_at, id`,
        )
        .bind(clientId)
        .all<PortalClientTaskRow>(),
    ]);
    return {
      boxes: boxes.results.map((row) => row.box),
      links: links.results,
      tasks: tasks.results,
    };
  } catch (error) {
    if (!tableMissing(error)) {
      console.error('[portal] links and tasks load failed', error);
    }
    return null;
  }
}

export type AdminConnections = {
  boxes: PortalClientBoxRow[];
  links: PortalClientLinkRow[];
  tasks: PortalClientTaskRow[];
};

/**
 * Every client's box switches, links and tasks that were not removed, for
 * studio admins. Null when they could not be read (before migration 0009).
 */
export async function loadAdminConnections(): Promise<AdminConnections | null> {
  const db = getDb();
  if (!db) return null;

  try {
    const [boxes, links, tasks] = await Promise.all([
      db.prepare('select * from portal_client_boxes').all<PortalClientBoxRow>(),
      db
        .prepare(
          `select * from portal_client_links
           where removed_at is null order by created_at, id`,
        )
        .all<PortalClientLinkRow>(),
      db
        .prepare(
          `select * from portal_client_tasks
           where removed_at is null order by created_at, id`,
        )
        .all<PortalClientTaskRow>(),
    ]);
    return {
      boxes: boxes.results,
      links: links.results,
      tasks: tasks.results,
    };
  } catch (error) {
    if (!tableMissing(error)) {
      console.error('[portal] admin links and tasks load failed', error);
    }
    return null;
  }
}

export type ClientSiteEditor = {
  /** Null until the studio set the client's site up. */
  site: PortalClientSiteRow | null;
  /** Their latest changes, newest first. */
  changes: PortalSiteChangeRow[];
  /** Ids of the AI apps the client uses. */
  apps: string[];
};

/**
 * One client's site settings, latest site changes and AI apps, scoped by the
 * client id from the Clerk session. Null when they could not be read (for
 * example, before migration 0010): the dashboard then shows no Site editor.
 */
export async function loadClientSiteEditor(
  clientId: string,
): Promise<ClientSiteEditor | null> {
  const db = getDb();
  if (!db) return null;

  try {
    const [site, changes, apps] = await Promise.all([
      db
        .prepare('select * from portal_client_sites where client_id = ?')
        .bind(clientId)
        .first<PortalClientSiteRow>(),
      db
        .prepare(
          `select * from portal_site_changes
           where client_id = ? order by created_at desc limit 12`,
        )
        .bind(clientId)
        .all<PortalSiteChangeRow>(),
      db
        .prepare('select app from portal_client_apps where client_id = ?')
        .bind(clientId)
        .all<{ app: string }>(),
    ]);
    return {
      site,
      changes: changes.results,
      apps: apps.results.map((row) => row.app),
    };
  } catch (error) {
    if (!tableMissing(error)) {
      console.error('[portal] site editor load failed', error);
    }
    return null;
  }
}

export type AdminSiteEditor = {
  sites: PortalClientSiteRow[];
  /** The latest changes of every client, newest first. */
  changes: PortalSiteChangeRow[];
  apps: PortalClientAppRow[];
  /** Clients whose Site editor box is on. */
  shown: string[];
};

/**
 * Every client's site settings, site changes and AI apps, for studio admins.
 * Null when they could not be read (before migration 0010).
 */
export async function loadAdminSiteEditor(): Promise<AdminSiteEditor | null> {
  const db = getDb();
  if (!db) return null;

  try {
    const [sites, changes, apps, shown] = await Promise.all([
      db
        .prepare('select * from portal_client_sites')
        .all<PortalClientSiteRow>(),
      db
        .prepare(
          'select * from portal_site_changes order by created_at desc limit 200',
        )
        .all<PortalSiteChangeRow>(),
      db.prepare('select * from portal_client_apps').all<PortalClientAppRow>(),
      db
        .prepare(
          "select client_id from portal_client_boxes where box = 'site-editor'",
        )
        .all<{ client_id: string }>(),
    ]);
    return {
      sites: sites.results,
      changes: changes.results,
      apps: apps.results,
      shown: shown.results.map((row) => row.client_id),
    };
  } catch (error) {
    if (!tableMissing(error)) {
      console.error('[portal] admin site editor load failed', error);
    }
    return null;
  }
}

/**
 * A conversation, newest message first (the UI reverses it). `ready` is false
 * when the messages table is not there yet (migration 0003 not applied), so
 * the rest of the portal keeps working and the panel says messaging is off.
 */
export type PortalThread = {
  ready: boolean;
  messages: PortalMessageRow[];
};

const threadOff: PortalThread = { ready: false, messages: [] };

/** One client's messages, scoped by the client id from the Clerk session. */
export async function loadClientMessages(
  clientId: string,
): Promise<PortalThread> {
  const db = getDb();
  if (!db) return threadOff;

  try {
    const { results } = await db
      .prepare(
        `select * from portal_messages
         where client_id = ? order by created_at desc limit 200`,
      )
      .bind(clientId)
      .all<PortalMessageRow>();
    return { ready: true, messages: results };
  } catch (error) {
    console.error('[portal] messages load failed', error);
    return threadOff;
  }
}

/** Every client's recent messages, for the studio inbox. */
export async function loadAdminMessages(): Promise<PortalThread> {
  const db = getDb();
  if (!db) return threadOff;

  try {
    const { results } = await db
      .prepare(
        'select * from portal_messages order by created_at desc limit 1000',
      )
      .all<PortalMessageRow>();
    return { ready: true, messages: results };
  } catch (error) {
    console.error('[portal] admin messages load failed', error);
    return threadOff;
  }
}

/** Marks one side's unread messages to the other side as read. */
export async function markMessagesRead(
  clientId: string,
  author: 'client' | 'studio',
): Promise<void> {
  const db = getDb();
  if (!db) return;

  try {
    await db
      .prepare(
        `update portal_messages set read_at = ?
         where client_id = ? and author = ? and read_at is null`,
      )
      .bind(nowIso(), clientId, author)
      .run();
  } catch (error) {
    console.error('[portal] mark read failed', error);
  }
}
