import Link from 'next/link';

import {
  sendClientMessage,
  submitChangeRequest,
  uploadClientFiles,
} from '@/app/dashboard/actions';
import { BookingModal } from '@/components/BookingModal';
import type { ClientWorkspace, PortalThread } from '@/lib/portal/server';
import {
  PRIORITY_LABELS,
  PROJECT_STAGES,
  REQUEST_STATUS_LABELS,
  STAGE_GUIDE,
  UPDATE_KIND_LABELS,
  UPLOAD_ACCEPT,
  formatBytes,
  type ProjectInsight,
} from '@/lib/portal/shared';
import { siteConfig } from '@/lib/site-config';
import type {
  PortalClientRow,
  PortalProjectRow,
  PortalRequestStatus,
} from '@/lib/db/types';
import { cn } from '@/lib/utils';

import { MediaUploader } from './MediaUploader';
import { MessageThread } from './MessageThread';
import { PortalForm, fieldClass, labelClass } from './PortalForm';
import { PortalTabBar } from './PortalTabBar';

const dateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'America/Chicago',
});

function formatDate(value: string): string {
  // Plain dates (YYYY-MM-DD) are calendar days, not instants.
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T12:00:00Z`)
    : new Date(value);
  return dateFormat.format(date);
}

export function ArrowIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4 fill-none stroke-current"
      strokeWidth="1.8"
    >
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}

const panel = 'rounded-3xl border border-white/10 bg-white/[0.04] p-6 sm:p-7';
const eyebrow = 'text-xs uppercase tracking-[0.22em]';

const requestTone: Record<PortalRequestStatus, string> = {
  submitted: 'border-white/15 bg-white/[0.06] text-slate-200',
  in_review: 'border-cyan/30 bg-cyan/10 text-cyan',
  scheduled: 'border-electric/40 bg-electric/15 text-white',
  in_progress: 'border-electric/40 bg-electric/20 text-white',
  done: 'border-greenglow/30 bg-greenglow/10 text-greenglow',
  declined: 'border-white/10 bg-black/30 text-slate-400',
};

const numberFormat = new Intl.NumberFormat('en-US');

type CheckState = 'ok' | 'bad' | 'unknown';

const checkTone: Record<CheckState, string> = {
  ok: 'border-greenglow/30 bg-greenglow/10 text-greenglow',
  bad: 'border-coral/30 bg-coral/10 text-coral',
  unknown: 'border-white/15 bg-white/[0.05] text-slate-300',
};

/** A status chip that never relies on color alone: shape and words carry it. */
function CheckChip({ state, label }: { state: CheckState; label: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold',
        checkTone[state],
      )}
    >
      <span aria-hidden="true" className="font-mono leading-none">
        {state === 'ok' ? '✓' : state === 'bad' ? '✕' : '–'}
      </span>
      {label}
    </span>
  );
}

const sitePanel = 'rounded-2xl border border-white/10 bg-black/25 p-4';

/**
 * The client's live site at a glance, in four honest panels: the Website
 * itself, Site wellness (three checks from one request made when this page
 * loaded), Data analytics (the last 30 days from Cloudflare Web Analytics),
 * and the ways to send changes and files. Every value comes from the studio's
 * own connections; anything that is not available says "could not load".
 */
function SiteHub({
  project,
  insight,
}: {
  project: PortalProjectRow;
  insight: ProjectInsight | undefined;
}) {
  const health = insight?.health ?? null;
  const analytics = insight?.analytics ?? null;
  const state = insight?.analyticsState ?? 'not_connected';
  const drive = project.drive_folder_url ?? null;
  const siteUrl = project.site_url ?? null;
  const domain = siteUrl ? siteUrl.replace(/^https?:\/\//, '') : null;
  const peak = analytics
    ? Math.max(1, ...analytics.daily.map((day) => day.views))
    : 1;

  const responding: CheckState = health
    ? health.state === 'up'
      ? 'ok'
      : 'bad'
    : 'unknown';
  const https: CheckState = siteUrl
    ? siteUrl.startsWith('https://')
      ? 'ok'
      : 'bad'
    : 'unknown';

  return (
    <div className="mt-6 grid gap-3 border-t border-white/10 pt-6 lg:grid-cols-2">
      <section aria-labelledby={`website-${project.id}`} className={sitePanel}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3
            id={`website-${project.id}`}
            className="text-sm font-semibold text-white"
          >
            Website
          </h3>
          {siteUrl && (
            <CheckChip
              state={responding}
              label={
                responding === 'ok'
                  ? 'Online'
                  : responding === 'bad'
                    ? 'Not responding right now'
                    : 'could not load'
              }
            />
          )}
        </div>
        {siteUrl ? (
          <>
            <a
              href={siteUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-3 inline-flex max-w-full items-center gap-2 truncate text-base font-semibold text-cyan hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-greenglow/50"
            >
              {domain}
              <ArrowIcon />
              <span className="sr-only">(opens in a new tab)</span>
            </a>
            <div className="mt-4 flex flex-wrap gap-2">
              <a
                href="#request-change"
                className="inline-flex min-h-11 items-center rounded-full bg-electric px-4 py-2 text-xs font-semibold text-white hover:bg-electric/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-greenglow/50"
              >
                Request a change
              </a>
              <a
                href="#upload-files"
                className="inline-flex min-h-11 items-center rounded-full border border-white/15 px-4 py-2 text-xs font-semibold text-white hover:border-white/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-greenglow/50"
              >
                Upload videos or photos
              </a>
            </div>
          </>
        ) : (
          <p className="mt-3 text-sm leading-6 text-slate-400">
            No live site is connected yet. Your link appears here at launch.
          </p>
        )}
      </section>

      <section aria-labelledby={`wellness-${project.id}`} className={sitePanel}>
        <h3
          id={`wellness-${project.id}`}
          className="text-sm font-semibold text-white"
        >
          Site wellness
        </h3>
        {siteUrl ? (
          <>
            <dl className="mt-3 space-y-2.5 text-sm">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-300">Site responding</dt>
                <dd>
                  <CheckChip
                    state={responding}
                    label={
                      responding === 'ok'
                        ? 'Yes'
                        : responding === 'bad'
                          ? 'No'
                          : 'could not load'
                    }
                  />
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-300">Response time</dt>
                <dd>
                  <CheckChip
                    state={health?.ms != null ? 'ok' : 'unknown'}
                    label={
                      health?.ms != null
                        ? `${numberFormat.format(health.ms)} ms`
                        : 'could not load'
                    }
                  />
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-300">Secure address (HTTPS)</dt>
                <dd>
                  <CheckChip
                    state={https}
                    label={
                      https === 'ok'
                        ? 'Active'
                        : https === 'bad'
                          ? 'Inactive'
                          : 'could not load'
                    }
                  />
                </dd>
              </div>
            </dl>
            <p className="mt-3 text-xs leading-5 text-slate-500">
              One check, made when this page loaded. Refresh to check again.
            </p>
          </>
        ) : (
          <p className="mt-3 text-sm leading-6 text-slate-400">
            Checks start once your site goes live.
          </p>
        )}
      </section>

      <section
        aria-labelledby={`analytics-${project.id}`}
        className={cn(sitePanel, 'lg:col-span-2')}
      >
        <h3
          id={`analytics-${project.id}`}
          className="text-sm font-semibold text-white"
        >
          Data analytics
        </h3>
        {analytics ? (
          <>
            <dl className="mt-4 grid grid-cols-2 gap-3 sm:max-w-md">
              <div>
                <dt className="text-xs text-slate-400">Visits</dt>
                <dd className="mt-1 text-2xl font-semibold text-white">
                  {numberFormat.format(analytics.visits)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-400">Page views</dt>
                <dd className="mt-1 text-2xl font-semibold text-white">
                  {numberFormat.format(analytics.pageViews)}
                </dd>
              </div>
            </dl>
            {analytics.daily.length > 1 && (
              <>
                <div
                  className="mt-4 flex h-12 items-end gap-[3px]"
                  role="img"
                  aria-label={`Daily page views over the last ${analytics.days} days. A table of the daily numbers follows.`}
                >
                  {analytics.daily.map((day) => (
                    <span
                      key={day.date}
                      title={`${formatDate(day.date)}: ${numberFormat.format(day.views)} views`}
                      className="flex-1 rounded-sm bg-cyan/60"
                      style={{
                        height: `${Math.max(6, (day.views / peak) * 100)}%`,
                      }}
                    />
                  ))}
                </div>
                <details className="mt-3 text-sm">
                  <summary className="inline-flex min-h-11 cursor-pointer items-center text-cyan hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-greenglow/50">
                    View daily page views
                  </summary>
                  <table className="mt-2 w-full max-w-md text-left text-xs text-slate-300">
                    <caption className="sr-only">
                      Page views for each of the last {analytics.days} days
                    </caption>
                    <thead>
                      <tr className="text-slate-400">
                        <th scope="col" className="py-1 pr-4 font-medium">
                          Day
                        </th>
                        <th scope="col" className="py-1 font-medium">
                          Page views
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {analytics.daily.map((day) => (
                        <tr key={day.date} className="border-t border-white/5">
                          <th
                            scope="row"
                            className="py-1 pr-4 font-normal text-slate-300"
                          >
                            {formatDate(day.date)}
                          </th>
                          <td className="py-1 tabular-nums">
                            {numberFormat.format(day.views)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </details>
              </>
            )}
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {analytics.topPages.length > 0 && (
                <div>
                  <p className="text-xs text-slate-400">Top pages</p>
                  <ul className="mt-2 space-y-1 text-sm text-slate-200">
                    {analytics.topPages.map((page) => (
                      <li
                        key={page.path}
                        className="flex justify-between gap-3"
                      >
                        <span className="truncate">{page.path}</span>
                        <span className="text-slate-400">
                          {numberFormat.format(page.views)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {analytics.topReferrers.length > 0 && (
                <div>
                  <p className="text-xs text-slate-400">
                    Where visits came from
                  </p>
                  <ul className="mt-2 space-y-1 text-sm text-slate-200">
                    {analytics.topReferrers.map((ref) => (
                      <li key={ref.host} className="flex justify-between gap-3">
                        <span className="truncate">{ref.host}</span>
                        <span className="text-slate-400">
                          {numberFormat.format(ref.visits)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
            <p className="mt-4 text-xs text-slate-500">
              Last {analytics.days} days, from Cloudflare Web Analytics. Visits
              from your own browser count too.
            </p>
          </>
        ) : (
          <p className="mt-3 text-sm leading-6 text-slate-400">
            {state === 'unavailable'
              ? 'Your site numbers could not load right now. Check back in a few minutes.'
              : 'Visitor numbers show here once Fee connects analytics for your site.'}
          </p>
        )}
      </section>

      {drive && (
        <section
          aria-labelledby={`drive-${project.id}`}
          className={cn(sitePanel, 'lg:col-span-2')}
        >
          <h3
            id={`drive-${project.id}`}
            className="text-sm font-semibold text-white"
          >
            Your shared folder
          </h3>
          <a
            href={drive}
            target="_blank"
            rel="noreferrer"
            className="mt-2 inline-flex items-center gap-2 text-sm font-semibold text-cyan hover:text-white"
          >
            Open in Google Drive
            <ArrowIcon />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
          <p className="mt-2 text-xs leading-5 text-slate-500">
            Google asks you to sign in with the email this folder is shared
            with.
          </p>
        </section>
      )}
    </div>
  );
}

function SignalRail({ project }: { project: PortalProjectRow }) {
  const current = Math.max(
    0,
    PROJECT_STAGES.findIndex((s) => s.id === project.status),
  );
  const fill = (current / (PROJECT_STAGES.length - 1)) * 100;
  return (
    <div
      className="mt-8 overflow-x-auto pb-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-greenglow/50"
      role="region"
      aria-label="Project stages"
      tabIndex={0}
    >
      <div className="relative min-w-[640px]">
        <div
          aria-hidden="true"
          className="absolute left-[8.333%] right-[8.333%] top-[15px] h-0.5 rounded-full bg-white/10"
        >
          <div
            className="absolute inset-y-0 left-0 rounded-full bg-greenglow/80"
            style={{ width: `${fill}%` }}
          >
            {current > 0 && (
              <span className="portal-packet absolute -top-1 left-0 h-2.5 w-2.5 rounded-full bg-silver shadow-[0_0_14px_4px_rgba(37,120,255,.9)]" />
            )}
          </div>
        </div>
        <ol className="relative grid grid-cols-6">
          {PROJECT_STAGES.map((stage, index) => {
            const state =
              index < current ? 'done' : index === current ? 'current' : 'next';
            return (
              <li
                key={stage.id}
                aria-current={state === 'current' ? 'step' : undefined}
                className="flex flex-col items-center gap-2 text-center"
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'flex h-[30px] w-[30px] items-center justify-center rounded-full',
                    state === 'done' && 'bg-greenglow text-black',
                    state === 'current' &&
                      'bg-electric ring-4 ring-electric/25',
                    state === 'next' && 'border-2 border-white/25 bg-[#05070b]',
                  )}
                >
                  {state === 'done' && (
                    <svg
                      viewBox="0 0 16 16"
                      className="h-4 w-4 fill-none stroke-current"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M3.5 8.5l3 3 6-7" />
                    </svg>
                  )}
                  {state === 'current' && (
                    <span className="h-2.5 w-2.5 rounded-full bg-silver" />
                  )}
                </span>
                <span
                  className={cn(
                    'text-sm',
                    state === 'current'
                      ? 'font-semibold text-white'
                      : 'text-slate-300',
                  )}
                >
                  {stage.label}
                  <span className="sr-only">
                    {state === 'current'
                      ? ' (current stage)'
                      : state === 'done'
                        ? ' (complete)'
                        : ' (up next)'}
                  </span>
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}

function ProjectPicker({ projects }: { projects: PortalProjectRow[] }) {
  if (projects.length === 1) {
    return <input type="hidden" name="projectId" value={projects[0].id} />;
  }
  return (
    <label className={labelClass}>
      Project
      <select name="projectId" required className={fieldClass}>
        {projects.map((project) => (
          <option key={project.id} value={project.id}>
            {project.name}
          </option>
        ))}
      </select>
    </label>
  );
}

export function ClientWorkspaceView({
  client,
  firstName,
  workspace,
  insights,
  thread,
  isAdmin,
}: {
  client: PortalClientRow;
  firstName: string | null;
  workspace: ClientWorkspace;
  insights: Record<string, ProjectInsight>;
  thread: PortalThread;
  isAdmin: boolean;
}) {
  const { projects, updates, requests, files } = workspace;
  const premium = client.tier === 'premium';
  const projectNames = new Map(projects.map((p) => [p.id, p.name]));
  const primarySite = projects.find((p) => p.site_url)?.site_url ?? null;
  const openRequests = requests.filter(
    (r) => r.status !== 'done' && r.status !== 'declined',
  ).length;
  const greetingName = firstName || client.display_name.split(' ')[0];
  const newMessages = thread.messages.filter(
    (m) => m.author === 'studio' && !m.read_at,
  ).length;

  return (
    <main id="main-content" className="min-h-screen bg-[#05070b] pb-20 lg:pb-0">
      <section className="relative overflow-hidden border-b border-white/10">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-ftd-grid bg-[size:48px_48px] opacity-40 [mask-image:linear-gradient(to_bottom,black,transparent)]"
        />
        <div className="shell relative py-10 sm:py-14">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-3">
                <p
                  className={cn(
                    eyebrow,
                    'flex items-center gap-2 text-greenglow',
                  )}
                >
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 rounded-full bg-greenglow shadow-[0_0_14px_rgba(20,232,180,.85)]"
                  />
                  Client workspace connected
                </p>
                {premium && (
                  <span className="rounded-full border border-redglow/40 bg-redglow/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-redglow">
                    Premium client
                  </span>
                )}
              </div>
              <h1 className="mt-4 text-4xl font-semibold tracking-tight text-white sm:text-5xl">
                Welcome back, {greetingName}.
              </h1>
              <p className="mt-4 max-w-2xl text-base leading-7 text-slate-300">
                {client.company ? `${client.company}: ` : ''}
                message the studio, follow your site&apos;s progress, send
                changes, share files, and read every update in one place.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              {primarySite && (
                <a
                  href={primarySite}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-5 py-3 text-sm font-semibold text-white hover:bg-white/[0.12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-greenglow/50"
                >
                  View my website <ArrowIcon />
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
              )}
              <a
                href="#messages"
                className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-3 text-sm font-semibold text-black hover:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-greenglow/50"
              >
                Message the studio <ArrowIcon />
              </a>
              <a
                href="#request-change"
                className="inline-flex items-center gap-2 rounded-full border border-electric/40 bg-electric/15 px-5 py-3 text-sm font-semibold text-white hover:bg-electric/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-greenglow/50"
              >
                Request a change <ArrowIcon />
              </a>
              {isAdmin && (
                <Link
                  href="/dashboard/admin"
                  className="inline-flex items-center gap-2 rounded-full border border-redglow/40 px-5 py-3 text-sm font-semibold text-redglow hover:bg-redglow/10"
                >
                  Studio admin
                </Link>
              )}
            </div>
          </div>

          <dl className="mt-10 grid max-w-4xl grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: 'New messages', value: newMessages },
              { label: 'Active projects', value: projects.length },
              { label: 'Open requests', value: openRequests },
              { label: 'Shared files', value: files.length },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-2xl border border-white/10 bg-black/30 px-4 py-3"
              >
                <dt className="text-xs text-slate-400">{stat.label}</dt>
                <dd className="mt-1 text-2xl font-semibold tabular-nums text-white">
                  {stat.value}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <div className="shell grid gap-6 py-8 sm:py-10 lg:grid-cols-[1.25fr_0.75fr]">
        <div className="min-w-0 space-y-6">
          <section
            id="messages"
            aria-labelledby="messages-heading"
            className="scroll-mt-24 rounded-3xl border border-greenglow/25 bg-greenglow/[0.05] p-6 sm:p-7"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <div>
                <p className={cn(eyebrow, 'text-greenglow')}>Client hub</p>
                <h2
                  id="messages-heading"
                  className="mt-2 text-2xl font-semibold text-white"
                >
                  Messages
                </h2>
              </div>
              {newMessages > 0 && (
                <p className="text-sm font-semibold text-greenglow">
                  {newMessages} new from the studio
                </p>
              )}
            </div>
            {thread.ready ? (
              <>
                <p className="mt-2 text-sm leading-6 text-slate-400">
                  Questions, ideas, approvals: send them here and the studio
                  replies in this thread. On the go? You can also{' '}
                  <a
                    className="font-semibold text-greenglow underline"
                    href={siteConfig.whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    message us on WhatsApp
                  </a>
                  .
                </p>
                <MessageThread
                  messages={thread.messages}
                  viewer="client"
                  clientLabel={client.display_name}
                  projectNames={projectNames}
                  emptyText="No messages yet. Say hello or ask anything about your project."
                />
                <PortalForm
                  action={sendClientMessage}
                  submitLabel="Send message"
                  className="mt-5"
                >
                  {projects.length === 1 && (
                    <input
                      type="hidden"
                      name="projectId"
                      value={projects[0].id}
                    />
                  )}
                  {projects.length > 1 && (
                    <label className={labelClass}>
                      About
                      <select
                        name="projectId"
                        defaultValue=""
                        className={fieldClass}
                      >
                        <option value="">General</option>
                        {projects.map((project) => (
                          <option key={project.id} value={project.id}>
                            {project.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label className={labelClass}>
                    Your message
                    <textarea
                      name="body"
                      required
                      maxLength={4000}
                      rows={4}
                      placeholder="Type your message to Fee The Developer."
                      className={fieldClass}
                    />
                  </label>
                </PortalForm>
              </>
            ) : (
              <p className="mt-4 text-sm leading-7 text-slate-300">
                Messaging is being switched on. Until then, email{' '}
                <a
                  className="font-semibold text-white underline"
                  href={`mailto:${siteConfig.email}`}
                >
                  {siteConfig.email}
                </a>{' '}
                or book a call below.
              </p>
            )}
          </section>

          <div id="projects" className="scroll-mt-24 space-y-6">
            {projects.length === 0 ? (
              <section className={panel}>
                <p className={cn(eyebrow, 'text-cyan')}>Project center</p>
                <h2 className="mt-3 text-2xl font-semibold text-white">
                  Your project is being set up
                </h2>
                <p className="mt-3 text-sm leading-7 text-slate-300">
                  Your account is attached. Your project timeline will appear
                  here as soon as Fee The Developer opens it.
                </p>
              </section>
            ) : (
              projects.map((project) => (
                <section
                  key={project.id}
                  aria-labelledby={`project-${project.id}`}
                  className="relative overflow-hidden rounded-3xl border border-electric/25 bg-panel p-6 sm:p-8"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className={cn(eyebrow, 'text-cyan')}>Project</p>
                      <h2
                        id={`project-${project.id}`}
                        className="mt-2 text-2xl font-semibold text-white sm:text-3xl"
                      >
                        {project.name}
                      </h2>
                    </div>
                    <span className="rounded-full border border-electric/40 bg-electric/15 px-3 py-1.5 text-xs font-semibold text-white">
                      {
                        PROJECT_STAGES.find((s) => s.id === project.status)
                          ?.label
                      }
                    </span>
                  </div>
                  {project.summary && (
                    <p className="mt-4 max-w-2xl whitespace-pre-line text-sm leading-7 text-slate-300">
                      {project.summary}
                    </p>
                  )}
                  <SignalRail project={project} />
                  <div className="mt-6 grid gap-6 border-t border-white/10 pt-6 sm:grid-cols-2">
                    <div>
                      <h3 className="text-sm font-semibold text-greenglow">
                        What Fee is doing now
                      </h3>
                      <p className="mt-2 max-w-md text-sm leading-6 text-slate-300">
                        {STAGE_GUIDE[project.status].fee}
                      </p>
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-cyan">
                        What we need from you
                      </h3>
                      <p className="mt-2 max-w-md text-sm leading-6 text-slate-300">
                        {STAGE_GUIDE[project.status].you}
                      </p>
                    </div>
                  </div>
                  <div className="mt-6 grid gap-3 sm:grid-cols-2">
                    <div className="rounded-2xl border border-white/10 bg-black/25 p-4">
                      <p className="text-xs text-slate-400">Next milestone</p>
                      <p className="mt-1 text-sm font-semibold text-white">
                        {project.next_milestone ?? 'To be scheduled'}
                      </p>
                      {project.next_milestone_due && (
                        <p className="mt-1 text-xs text-slate-400">
                          Target {formatDate(project.next_milestone_due)}
                        </p>
                      )}
                    </div>
                    <div className="rounded-2xl border border-white/10 bg-black/25 p-4">
                      <p className="text-xs text-slate-400">Website</p>
                      {project.site_url ? (
                        <a
                          href={project.site_url}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-1 inline-flex max-w-full items-center gap-2 truncate text-sm font-semibold text-cyan hover:text-white"
                        >
                          {project.site_url.replace(/^https:\/\//, '')}
                          <ArrowIcon />
                          <span className="sr-only">(opens in a new tab)</span>
                        </a>
                      ) : (
                        <p className="mt-1 text-sm font-semibold text-white">
                          Link shared at launch
                        </p>
                      )}
                    </div>
                  </div>
                  <SiteHub project={project} insight={insights[project.id]} />
                </section>
              ))
            )}
          </div>

          <section aria-labelledby="updates-heading" className={panel}>
            <p className={cn(eyebrow, 'text-slate-400')}>From the studio</p>
            <h2
              id="updates-heading"
              className="mt-2 text-2xl font-semibold text-white"
            >
              Updates
            </h2>
            {updates.length === 0 ? (
              <p className="mt-4 text-sm leading-7 text-slate-400">
                No updates yet. Progress notes, previews, and launch news will
                show up here.
              </p>
            ) : (
              <ol className="mt-6 space-y-6 border-l border-white/10 pl-6">
                {updates.map((update) => (
                  <li key={update.id} className="relative">
                    <span
                      aria-hidden="true"
                      className={cn(
                        'absolute -left-[31px] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-[#05070b]',
                        update.kind === 'launch' || update.kind === 'milestone'
                          ? 'bg-greenglow'
                          : 'bg-electric',
                      )}
                    />
                    <p className="text-xs text-slate-400">
                      <span className="font-semibold uppercase tracking-[0.14em] text-slate-300">
                        {UPDATE_KIND_LABELS[update.kind]}
                      </span>{' '}
                      · {formatDate(update.created_at)}
                      {projects.length > 1 &&
                        ` · ${projectNames.get(update.project_id) ?? ''}`}
                    </p>
                    <h3 className="mt-1 font-semibold text-white">
                      {update.title}
                    </h3>
                    <p className="mt-2 whitespace-pre-line text-sm leading-7 text-slate-300">
                      {update.body}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section aria-labelledby="requests-heading" className={panel}>
            <p className={cn(eyebrow, 'text-slate-400')}>Your requests</p>
            <h2
              id="requests-heading"
              className="mt-2 text-2xl font-semibold text-white"
            >
              Change requests
            </h2>
            {requests.length === 0 ? (
              <p className="mt-4 text-sm leading-7 text-slate-400">
                Nothing requested yet. Use “Request a change” and it will be
                tracked here from received to done.
              </p>
            ) : (
              <ul className="mt-5 divide-y divide-white/10">
                {requests.map((request) => (
                  <li key={request.id} className="py-4 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="font-semibold text-white">
                          {request.title}
                        </h3>
                        <p className="mt-1 text-xs text-slate-400">
                          Sent {formatDate(request.created_at)} ·{' '}
                          {PRIORITY_LABELS[request.priority]} priority
                        </p>
                      </div>
                      <span
                        className={cn(
                          'shrink-0 rounded-full border px-3 py-1 text-xs font-semibold',
                          requestTone[request.status],
                        )}
                      >
                        {REQUEST_STATUS_LABELS[request.status]}
                      </span>
                    </div>
                    <p className="mt-2 line-clamp-3 whitespace-pre-line text-sm leading-6 text-slate-300">
                      {request.details}
                    </p>
                    {request.studio_note && (
                      <p className="mt-3 rounded-xl border border-greenglow/20 bg-greenglow/[0.06] px-3.5 py-2.5 text-sm leading-6 text-slate-200">
                        <span className="font-semibold text-greenglow">
                          Studio note:{' '}
                        </span>
                        {request.studio_note}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section
            id="files"
            aria-labelledby="files-heading"
            className={cn('scroll-mt-24', panel)}
          >
            <p className={cn(eyebrow, 'text-slate-400')}>Shared files</p>
            <h2
              id="files-heading"
              className="mt-2 text-2xl font-semibold text-white"
            >
              Files
            </h2>
            {files.length === 0 ? (
              <p className="mt-4 text-sm leading-7 text-slate-400">
                Logos, photos, copy, and documents you share, plus anything the
                studio sends you, will be listed here.
              </p>
            ) : (
              <ul className="mt-5 divide-y divide-white/10">
                {files.map((file) => (
                  <li
                    key={file.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-white">
                        {file.file_name}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-400">
                        {file.uploaded_by === 'studio'
                          ? 'From the studio'
                          : 'You uploaded'}{' '}
                        · {formatDate(file.created_at)} ·{' '}
                        {formatBytes(file.size_bytes)}
                        {file.note ? ` · ${file.note}` : ''}
                      </p>
                    </div>
                    {file.downloadUrl ? (
                      <a
                        href={file.downloadUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-sm font-semibold text-cyan hover:text-white"
                      >
                        Download
                        <span className="sr-only"> {file.file_name}</span>
                      </a>
                    ) : (
                      <span className="text-xs text-slate-500">
                        Unavailable
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className="min-w-0 space-y-6" aria-label="Client actions">
          {projects.length > 0 && (
            <section
              id="request-change"
              aria-labelledby="request-change-heading"
              className="scroll-mt-24 rounded-3xl border border-electric/30 bg-electric/[0.08] p-6"
            >
              <p className={cn(eyebrow, 'text-cyan')}>Request a change</p>
              <h2
                id="request-change-heading"
                className="mt-2 text-xl font-semibold text-white"
              >
                Tell us what to update
              </h2>
              <PortalForm
                action={submitChangeRequest}
                submitLabel="Send request"
                className="mt-5"
              >
                <ProjectPicker projects={projects} />
                <label className={labelClass}>
                  What should change?
                  <input
                    name="title"
                    required
                    minLength={3}
                    maxLength={200}
                    placeholder="e.g. Update hours on the contact page"
                    className={fieldClass}
                  />
                </label>
                <label className={labelClass}>
                  Details
                  <textarea
                    name="details"
                    required
                    minLength={10}
                    maxLength={5000}
                    rows={5}
                    placeholder="New wording, what to replace, anything we should know."
                    className={fieldClass}
                  />
                </label>
                <label className={labelClass}>
                  Page link{' '}
                  <span className="font-normal text-slate-400">(optional)</span>
                  <input
                    name="pageUrl"
                    type="url"
                    inputMode="url"
                    placeholder="https://"
                    className={fieldClass}
                  />
                </label>
                <label className={labelClass}>
                  Priority
                  <select
                    name="priority"
                    defaultValue="normal"
                    className={fieldClass}
                  >
                    <option value="low">Low: whenever convenient</option>
                    <option value="normal">Normal</option>
                    <option value="high">High</option>
                    {premium && (
                      <option value="urgent">Urgent (premium)</option>
                    )}
                  </select>
                </label>
                <label className={labelClass}>
                  Attachments{' '}
                  <span className="font-normal text-slate-400">
                    (optional, up to 5)
                  </span>
                  <input
                    name="attachments"
                    type="file"
                    multiple
                    accept={UPLOAD_ACCEPT}
                    className={cn(
                      fieldClass,
                      'file:mr-3 file:rounded-full file:border-0 file:bg-white/10 file:px-3 file:py-1 file:text-xs file:font-semibold file:text-white',
                    )}
                  />
                </label>
              </PortalForm>
            </section>
          )}

          {projects.length > 0 && (
            <section
              id="upload-files"
              aria-labelledby="upload-heading"
              className={panel}
            >
              <p className={cn(eyebrow, 'text-cyan')}>Media center</p>
              <h2
                id="upload-heading"
                className="mt-2 text-xl font-semibold text-white"
              >
                Send videos, photos and files
              </h2>
              <p className="mt-2 text-sm leading-6 text-slate-400">
                Videos, photos (iPhone photos too), PDFs, Office files or ZIP.
                The studio sees them with your note.
              </p>
              <PortalForm
                action={uploadClientFiles}
                submitLabel="Upload"
                busyLabel="Uploading…"
                className="mt-5"
              >
                <ProjectPicker projects={projects} />
                <MediaUploader />
                <label className={labelClass}>
                  Note{' '}
                  <span className="font-normal text-slate-400">(optional)</span>
                  <input
                    name="note"
                    maxLength={500}
                    placeholder="e.g. New team photos for the About page"
                    className={fieldClass}
                  />
                </label>
              </PortalForm>
            </section>
          )}

          <section
            id="support"
            aria-labelledby="support-heading"
            className={cn(
              'scroll-mt-24 rounded-3xl border p-6',
              premium
                ? 'border-redglow/30 bg-redglow/[0.06]'
                : 'border-greenglow/25 bg-greenglow/[0.07]',
            )}
          >
            <p
              className={cn(
                eyebrow,
                premium ? 'text-redglow' : 'text-greenglow',
              )}
            >
              {premium ? 'Premium support' : 'Support'}
            </p>
            <h2
              id="support-heading"
              className="mt-2 text-xl font-semibold text-white"
            >
              Talk to Fee The Developer
            </h2>
            <p className="mt-3 text-sm leading-6 text-slate-300">
              Book a call to walk through changes, or reach out directly.
            </p>
            <BookingModal
              label="Book a call"
              className="mt-5 inline-flex items-center gap-2 rounded-full bg-white px-4 py-2.5 text-sm font-semibold text-black transition hover:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-greenglow/60"
            />
            <div className="mt-5 space-y-2 text-sm">
              <a
                className="block text-slate-300 hover:text-white"
                href={`mailto:${siteConfig.email}`}
              >
                {siteConfig.email}
              </a>
              <a
                className="block text-slate-300 hover:text-white"
                href={`tel:${siteConfig.phone}`}
              >
                {siteConfig.phoneDisplay}
              </a>
              <a
                className="block text-slate-300 hover:text-white"
                href={siteConfig.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                WhatsApp
              </a>
            </div>
          </section>

          <p className="px-1 text-xs leading-5 text-slate-500">
            Signed in as {client.email}. Files are stored privately and download
            links expire after 30 minutes.
          </p>
        </aside>
      </div>
      <PortalTabBar newMessages={newMessages} />
    </main>
  );
}
