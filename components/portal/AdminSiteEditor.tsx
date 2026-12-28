import {
  decideSiteDraft,
  saveClientApps,
  saveClientSite,
  testClientSite,
} from '@/app/dashboard/admin/site-actions';
import {
  PortalForm,
  fieldClass,
  labelClass,
} from '@/components/portal/PortalForm';
import type { PortalClientRow } from '@/lib/db/types';
import { dayIn, formatDay } from '@/lib/portal/balance';
import type { AdminSiteEditor as AdminSiteEditorData } from '@/lib/portal/server';
import { AI_APPS, parseSummary, summaryLines } from '@/lib/portal/site-editor';

const subheadClass = 'text-sm font-semibold text-white';
const hintClass = 'mt-1 block text-xs font-normal leading-5 text-slate-400';
const checkClass = 'mt-0.5 h-4 w-4 shrink-0 accent-plasma';

const STATUS: Record<string, string> = {
  open: 'Saved by the client, not sent',
  waiting: 'Waiting for you',
  published: 'Published',
  discarded: 'Discarded by the client',
  declined: 'Declined',
};

/**
 * Admin: one client's site editor (where their site lives, who publishes, and
 * their drafts) and the AI apps they use. The box is off until switched on.
 */
export function AdminSiteEditor({
  clients,
  data,
  tokenSet,
  className,
  eyebrowClassName,
}: {
  clients: PortalClientRow[];
  data: AdminSiteEditorData | null;
  /** Whether the GitHub token secret is set. Its value is never shown. */
  tokenSet: boolean;
  className: string;
  eyebrowClassName: string;
}) {
  return (
    <section
      id="client-site"
      aria-labelledby="client-site-heading"
      className={`${className} scroll-mt-24 lg:col-span-2`}
    >
      <p className={eyebrowClassName}>Per client</p>
      <h2
        id="client-site-heading"
        className="mt-2 text-2xl font-semibold text-white"
      >
        Client site editor and AI apps
      </h2>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">
        Wires one client&apos;s website repository into their dashboard. They
        can change the color values in one stylesheet and replace the pictures
        in one folder, and nothing else. A change is saved as a draft (a branch
        and a pull request), then published (merged) by them or by you.
        Everything else comes to you as a message.
      </p>
      <p className={`mt-3 text-sm ${tokenSet ? 'text-emerald' : 'text-coral'}`}>
        {tokenSet
          ? 'GitHub token: set.'
          : 'GitHub token: not set. Add the Worker secret PORTAL_SITE_EDITOR_GITHUB_TOKEN (a fine-grained token for the client site repositories, with Contents and Pull requests set to read and write). Until then clients see "being connected".'}
      </p>

      {!data ? (
        <p className="mt-4 text-sm text-coral">
          The site editor could not be read. This needs database update 0010
          (0010_client_site_editor.sql).
        </p>
      ) : clients.length === 0 ? (
        <p className="mt-4 text-sm text-slate-400">Attach a client first.</p>
      ) : (
        <div className="mt-5 space-y-3">
          {clients.map((client) => {
            const site = data.sites.find((row) => row.client_id === client.id);
            const shown = data.shown.includes(client.id);
            const changes = data.changes.filter(
              (row) => row.client_id === client.id,
            );
            const drafts = changes.filter(
              (row) => row.status === 'open' || row.status === 'waiting',
            );
            const earlier = changes
              .filter((row) => !drafts.includes(row))
              .slice(0, 8);
            const waiting = drafts.filter(
              (row) => row.status === 'waiting',
            ).length;
            const apps = data.apps
              .filter((row) => row.client_id === client.id)
              .map((row) => row.app);
            const describe = (summary: string) => {
              const parsed = parseSummary(summary);
              return parsed ? summaryLines(parsed) : ['A change to the site.'];
            };
            const noteOf = (summary: string) =>
              parseSummary(summary)?.note ?? null;
            return (
              <details
                key={client.id}
                className="rounded-2xl border border-white/10 bg-black/25 p-5"
              >
                <summary className="cursor-pointer">
                  <span className="font-semibold text-white">
                    {client.display_name}
                  </span>
                  {client.company && (
                    <span className="text-slate-400"> · {client.company}</span>
                  )}
                  <span className="mt-1 block text-xs tabular-nums text-slate-400">
                    Site editor box {shown ? 'showing' : 'hidden'} ·{' '}
                    {site ? site.repo : 'no site set'}
                    {site &&
                      ` · ${site.publish_mode === 'client' ? 'they publish' : 'you publish'}`}
                    {waiting > 0 && ` · ${waiting} waiting for you`}
                  </span>
                </summary>

                <div className="mt-5 grid items-start gap-8 lg:grid-cols-2">
                  <div className="space-y-6">
                    <div>
                      <h3 className={subheadClass}>Site settings</h3>
                      <PortalForm
                        action={saveClientSite}
                        submitLabel="Save site settings"
                        busyLabel="Saving…"
                        resetOnSuccess={false}
                        compact
                        className="mt-3"
                      >
                        <input
                          type="hidden"
                          name="clientId"
                          value={client.id}
                        />
                        <label className={labelClass}>
                          Repository
                          <input
                            name="repo"
                            required
                            maxLength={140}
                            defaultValue={site?.repo ?? ''}
                            placeholder="owner/name"
                            className={fieldClass}
                          />
                        </label>
                        <label className={labelClass}>
                          Published branch
                          <input
                            name="branch"
                            required
                            maxLength={100}
                            defaultValue={site?.branch ?? 'main'}
                            className={fieldClass}
                          />
                        </label>
                        <label className={labelClass}>
                          Stylesheet with the colors
                          <input
                            name="colorsPath"
                            required
                            maxLength={200}
                            defaultValue={
                              site?.colors_path ?? 'public/styles.css'
                            }
                            className={fieldClass}
                          />
                          <span className={hintClass}>
                            Only hex colors in its first :root block can change.
                          </span>
                        </label>
                        <label className={labelClass}>
                          Pictures folder
                          <input
                            name="imagesPath"
                            required
                            maxLength={200}
                            defaultValue={site?.images_path ?? 'public/images'}
                            className={fieldClass}
                          />
                          <span className={hintClass}>
                            PNG, JPEG and WebP files in it can be replaced. SVG
                            cannot.
                          </span>
                        </label>
                        <label className={labelClass}>
                          Site address
                          <input
                            name="siteUrl"
                            type="url"
                            required
                            maxLength={300}
                            defaultValue={site?.site_url ?? ''}
                            placeholder="https://"
                            className={fieldClass}
                          />
                        </label>
                        <label className={labelClass}>
                          Where the pictures show on the site
                          <input
                            name="imagesWebPath"
                            required
                            maxLength={200}
                            defaultValue={site?.images_web_path ?? '/images'}
                            className={fieldClass}
                          />
                        </label>
                        <fieldset>
                          <legend className={labelClass}>Who publishes</legend>
                          <label className="mt-2 flex items-start gap-3 text-sm font-medium text-slate-200">
                            <input
                              type="radio"
                              name="publishMode"
                              value="studio"
                              defaultChecked={site?.publish_mode !== 'client'}
                              className={checkClass}
                            />
                            <span>
                              You
                              <span className={hintClass}>
                                Each draft waits here until you publish or
                                decline it.
                              </span>
                            </span>
                          </label>
                          <label className="mt-2 flex items-start gap-3 text-sm font-medium text-slate-200">
                            <input
                              type="radio"
                              name="publishMode"
                              value="client"
                              defaultChecked={site?.publish_mode === 'client'}
                              className={checkClass}
                            />
                            <span>
                              The client
                              <span className={hintClass}>
                                They merge their own draft without waiting for
                                you. You are told in Chat.
                              </span>
                            </span>
                          </label>
                        </fieldset>
                        <label className="flex items-start gap-3 text-sm font-medium text-slate-200">
                          <input
                            name="autoDeploy"
                            type="checkbox"
                            defaultChecked={site?.auto_deploy === 1}
                            className={checkClass}
                          />
                          <span>
                            This site deploys by itself after a merge
                            <span className={hintClass}>
                              Leave off until Workers Builds is connected to the
                              repository. While off, a publish tells you to
                              deploy.
                            </span>
                          </span>
                        </label>
                        <label className="flex items-start gap-3 text-sm font-medium text-slate-200">
                          <input
                            name="show"
                            type="checkbox"
                            defaultChecked={shown}
                            className={checkClass}
                          />
                          <span>
                            Show the Site editor box
                            <span className={hintClass}>
                              On their dashboard, under their projects.
                            </span>
                          </span>
                        </label>
                      </PortalForm>
                    </div>

                    {site && (
                      <div>
                        <h3 className={subheadClass}>Test the connection</h3>
                        <p className="mt-1 text-xs leading-5 text-slate-400">
                          Reads the repository with the token. Nothing is
                          written.
                        </p>
                        <PortalForm
                          action={testClientSite}
                          submitLabel="Test connection"
                          busyLabel="Reading…"
                          resetOnSuccess={false}
                          compact
                          className="mt-3"
                        >
                          <input
                            type="hidden"
                            name="clientId"
                            value={client.id}
                          />
                        </PortalForm>
                      </div>
                    )}
                  </div>

                  <div className="space-y-6">
                    <div>
                      <h3 className={subheadClass}>AI apps they use</h3>
                      <p className="mt-1 text-xs leading-5 text-slate-400">
                        The steps for these show first on each of their
                        connectors.
                      </p>
                      <PortalForm
                        action={saveClientApps}
                        submitLabel="Save apps"
                        busyLabel="Saving…"
                        resetOnSuccess={false}
                        compact
                        className="mt-3"
                      >
                        <input
                          type="hidden"
                          name="clientId"
                          value={client.id}
                        />
                        <div className="flex flex-wrap gap-x-5 gap-y-2">
                          {AI_APPS.map((app) => (
                            <label
                              key={app.id}
                              className="flex items-center gap-2 text-sm font-medium text-slate-200"
                            >
                              <input
                                name={`app:${app.id}`}
                                type="checkbox"
                                defaultChecked={apps.includes(app.id)}
                                className="h-4 w-4 shrink-0 accent-plasma"
                              />
                              {app.label}
                            </label>
                          ))}
                        </div>
                      </PortalForm>
                    </div>

                    <div>
                      <h3 className={subheadClass}>Drafts</h3>
                      {drafts.length === 0 ? (
                        <p className="mt-2 text-sm text-slate-400">
                          No draft right now.
                        </p>
                      ) : (
                        <ul className="mt-3 space-y-3">
                          {drafts.map((change) => (
                            <li
                              key={change.id}
                              className="rounded-xl border border-white/10 bg-black/30 p-4"
                            >
                              <p className="text-sm font-semibold text-white">
                                {STATUS[change.status]}
                                <span className="ml-2 font-normal text-slate-400">
                                  {formatDay(
                                    dayIn(new Date(change.created_at)),
                                  )}
                                </span>
                              </p>
                              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-300">
                                {describe(change.summary).map((line) => (
                                  <li key={line} className="break-words">
                                    {line}
                                  </li>
                                ))}
                              </ul>
                              {noteOf(change.summary) && (
                                <p className="mt-2 break-words text-sm text-slate-400">
                                  Their note: {noteOf(change.summary)}
                                </p>
                              )}
                              <a
                                href={`https://github.com/${change.repo}/pull/${change.pr_number}`}
                                target="_blank"
                                rel="noreferrer"
                                className="mt-2 inline-block text-sm font-semibold text-plasma hover:underline"
                              >
                                Pull request #{change.pr_number}
                                <span className="sr-only">
                                  {' '}
                                  (opens in a new tab)
                                </span>
                              </a>
                              <div className="mt-3 flex flex-wrap gap-4">
                                <PortalForm
                                  action={decideSiteDraft}
                                  submitLabel="Publish it"
                                  busyLabel="Publishing…"
                                  resetOnSuccess={false}
                                  compact
                                >
                                  <input
                                    type="hidden"
                                    name="changeId"
                                    value={change.id}
                                  />
                                  <input
                                    type="hidden"
                                    name="decision"
                                    value="publish"
                                  />
                                </PortalForm>
                                <PortalForm
                                  action={decideSiteDraft}
                                  submitLabel="Decline"
                                  busyLabel="Declining…"
                                  resetOnSuccess={false}
                                  compact
                                >
                                  <input
                                    type="hidden"
                                    name="changeId"
                                    value={change.id}
                                  />
                                  <input
                                    type="hidden"
                                    name="decision"
                                    value="decline"
                                  />
                                </PortalForm>
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    {earlier.length > 0 && (
                      <div>
                        <h3 className={subheadClass}>Earlier changes</h3>
                        <ul className="mt-2 divide-y divide-white/[0.07]">
                          {earlier.map((change) => (
                            <li
                              key={change.id}
                              className="py-2.5 text-sm text-slate-300"
                            >
                              <p className="font-semibold text-slate-200">
                                {STATUS[change.status]}
                                {change.status === 'published' &&
                                  change.decided_by &&
                                  ` by ${change.decided_by === 'client' ? 'the client' : 'you'}`}
                                <span className="ml-2 font-normal text-slate-400">
                                  {formatDay(
                                    dayIn(
                                      new Date(
                                        change.decided_at ?? change.created_at,
                                      ),
                                    ),
                                  )}
                                </span>
                              </p>
                              <p className="mt-0.5 break-words text-slate-400">
                                {describe(change.summary).join(' · ')}
                              </p>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </div>
              </details>
            );
          })}
        </div>
      )}
    </section>
  );
}
