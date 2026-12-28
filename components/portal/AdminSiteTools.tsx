import {
  connectClientSite,
  resendClientSite,
  saveClientSiteTools,
} from '@/app/dashboard/admin/site-tool-actions';
import {
  PortalForm,
  fieldClass,
  labelClass,
} from '@/components/portal/PortalForm';
import type { PortalClientRow } from '@/lib/db/types';
import type { AdminSiteTools as AdminSiteToolsData } from '@/lib/portal/site-sync';
import {
  siteToolsView,
  storedReport,
  type SiteToolLine,
} from '@/lib/portal/site-tools';

const subheadClass = 'text-sm font-semibold text-white';
const noteClass = 'text-xs leading-5 text-slate-400';

const host = (origin: string) => origin.replace(/^https:\/\//, '');

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-US', {
    timeZone: 'America/Chicago',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

/** Where a tool stands at the site, in a few words. */
function atSite(tool: SiteToolLine): string {
  if (!tool.on) return 'Off on the site';
  if (!tool.ready) return `On, still needs ${tool.needs ?? 'setting up'}`;
  return 'On and ready';
}

/**
 * Admin: the tools on a client's own website. The site says what it has; the
 * studio ticks what is on; each save is signed and sent to the site.
 */
export function AdminSiteTools({
  clients,
  data,
  className,
  eyebrowClassName,
}: {
  clients: PortalClientRow[];
  data: AdminSiteToolsData | null;
  className: string;
  eyebrowClassName: string;
}) {
  const siteFor = (clientId: string) =>
    data?.sites.find((row) => row.client_id === clientId);
  const connected = clients.filter((client) => siteFor(client.id));
  const unconnected = clients.filter((client) => !siteFor(client.id));

  return (
    <section
      id="client-site-tools"
      aria-labelledby="client-site-tools-heading"
      className={`${className} scroll-mt-24 lg:col-span-2`}
    >
      <p className={eyebrowClassName}>Per client</p>
      <h2
        id="client-site-tools-heading"
        className="mt-2 text-2xl font-semibold text-white"
      >
        Client site tools
      </h2>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">
        The tools on a client&apos;s own website. The site says which tools it
        has, you tick the ones this client gets, and each save is signed and
        sent to the site. Tools marked always on, such as Google Workspace, are
        on for every client.
      </p>

      {!data ? (
        <p className="mt-4 text-sm text-coral">
          Client sites could not be read. This needs database update 0011
          (0011_client_site_tools.sql).
        </p>
      ) : clients.length === 0 ? (
        <p className="mt-4 text-sm text-slate-400">Attach a client first.</p>
      ) : (
        <>
          {!data.canSend && (
            <p className="mt-4 text-sm text-coral">
              Nothing can be sent yet. The PORTAL_SITE_SYNC_PRIVATE_KEY Worker
              secret is not set (scripts/site-sync-key.mjs).
            </p>
          )}
          <div className="mt-5 grid items-start gap-6 lg:grid-cols-2">
            <div>
              <h3 className={subheadClass}>Connect a site</h3>
              {unconnected.length === 0 ? (
                <p className="mt-3 text-sm text-slate-400">
                  Every client has a site connected. Change one from the list.
                </p>
              ) : (
                <PortalForm
                  action={connectClientSite}
                  submitLabel="Connect"
                  busyLabel="Asking the site…"
                  className="mt-3"
                >
                  <label className={labelClass}>
                    Client
                    {/* No default: tools sent to the wrong site turn things
                        on for another company. */}
                    <select
                      name="clientId"
                      required
                      defaultValue=""
                      className={fieldClass}
                    >
                      <option value="">Pick a client</option>
                      {unconnected.map((client) => (
                        <option key={client.id} value={client.id}>
                          {client.display_name} ({client.email})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className={labelClass}>
                    Site address
                    <input
                      name="origin"
                      required
                      inputMode="url"
                      placeholder="https://example.com"
                      className={fieldClass}
                    />
                    <span className={`mt-1 block font-normal ${noteClass}`}>
                      The site alone, with no page after it. The site has to
                      hold this dashboard&apos;s public key before it answers.
                    </span>
                  </label>
                </PortalForm>
              )}
            </div>

            <div className="space-y-3">
              <h3 className={subheadClass}>Sites</h3>
              {connected.length === 0 && (
                <p className="text-sm text-slate-400">
                  No client site is connected yet.
                </p>
              )}
              {connected.map((client) => {
                const site = siteFor(client.id)!;
                const report = storedReport(site);
                const view = report ? siteToolsView(site, report) : null;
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
                        <span className="text-slate-400">
                          {' '}
                          · {client.company}
                        </span>
                      )}
                      <span className="mt-1 block text-xs tabular-nums text-slate-400">
                        {host(site.origin)}
                        {view
                          ? ` · ${view.onCount} of ${view.addOnCount} add-ons on · ${
                              view.delivered
                                ? 'the site has this list'
                                : site.seq === 0
                                  ? 'nothing sent yet'
                                  : 'the site does not have this list'
                            }${view.waiting ? ` · ${view.waiting} to set up on the site` : ''}`
                          : ' · the site has not answered yet'}
                      </span>
                    </summary>

                    <div className="mt-5 space-y-6">
                      {site.send_error && (
                        <p className="text-sm text-coral">
                          Last try
                          {site.sent_at ? `, ${when(site.sent_at)}` : ''}:{' '}
                          {site.send_error}
                        </p>
                      )}

                      {view ? (
                        <div>
                          <h4 className={subheadClass}>Tools</h4>
                          <PortalForm
                            action={saveClientSiteTools}
                            submitLabel="Save and send"
                            busyLabel="Sending…"
                            resetOnSuccess={false}
                            compact
                            className="mt-3"
                          >
                            <input
                              type="hidden"
                              name="clientId"
                              value={client.id}
                            />
                            {view.groups.map((group) => (
                              <fieldset key={group.label} className="space-y-2">
                                <legend className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                                  {group.label}
                                </legend>
                                {group.items.map((tool) => (
                                  <label
                                    key={tool.key}
                                    className="flex items-start gap-3 text-sm font-medium text-slate-200"
                                  >
                                    <input
                                      name="tool"
                                      value={tool.key}
                                      type="checkbox"
                                      defaultChecked={tool.ticked}
                                      disabled={tool.baseline}
                                      className="mt-0.5 h-4 w-4 shrink-0 accent-plasma"
                                    />
                                    <span className="min-w-0">
                                      {tool.name}
                                      <span
                                        className={`mt-0.5 block font-normal ${noteClass}`}
                                      >
                                        {tool.baseline
                                          ? 'Always on'
                                          : atSite(tool)}
                                        {tool.about ? ` · ${tool.about}` : ''}
                                      </span>
                                    </span>
                                  </label>
                                ))}
                              </fieldset>
                            ))}
                          </PortalForm>
                          <PortalForm
                            action={saveClientSiteTools}
                            submitLabel="Turn on every tool and send"
                            busyLabel="Sending…"
                            resetOnSuccess={false}
                            compact
                            className="mt-3"
                          >
                            <input
                              type="hidden"
                              name="clientId"
                              value={client.id}
                            />
                            <input type="hidden" name="all" value="on" />
                          </PortalForm>
                          <p className={`mt-2 ${noteClass}`}>
                            The site last answered
                            {site.reported_at
                              ? ` ${when(site.reported_at)}`
                              : ''}
                            . A tool that is on but still needs something is
                            waiting on a setting on the site itself.
                          </p>
                        </div>
                      ) : (
                        <p className="text-sm text-slate-400">
                          The site has not said what tools it has. Ask it once
                          it holds this dashboard&apos;s public key.
                        </p>
                      )}

                      <div className="grid gap-3 sm:grid-cols-2">
                        {view && site.seq > 0 && (
                          <PortalForm
                            action={resendClientSite}
                            submitLabel="Send again"
                            busyLabel="Sending…"
                            resetOnSuccess={false}
                            compact
                          >
                            <input
                              type="hidden"
                              name="clientId"
                              value={client.id}
                            />
                            <input type="hidden" name="what" value="list" />
                          </PortalForm>
                        )}
                        <PortalForm
                          action={resendClientSite}
                          submitLabel="Ask the site what it has"
                          busyLabel="Asking…"
                          resetOnSuccess={false}
                          compact
                        >
                          <input
                            type="hidden"
                            name="clientId"
                            value={client.id}
                          />
                          <input type="hidden" name="what" value="ask" />
                        </PortalForm>
                      </div>

                      <div>
                        <h4 className={subheadClass}>Change the address</h4>
                        <PortalForm
                          action={connectClientSite}
                          submitLabel="Save address"
                          busyLabel="Asking the site…"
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
                            Site address
                            <input
                              name="origin"
                              required
                              inputMode="url"
                              defaultValue={site.origin}
                              className={fieldClass}
                            />
                            <span
                              className={`mt-1 block font-normal ${noteClass}`}
                            >
                              A new address starts with no add-ons on. The old
                              site keeps the last list it was sent.
                            </span>
                          </label>
                        </PortalForm>
                      </div>
                    </div>
                  </details>
                );
              })}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
