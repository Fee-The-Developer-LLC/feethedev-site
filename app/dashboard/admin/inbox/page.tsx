import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';

import { AdminShell } from '@/components/portal/AdminShell';
import { PortalForm, fieldClass } from '@/components/portal/PortalForm';
import { getBillingDeps } from '@/lib/portal/billing-deps';
import {
  INBOX_KINDS,
  INBOX_KIND_LABELS,
  loadInbox,
  type InboxItem,
  type InboxKind,
} from '@/lib/portal/inbox';
import { adminNav } from '@/lib/portal/nav';
import { getPortalViewer } from '@/lib/portal/server';

import { syncDriveNow, updateIntakeStatus } from './actions';

export const metadata: Metadata = {
  title: 'Studio Inbox',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

const panel = 'rounded-3xl border border-white/10 bg-white/[0.04] p-6';
const INTAKE_STATUSES = [
  'received',
  'acknowledged',
  'qualified',
  'scheduled',
  'closed',
  'spam',
];

const hasClerkKeys = Boolean(
  process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY,
);

const DRIVE_LABEL: Record<InboxItem['drive'], string> = {
  synced: 'In Drive',
  pending: 'Not in Drive yet',
  failed: 'Drive copy failed',
  skipped: 'Skipped',
};

const DRIVE_TONE: Record<InboxItem['drive'], string> = {
  synced: 'text-emerald-300',
  pending: 'text-slate-400',
  failed: 'text-red-300',
  skipped: 'text-amber-300',
};

export default async function AdminInboxPage({
  searchParams,
}: {
  searchParams: Promise<{ kind?: string }>;
}) {
  if (!hasClerkKeys) notFound();
  const viewer = await getPortalViewer();
  if (!viewer) redirect('/sign-in?redirect_url=/dashboard/admin/inbox');
  if (!viewer.isAdmin) notFound();

  const { kind: rawKind } = await searchParams;
  const kind = INBOX_KINDS.includes(rawKind as InboxKind)
    ? (rawKind as InboxKind)
    : null;
  const inbox = await loadInbox(kind);

  const nav = adminNav({
    page: 'inbox',
    unread: inbox?.counts.message ?? 0,
    openRequests: inbox?.counts.request ?? 0,
    plans: getBillingDeps() !== null,
    files: (inbox?.counts.file ?? 0) > 0,
  });

  if (!inbox) {
    return (
      <AdminShell page="inbox" nav={nav}>
        <main id="main-content" className="shell flex-1 py-16">
          <h1 className="text-3xl font-semibold text-white">Studio inbox</h1>
          <p className="mt-4 text-slate-300">
            The client portal database is not reachable. Check the D1 `DB`
            binding.
          </p>
        </main>
      </AdminShell>
    );
  }

  const content = (
    <main id="main-content" className="flex-1">
      <section className="border-b border-white/10">
        <div className="shell flex flex-wrap items-end justify-between gap-4 py-10">
          <div>
            <p className="text-xs uppercase tracking-[0.22em] text-redglow">
              Studio admin
            </p>
            <h1 className="mt-3 text-4xl font-semibold text-white">
              Everything clients send
            </h1>
            <p className="mt-3 max-w-2xl text-slate-300">
              Intakes, change requests, messages and files in one feed. Each
              record is copied into the client&apos;s own Google Drive folder.
            </p>
          </div>
        </div>
      </section>

      <div className="shell space-y-6 py-8">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {INBOX_KINDS.map((k) => (
            <Link
              key={k}
              href={
                kind === k
                  ? '/dashboard/admin/inbox'
                  : `/dashboard/admin/inbox?kind=${k}`
              }
              className={`${panel} block hover:border-white/30 ${kind === k ? 'border-cyan/60' : ''}`}
            >
              <p className="text-3xl font-semibold text-white">
                {inbox.counts[k]}
              </p>
              <p className="mt-1 text-sm text-slate-300">
                {INBOX_KIND_LABELS[k]}
                <span className="text-slate-500">
                  {k === 'intake' && ' to review'}
                  {k === 'request' && ' open'}
                  {k === 'message' && ' unread'}
                  {k === 'file' && ' from clients'}
                </span>
              </p>
            </Link>
          ))}
        </div>

        <section className={panel}>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-white">Google Drive</h2>
              <p className="mt-1 text-sm text-slate-300">
                {inbox.drive.configured
                  ? `${inbox.drive.pending} waiting, ${inbox.drive.failed} failed, ${inbox.drive.skipped} skipped in this view.`
                  : 'Not connected. Records stay in the portal until the Google credentials are set on the Worker.'}
              </p>
            </div>
            <PortalForm
              action={syncDriveNow}
              submitLabel="Sync to Drive now"
              busyLabel="Copying…"
              compact
              resetOnSuccess={false}
            >
              <span className="sr-only">
                Copy new records into client Drive folders
              </span>
            </PortalForm>
          </div>
        </section>

        <section className={panel}>
          <h2 className="text-lg font-semibold text-white">
            {kind ? INBOX_KIND_LABELS[kind] : 'Latest activity'}
          </h2>
          {inbox.items.length === 0 ? (
            <p className="mt-4 text-sm text-slate-400">Nothing here yet.</p>
          ) : (
            <ul className="mt-4 divide-y divide-white/10">
              {inbox.items.map((item) => (
                <li key={`${item.kind}-${item.id}`} className="py-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-semibold text-white">
                      <span className="mr-2 text-xs uppercase tracking-[0.18em] text-slate-400">
                        {INBOX_KIND_LABELS[item.kind]}
                      </span>
                      {item.title}
                    </p>
                    <p className="text-xs text-slate-400">
                      {item.createdAt.slice(0, 16).replace('T', ' ')}
                    </p>
                  </div>
                  <p className="mt-1 text-sm text-slate-300">
                    {item.who}
                    {item.project ? ` · ${item.project}` : ''} · {item.status}
                  </p>
                  {item.summary && (
                    <p className="mt-2 text-sm text-slate-400">
                      {item.summary}
                    </p>
                  )}
                  <div className="mt-2 flex flex-wrap items-center gap-4">
                    <p
                      className={`text-xs font-semibold ${DRIVE_TONE[item.drive]}`}
                      title={item.driveError ?? undefined}
                    >
                      {DRIVE_LABEL[item.drive]}
                    </p>
                    {item.kind === 'intake' && (
                      <PortalForm
                        action={updateIntakeStatus}
                        submitLabel="Save"
                        busyLabel="Saving…"
                        compact
                        resetOnSuccess={false}
                      >
                        <input type="hidden" name="id" value={item.id} />
                        <select
                          name="status"
                          defaultValue={item.status}
                          className={fieldClass}
                          aria-label="Intake status"
                        >
                          {INTAKE_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </PortalForm>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );

  return (
    <AdminShell page="inbox" nav={nav}>
      {content}
    </AdminShell>
  );
}
