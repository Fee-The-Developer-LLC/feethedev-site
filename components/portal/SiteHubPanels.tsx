import type { PortalProjectRow } from '@/lib/db/types';
import type { ProjectInsight } from '@/lib/portal/shared';
import { cn } from '@/lib/utils';

import { EditNoteIcon, ExternalLinkIcon } from './PortalIcons';

const numberFormat = new Intl.NumberFormat('en-US');

const dateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'America/Chicago',
});

function formatDate(value: string): string {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T12:00:00Z`)
    : new Date(value);
  return dateFormat.format(date);
}

type CheckState = 'ok' | 'bad' | 'unknown';

const checkTone: Record<CheckState, string> = {
  ok: 'border-emerald/35 bg-emerald/10 text-emerald',
  bad: 'border-coral/35 bg-coral/10 text-coral',
  unknown: 'border-white/15 bg-white/[0.05] text-muted',
};

/** A status chip that never relies on color alone: shape and words carry it. */
export function CheckChip({
  state,
  label,
}: {
  state: CheckState;
  label: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em]',
        checkTone[state],
      )}
    >
      <span aria-hidden="true" className="leading-none">
        {state === 'ok' ? '✓' : state === 'bad' ? '✕' : '–'}
      </span>
      {label}
    </span>
  );
}

const panelClass =
  'rounded-xl border border-white/[0.08] bg-card/85 p-6 backdrop-blur-md';

/**
 * The client's live site at a glance, in four honest panels: Website, Site
 * wellness (three checks from one request made when this page loaded), Data
 * analytics (the last 30 days from Cloudflare Web Analytics), and an optional
 * shared Google Drive folder. Every value comes from the studio's own
 * connections; anything that is not available reads "could not load".
 */
export function SiteHubPanels({
  project,
  insight,
  showProjectTag = false,
}: {
  project: PortalProjectRow;
  insight: ProjectInsight | undefined;
  showProjectTag?: boolean;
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
    <div className="space-y-6">
      {/* 1. Website Panel */}
      <section
        id="website-panel"
        aria-labelledby={`website-${project.id}`}
        className={cn(panelClass, 'scroll-mt-20')}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2
              id={`website-${project.id}`}
              className="font-display text-base font-semibold text-silver"
            >
              Website
            </h2>
            {showProjectTag && (
              <p className="mt-0.5 font-mono text-[11px] uppercase tracking-[0.06em] text-steel">
                {project.name}
              </p>
            )}
          </div>
          {siteUrl && (
            <CheckChip
              state={responding}
              label={
                responding === 'ok'
                  ? 'Online'
                  : responding === 'bad'
                    ? 'Not responding'
                    : 'could not load'
              }
            />
          )}
        </div>
        {siteUrl ? (
          <>
            <p className="mt-2 truncate font-mono text-xs text-muted">
              {domain}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <a
                href={siteUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/[0.05] px-3.5 py-2 text-xs font-semibold text-silver transition hover:border-plasma/50 hover:text-plasma focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma"
              >
                <span>Open site</span>
                <ExternalLinkIcon className="h-3.5 w-3.5" />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
              <a
                href="#request-change"
                className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-void/70 px-3.5 py-2 text-xs font-semibold text-plasma transition hover:border-plasma/40 hover:bg-plasma/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma"
              >
                <EditNoteIcon className="h-3.5 w-3.5" />
                <span>Request change</span>
              </a>
            </div>
          </>
        ) : (
          <p className="mt-3 text-sm leading-6 text-muted">
            No live site is connected yet. Your link appears here at launch.
          </p>
        )}
      </section>

      {/* 2. Site Wellness Panel */}
      <section
        id="site-wellness-panel"
        aria-labelledby={`wellness-${project.id}`}
        className={cn(panelClass, 'scroll-mt-20')}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id={`wellness-${project.id}`}
            className="font-display text-base font-semibold text-silver"
          >
            Site wellness
          </h2>
          <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-steel">
            Checked on load
          </span>
        </div>
        {siteUrl ? (
          <>
            <dl className="mt-4 divide-y divide-white/[0.07] text-sm">
              <div className="flex items-center justify-between gap-3 py-2.5 first:pt-0">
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
              <div className="flex items-center justify-between gap-3 py-2.5">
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
              <div className="flex items-center justify-between gap-3 py-2.5 last:pb-0">
                <dt className="text-slate-300">HTTPS</dt>
                <dd>
                  <CheckChip
                    state={https}
                    label={
                      https === 'ok'
                        ? 'Valid'
                        : https === 'bad'
                          ? 'Inactive'
                          : 'could not load'
                    }
                  />
                </dd>
              </div>
            </dl>
            <p className="mt-3 text-xs leading-5 text-steel">
              One check, made when this page loaded. Refresh to check again.
            </p>
          </>
        ) : (
          <p className="mt-3 text-sm leading-6 text-muted">
            Checks start once your site goes live.
          </p>
        )}
      </section>

      {/* 3. Data Analytics Panel */}
      <section
        id="analytics"
        aria-labelledby={`analytics-${project.id}`}
        className={cn(panelClass, 'scroll-mt-20')}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id={`analytics-${project.id}`}
            className="font-display text-base font-semibold text-silver"
          >
            Data analytics
          </h2>
          {analytics ? (
            <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
              {analytics.days} days
            </span>
          ) : state === 'unavailable' ? (
            <CheckChip state="bad" label="could not load" />
          ) : (
            <CheckChip state="unknown" label="Not connected" />
          )}
        </div>

        {analytics ? (
          <>
            <dl className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-lg border border-white/[0.07] bg-void/80 p-3">
                <dt className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
                  Page views
                </dt>
                <dd className="mt-1 font-mono text-2xl font-semibold tabular-nums text-silver">
                  {numberFormat.format(analytics.pageViews)}
                </dd>
              </div>
              <div className="rounded-lg border border-white/[0.07] bg-void/80 p-3">
                <dt className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
                  Visits
                </dt>
                <dd className="mt-1 font-mono text-2xl font-semibold tabular-nums text-silver">
                  {numberFormat.format(analytics.visits)}
                </dd>
              </div>
            </dl>

            {analytics.daily.length > 1 && (
              <div className="mt-4">
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
                    {analytics.days}-day trend
                  </span>
                  <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-emerald">
                    Page views
                  </span>
                </div>
                <div
                  className="flex h-14 items-end gap-[2px] rounded-lg border border-white/[0.06] bg-void/70 p-2"
                  role="img"
                  aria-label={`Daily page views over the last ${analytics.days} days. A table of the daily numbers follows.`}
                >
                  {analytics.daily.map((day) => (
                    <span
                      key={day.date}
                      title={`${formatDate(day.date)}: ${numberFormat.format(day.views)} views`}
                      className="flex-1 rounded-sm bg-plasma/70"
                      style={{
                        height: `${Math.max(8, (day.views / peak) * 100)}%`,
                      }}
                    />
                  ))}
                </div>
                <details className="mt-2.5 text-sm">
                  <summary className="inline-flex min-h-10 cursor-pointer items-center font-mono text-xs text-plasma hover:text-silver focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma">
                    View daily page views
                  </summary>
                  <div className="mt-2 max-h-56 overflow-y-auto rounded-lg border border-white/[0.07] bg-void/85 p-2.5">
                    <table className="w-full text-left text-xs text-slate-300">
                      <caption className="sr-only">
                        Page views for each of the last {analytics.days} days
                      </caption>
                      <thead>
                        <tr className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
                          <th scope="col" className="py-1 pr-4 font-medium">
                            Day
                          </th>
                          <th
                            scope="col"
                            className="py-1 text-right font-medium"
                          >
                            Page views
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {analytics.daily.map((day) => (
                          <tr
                            key={day.date}
                            className="border-t border-white/[0.06]"
                          >
                            <th
                              scope="row"
                              className="py-1 pr-4 font-normal text-slate-300"
                            >
                              {formatDate(day.date)}
                            </th>
                            <td className="py-1 text-right font-mono tabular-nums text-silver">
                              {numberFormat.format(day.views)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              </div>
            )}

            {(analytics.topPages.length > 0 ||
              analytics.topReferrers.length > 0) && (
              <div className="mt-4 space-y-3 border-t border-white/[0.07] pt-3">
                {analytics.topPages.length > 0 && (
                  <div>
                    <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
                      Top pages
                    </p>
                    <ul className="mt-1.5 space-y-1 text-xs text-slate-200">
                      {analytics.topPages.map((page) => (
                        <li
                          key={page.path}
                          className="flex items-center justify-between gap-3"
                        >
                          <span className="truncate font-mono">
                            {page.path}
                          </span>
                          <span className="shrink-0 font-mono tabular-nums text-muted">
                            {numberFormat.format(page.views)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {analytics.topReferrers.length > 0 && (
                  <div>
                    <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
                      Where visits came from
                    </p>
                    <ul className="mt-1.5 space-y-1 text-xs text-slate-200">
                      {analytics.topReferrers.map((ref) => (
                        <li
                          key={ref.host}
                          className="flex items-center justify-between gap-3"
                        >
                          <span className="truncate">{ref.host}</span>
                          <span className="shrink-0 font-mono tabular-nums text-muted">
                            {numberFormat.format(ref.visits)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            <p className="mt-3 text-xs leading-5 text-steel">
              Last {analytics.days} days, from Cloudflare Web Analytics. Visits
              from your own browser count too.
            </p>
          </>
        ) : (
          <p className="mt-3 text-sm leading-6 text-muted">
            {state === 'unavailable'
              ? 'Your site numbers could not load right now. Check back in a few minutes.'
              : 'Visitor numbers show here once Fee connects analytics for your site.'}
          </p>
        )}
      </section>

      {/* 4. Optional Shared Folder Panel */}
      {drive && (
        <section
          id="shared-folder"
          aria-labelledby={`drive-${project.id}`}
          className={cn(panelClass, 'scroll-mt-20')}
        >
          <div className="flex items-center justify-between gap-2">
            <h2
              id={`drive-${project.id}`}
              className="font-display text-base font-semibold text-silver"
            >
              Shared folder
            </h2>
            <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
              Google Drive
            </span>
          </div>
          <a
            href={drive}
            target="_blank"
            rel="noreferrer"
            className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/15 bg-white/[0.05] px-3.5 py-2 text-xs font-semibold text-plasma transition hover:border-plasma/50 hover:text-silver focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma"
          >
            <span>Open in Google Drive</span>
            <ExternalLinkIcon className="h-3.5 w-3.5" />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
          <p className="mt-2.5 text-xs leading-5 text-steel">
            Google asks you to sign in with the email this folder is shared
            with.
          </p>
        </section>
      )}
    </div>
  );
}
