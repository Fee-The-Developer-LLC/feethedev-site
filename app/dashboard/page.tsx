import { UserButton } from '@clerk/nextjs';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { BookingModal } from '@/components/BookingModal';
import { BookingCalendar } from '@/components/portal/BookingCalendar';
import {
  ArrowIcon,
  ClientWorkspaceView,
} from '@/components/portal/ClientWorkspaceView';
import { PlanPanel } from '@/components/portal/PlanPanel';
import { ServicesSection } from '@/components/portal/ServicesSection';
import type { PortalClientServiceRow, PortalProjectRow } from '@/lib/db/types';
import { loadDashboardPlan } from '@/lib/portal/billing-deps';
import {
  getPortalViewer,
  loadClientMessages,
  loadClientServices,
  loadClientWorkspace,
  markMessagesRead,
  type ClientWorkspace,
  type PortalThread,
} from '@/lib/portal/server';
import { servicesView } from '@/lib/portal/service-view';
import { loadProjectInsights } from '@/lib/portal/site-insights';
import { siteConfig } from '@/lib/site-config';

export const metadata: Metadata = {
  title: 'Client Dashboard',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

const hasClerkKeys = Boolean(
  process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY,
);

const panelClass =
  'rounded-xl border border-white/[0.08] bg-card/85 p-6 backdrop-blur-md';

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!hasClerkKeys) notFound();

  const viewer = await getPortalViewer();
  if (!viewer) redirect('/sign-in?redirect_url=/dashboard');

  const { billing, view } = await searchParams;
  const returned = typeof billing === 'string' ? billing : undefined;

  // An account with no client record starts from the automatic cards. When the
  // client record or its workspace cannot be read, nothing is offered.
  let serviceRows: PortalClientServiceRow[] | null = viewer.clientLookupFailed
    ? null
    : [];
  let projects: PortalProjectRow[] | null = [];
  let workspace: ClientWorkspace | null = null;
  let thread: PortalThread | null = null;

  if (viewer.client) {
    const clientId = viewer.client.id;
    [workspace, thread, serviceRows] = await Promise.all([
      loadClientWorkspace(clientId),
      loadClientMessages(clientId),
      loadClientServices(clientId),
    ]);
    projects = workspace?.projects ?? null;
  }

  const [paid, insights] = await Promise.all([
    loadDashboardPlan(viewer, { services: serviceRows, projects }, returned),
    workspace ? loadProjectInsights(workspace.projects) : {},
  ]);
  const services = servicesView(serviceRows, projects, paid);
  const plan = paid?.plan ?? null;

  if (viewer.client && workspace && thread) {
    // The rows above keep their unread state, so this visit still shows the
    // studio's new messages as new; the next visit will not.
    if (thread.messages.some((m) => m.author === 'studio' && !m.read_at)) {
      await markMessagesRead(viewer.client.id, 'studio');
    }
    return (
      <ClientWorkspaceView
        client={viewer.client}
        firstName={viewer.firstName}
        workspace={workspace}
        insights={insights}
        services={services}
        plan={plan}
        thread={thread}
        initialView={view === 'messages' ? 'messages' : 'overview'}
        isAdmin={viewer.isAdmin}
      />
    );
  }

  const signedInEmail = viewer.verifiedEmails[0] ?? null;

  return (
    <div className="flex min-h-screen flex-col bg-void text-silver">
      <header className="sticky top-0 z-20 border-b border-white/[0.06] bg-card/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="flex items-center gap-2.5"
              aria-label="Fee The Developer home"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/15 bg-void">
                <Image
                  src="/brand/ftd-icon-192.png"
                  alt=""
                  width={32}
                  height={32}
                  className="h-full w-full object-cover"
                />
              </span>
              <span className="font-display text-sm font-semibold text-silver">
                Fee The Developer
              </span>
            </Link>
            <span className="hidden items-center gap-2 rounded-md border border-white/[0.08] bg-void/70 px-2.5 py-1 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-slate-300 sm:inline-flex">
              <span aria-hidden="true" className="pulse-dot" />
              Secure client workspace
            </span>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="font-mono text-xs text-muted transition hover:text-silver"
            >
              Main site
            </Link>
            <UserButton />
          </div>
        </div>
      </header>

      <main
        id="main-content"
        className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 lg:px-8"
      >
        <section className="flex flex-col gap-5 border-b border-white/[0.08] pb-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
              Client console {'//'} Setup
            </p>
            <h1 className="mt-1 font-display text-2xl font-semibold text-silver sm:text-[2rem]">
              Your work, in one clear place.
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-300">
              Reach your project tools, schedule time, handle the next payment
              step, and stay connected to the Fee The Developer community.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            {viewer.isAdmin && (
              <Link
                href="/dashboard/admin"
                className="inline-flex min-h-10 w-fit items-center gap-2 rounded-lg border border-coral/40 bg-coral/10 px-4 py-2 text-xs font-semibold text-coral transition hover:bg-coral/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma"
              >
                Studio admin
              </Link>
            )}
            <Link
              href="/start"
              className="inline-flex min-h-10 w-fit items-center gap-2 rounded-lg bg-plasma px-4 py-2 font-display text-xs font-semibold text-void shadow-[0_0_20px_rgba(0,240,255,0.22)] transition hover:bg-plasma/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma"
            >
              Start another project <ArrowIcon />
            </Link>
          </div>
        </section>

        <div className="mt-6 grid gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-8">
            <section className="aether-card rounded-xl border-white/[0.09] bg-card/90 p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-plasma">
                    Project center
                  </p>
                  <h2 className="mt-1.5 font-display text-xl font-semibold text-silver">
                    No project workspace connected yet
                  </h2>
                </div>
                <span className="rounded border border-white/15 bg-white/[0.05] px-2.5 py-1 font-mono text-[11px] uppercase tracking-[0.06em] text-muted">
                  Ready for setup
                </span>
              </div>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-300">
                Your account is active. Project milestones, files, change
                requests, and updates appear here once Fee The Developer
                attaches your project to the email you signed in with.
              </p>
              {signedInEmail && (
                <p className="mt-3 text-sm text-muted">
                  Signed in as{' '}
                  <span className="font-mono font-semibold text-silver">
                    {signedInEmail}
                  </span>
                  . If you&apos;re an existing client and don&apos;t see your
                  project, email{' '}
                  <a
                    className="text-plasma hover:underline"
                    href={`mailto:${siteConfig.email}`}
                  >
                    {siteConfig.email}
                  </a>{' '}
                  from this address.
                </p>
              )}
              <div className="mt-5 grid gap-3 sm:grid-cols-3">
                {['Project milestones', 'Shared files', 'Change requests'].map(
                  (item) => (
                    <div
                      key={item}
                      className="rounded-lg border border-white/[0.08] bg-void/80 p-3.5 text-sm text-slate-300"
                    >
                      <span
                        aria-hidden="true"
                        className="mb-2.5 block h-1 w-8 rounded-full bg-plasma/70"
                      />
                      {item}
                    </div>
                  ),
                )}
              </div>
            </section>

            {plan && (
              <PlanPanel plan={plan} askHref={`mailto:${siteConfig.email}`} />
            )}
            <ServicesSection
              {...services}
              askHref={`mailto:${siteConfig.email}`}
            />

            <BookingCalendar />

            <section aria-labelledby="community-heading">
              <div className="mb-4">
                <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
                  Community
                </p>
                <h2
                  id="community-heading"
                  className="mt-1 font-display text-lg font-semibold text-silver"
                >
                  Stay close to the build.
                </h2>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                {siteConfig.communities.map((community) => (
                  <div key={community.name} className={panelClass}>
                    <div className="flex items-center justify-between gap-4">
                      <h3 className="font-display text-base font-semibold text-silver">
                        {community.name}
                      </h3>
                      <span
                        className={`h-2.5 w-2.5 rounded-full ${community.url ? 'bg-emerald shadow-[0_0_10px_rgba(16,185,129,0.8)]' : 'bg-steel'}`}
                        aria-label={community.url ? 'Available' : 'Coming soon'}
                      />
                    </div>
                    <p className="mt-2 min-h-12 text-sm leading-6 text-muted">
                      {community.description}
                    </p>
                    {community.url ? (
                      <a
                        href={community.url}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-plasma hover:text-silver focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma"
                      >
                        {community.action} <ArrowIcon />
                      </a>
                    ) : (
                      <p className="mt-4 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-steel">
                        Link coming soon
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </section>
          </div>

          <aside
            className="space-y-6 lg:col-span-4"
            aria-label="Client actions"
          >
            <div className={panelClass}>
              <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-emerald">
                Book time
              </p>
              <h2 className="mt-2 font-display text-base font-semibold text-silver">
                Schedule your next conversation
              </h2>
              <p className="mt-2 text-sm leading-6 text-slate-300">
                Choose an available time through the verified Fee The Developer
                Google Calendar.
              </p>
              <BookingModal
                label="Book time"
                className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-plasma px-4 py-2.5 font-display text-sm font-semibold text-void shadow-[0_0_20px_rgba(0,240,255,0.22)] transition hover:bg-plasma/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma"
              />
            </div>

            <div className={panelClass}>
              <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
                Direct support
              </p>
              <h2 className="mt-2 font-display text-base font-semibold text-silver">
                Talk to a person
              </h2>
              <div className="mt-4 space-y-2.5 font-mono text-xs">
                <a
                  className="block text-silver hover:text-plasma"
                  href={`mailto:${siteConfig.email}`}
                >
                  {siteConfig.email}
                </a>
                <a
                  className="block text-silver hover:text-plasma"
                  href={`tel:${siteConfig.phone}`}
                >
                  {siteConfig.phoneDisplay}
                </a>
              </div>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}
