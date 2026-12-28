import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';

import { AdminBalances } from '@/components/portal/AdminBalances';
import { AdminBilling } from '@/components/portal/AdminBilling';
import { AdminConnections } from '@/components/portal/AdminConnections';
import { AdminServices } from '@/components/portal/AdminServices';
import { AdminShell } from '@/components/portal/AdminShell';
import { AdminSiteEditor } from '@/components/portal/AdminSiteEditor';
import { AdminSiteTools } from '@/components/portal/AdminSiteTools';
import { MessageThread } from '@/components/portal/MessageThread';
import {
  PortalForm,
  fieldClass,
  labelClass,
} from '@/components/portal/PortalForm';
import { PortalUploadForm } from '@/components/portal/PortalUploadForm';
import { getSiteEditorToken } from '@/lib/db';
import type { PortalMessageRow } from '@/lib/db/types';
import { dayIn } from '@/lib/portal/balance';
import { loadAdminBillingView } from '@/lib/portal/billing-deps';
import { adminNav } from '@/lib/portal/nav';
import { loadAdminSiteTools } from '@/lib/portal/site-sync';
import {
  getPortalViewer,
  loadAdminBalances,
  loadAdminConnections,
  loadAdminMessages,
  loadAdminOverview,
  loadAdminServices,
  loadAdminSiteEditor,
} from '@/lib/portal/server';
import {
  PRIORITY_LABELS,
  PROJECT_STAGES,
  REQUEST_STATUS_LABELS,
  UPDATE_KIND_LABELS,
  UPLOAD_ACCEPT,
  formatBytes,
} from '@/lib/portal/shared';

import {
  createPortalClient,
  createPortalProject,
  markClientMessagesRead,
  postPortalUpdate,
  sendStudioMessage,
  updateChangeRequest,
  updatePortalProject,
} from './actions';

export const metadata: Metadata = {
  title: 'Studio Admin',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

const panel = 'rounded-3xl border border-white/10 bg-white/[0.04] p-6';
const eyebrow = 'text-xs uppercase tracking-[0.22em] text-slate-400';

const hasClerkKeys = Boolean(
  process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY,
);

export default async function PortalAdminPage() {
  if (!hasClerkKeys) notFound();
  const viewer = await getPortalViewer();
  if (!viewer) redirect('/sign-in?redirect_url=/dashboard/admin');
  if (!viewer.isAdmin) notFound();

  const [
    overview,
    thread,
    services,
    plans,
    balances,
    connections,
    siteEditor,
    siteTools,
  ] = await Promise.all([
    loadAdminOverview(),
    loadAdminMessages(),
    loadAdminServices(),
    loadAdminBillingView(),
    loadAdminBalances(),
    loadAdminConnections(),
    loadAdminSiteEditor(),
    loadAdminSiteTools(),
  ]);
  if (!overview) {
    return (
      <AdminShell page="inbox" nav={[]}>
        <main id="main-content" className="shell flex-1 py-16">
          <h1 className="text-3xl font-semibold text-white">Studio admin</h1>
          <p className="mt-4 text-slate-300">
            The client portal database is not reachable. Check the D1 `DB`
            binding in wrangler.jsonc and that the migrations in /migrations
            have been applied.
          </p>
        </main>
      </AdminShell>
    );
  }

  const { clients, projects, requests, files } = overview;
  const clientName = new Map(clients.map((c) => [c.id, c.display_name]));
  const projectLabel = (id: string) => {
    const project = projects.find((p) => p.id === id);
    return project
      ? `${clientName.get(project.client_id) ?? 'Client'} · ${project.name}`
      : 'Unknown project';
  };
  const openRequests = requests.filter(
    (r) => r.status !== 'done' && r.status !== 'declined',
  );
  const projectNames = new Map(projects.map((p) => [p.id, p.name]));

  // Inbox: one conversation per client, unread first, then most recent.
  const messagesByClient = new Map<string, PortalMessageRow[]>();
  for (const message of thread.messages) {
    const list = messagesByClient.get(message.client_id) ?? [];
    list.push(message);
    messagesByClient.set(message.client_id, list);
  }
  const unreadFor = (clientId: string) =>
    (messagesByClient.get(clientId) ?? []).filter(
      (m) => m.author === 'client' && !m.read_at,
    ).length;
  const lastAt = (clientId: string) =>
    messagesByClient.get(clientId)?.[0]?.created_at ?? '';
  const inbox = clients
    .filter((c) => c.active || messagesByClient.has(c.id))
    .map((c) => ({ client: c, unread: unreadFor(c.id), last: lastAt(c.id) }))
    .sort(
      (a, b) =>
        Number(b.unread > 0) - Number(a.unread > 0) ||
        b.last.localeCompare(a.last),
    );
  const unreadTotal = inbox.reduce((sum, row) => sum + row.unread, 0);

  const projectSelect = (
    <label className={labelClass}>
      Project
      <select name="projectId" required className={fieldClass}>
        {projects.map((project) => (
          <option key={project.id} value={project.id}>
            {projectLabel(project.id)}
          </option>
        ))}
      </select>
    </label>
  );

  const nav = adminNav({
    page: 'home',
    unread: unreadTotal,
    openRequests: openRequests.length,
    plans: plans !== null,
    files: files.length > 0,
  });
  const content = (
    <main id="main-content" className="flex-1">
      <section className="border-b border-white/10">
        <div className="shell flex flex-wrap items-end justify-between gap-4 py-10">
          <div>
            <p className="text-xs uppercase tracking-[0.22em] text-redglow">
              Studio admin
            </p>
            <h1 className="mt-3 text-4xl font-semibold text-white">
              Client portal
            </h1>
            <p className="mt-3 text-slate-300">
              {clients.length} clients · {projects.length} projects ·{' '}
              {openRequests.length} open requests · {unreadTotal} unread
              messages
            </p>
          </div>
        </div>
      </section>

      <div className="shell grid gap-6 py-8 lg:grid-cols-2">
        <section
          id="messages"
          aria-labelledby="messages-heading"
          className={`${panel} scroll-mt-24 lg:col-span-2`}
        >
          <p className={eyebrow}>Client hub</p>
          <h2
            id="messages-heading"
            className="mt-2 text-2xl font-semibold text-white"
          >
            Messages
          </h2>
          {!thread.ready ? (
            <p className="mt-4 text-sm text-slate-400">
              Messaging is off until migration 0003_portal_messages.sql is
              applied to the D1 database.
            </p>
          ) : inbox.length === 0 ? (
            <p className="mt-4 text-sm text-slate-400">
              Attach a client to start a conversation.
            </p>
          ) : (
            <ul className="mt-5 space-y-3">
              {inbox.map(({ client, unread, last }) => {
                const clientProjects = projects.filter(
                  (p) => p.client_id === client.id,
                );
                return (
                  <li key={client.id}>
                    <details
                      open={unread > 0}
                      className="rounded-2xl border border-white/10 bg-black/25 p-5"
                    >
                      <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-3">
                        <span className="font-semibold text-white">
                          {client.display_name}
                          {client.company && (
                            <span className="font-normal text-slate-400">
                              {' '}
                              · {client.company}
                            </span>
                          )}
                        </span>
                        <span className="flex items-center gap-3 text-xs text-slate-400">
                          {last
                            ? new Date(last).toLocaleString('en-US', {
                                timeZone: 'America/Chicago',
                              })
                            : 'No messages yet'}
                          {unread > 0 && (
                            <span className="rounded-full bg-greenglow/15 px-2.5 py-1 font-semibold text-greenglow">
                              {unread} unread
                            </span>
                          )}
                        </span>
                      </summary>
                      <MessageThread
                        messages={messagesByClient.get(client.id) ?? []}
                        viewer="studio"
                        clientLabel={client.display_name}
                        projectNames={projectNames}
                        emptyText="No messages yet. Write the first one below."
                      />
                      <PortalForm
                        action={sendStudioMessage}
                        submitLabel="Send reply"
                        compact
                        className="mt-4"
                      >
                        <input
                          type="hidden"
                          name="clientId"
                          value={client.id}
                        />
                        {clientProjects.length > 0 && (
                          <label className={labelClass}>
                            About
                            <select
                              name="projectId"
                              defaultValue=""
                              className={fieldClass}
                            >
                              <option value="">General</option>
                              {clientProjects.map((project) => (
                                <option key={project.id} value={project.id}>
                                  {project.name}
                                </option>
                              ))}
                            </select>
                          </label>
                        )}
                        <label className={labelClass}>
                          Reply
                          <textarea
                            name="body"
                            required
                            maxLength={4000}
                            rows={3}
                            className={fieldClass}
                          />
                        </label>
                      </PortalForm>
                      {unread > 0 && (
                        <PortalForm
                          action={markClientMessagesRead}
                          submitLabel="Mark read"
                          busyLabel="Saving…"
                          compact
                          className="mt-3"
                        >
                          <input
                            type="hidden"
                            name="clientId"
                            value={client.id}
                          />
                        </PortalForm>
                      )}
                    </details>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section
          id="requests"
          aria-labelledby="queue-heading"
          className={`${panel} scroll-mt-24 lg:col-span-2`}
        >
          <p className={eyebrow}>Queue</p>
          <h2
            id="queue-heading"
            className="mt-2 text-2xl font-semibold text-white"
          >
            Change requests
          </h2>
          {requests.length === 0 ? (
            <p className="mt-4 text-sm text-slate-400">No requests yet.</p>
          ) : (
            <ul className="mt-5 space-y-4">
              {requests.map((request) => {
                const attachments = files.filter(
                  (f) => f.change_request_id === request.id,
                );
                return (
                  <li
                    key={request.id}
                    className="rounded-2xl border border-white/10 bg-black/25 p-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs text-slate-400">
                          {projectLabel(request.project_id)} ·{' '}
                          {new Date(request.created_at).toLocaleString(
                            'en-US',
                            {
                              timeZone: 'America/Chicago',
                            },
                          )}
                        </p>
                        <h3 className="mt-1 font-semibold text-white">
                          {request.title}
                        </h3>
                      </div>
                      <span
                        className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                          request.priority === 'urgent' ||
                          request.priority === 'high'
                            ? 'border-redglow/40 text-redglow'
                            : 'border-white/15 text-slate-300'
                        }`}
                      >
                        {PRIORITY_LABELS[request.priority]}
                      </span>
                    </div>
                    <p className="mt-2 whitespace-pre-line text-sm leading-6 text-slate-300">
                      {request.details}
                    </p>
                    {request.page_url && (
                      <p className="mt-2 break-all text-xs text-slate-400">
                        Page: {request.page_url}
                      </p>
                    )}
                    {attachments.length > 0 && (
                      <ul className="mt-3 flex flex-wrap gap-2">
                        {attachments.map((file) => (
                          <li key={file.id}>
                            {file.downloadUrl ? (
                              <a
                                href={file.downloadUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="rounded-full border border-white/10 px-3 py-1 text-xs text-cyan hover:text-white"
                              >
                                {file.file_name}
                              </a>
                            ) : (
                              <span className="text-xs text-slate-500">
                                {file.file_name}
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                    <PortalForm
                      action={updateChangeRequest}
                      submitLabel="Save"
                      busyLabel="Saving…"
                      resetOnSuccess={false}
                      compact
                      className="mt-4"
                    >
                      <input
                        type="hidden"
                        name="requestId"
                        value={request.id}
                      />
                      <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
                        <label className={labelClass}>
                          Status
                          <select
                            name="status"
                            defaultValue={request.status}
                            className={fieldClass}
                          >
                            {Object.entries(REQUEST_STATUS_LABELS).map(
                              ([id, label]) => (
                                <option key={id} value={id}>
                                  {label}
                                </option>
                              ),
                            )}
                          </select>
                        </label>
                        <label className={labelClass}>
                          Note to client
                          <input
                            name="studioNote"
                            defaultValue={request.studio_note ?? ''}
                            maxLength={2000}
                            className={fieldClass}
                          />
                        </label>
                      </div>
                    </PortalForm>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section
          id="post-update"
          aria-labelledby="update-heading"
          className={`${panel} scroll-mt-24`}
        >
          <p className={eyebrow}>Keep them posted</p>
          <h2
            id="update-heading"
            className="mt-2 text-2xl font-semibold text-white"
          >
            Post an update
          </h2>
          {projects.length === 0 ? (
            <p className="mt-4 text-sm text-slate-400">
              Create a project first.
            </p>
          ) : (
            <PortalForm
              action={postPortalUpdate}
              submitLabel="Post update"
              className="mt-5"
            >
              {projectSelect}
              <label className={labelClass}>
                Type
                <select
                  name="kind"
                  defaultValue="update"
                  className={fieldClass}
                >
                  {Object.entries(UPDATE_KIND_LABELS).map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className={labelClass}>
                Title
                <input
                  name="title"
                  required
                  maxLength={200}
                  className={fieldClass}
                />
              </label>
              <label className={labelClass}>
                Message
                <textarea
                  name="body"
                  required
                  rows={5}
                  maxLength={5000}
                  className={fieldClass}
                />
              </label>
            </PortalForm>
          )}
        </section>

        <section
          id="share-files"
          aria-labelledby="share-heading"
          className={`${panel} scroll-mt-24`}
        >
          <p className={eyebrow}>Deliverables</p>
          <h2
            id="share-heading"
            className="mt-2 text-2xl font-semibold text-white"
          >
            Share files with a client
          </h2>
          {projects.length === 0 ? (
            <p className="mt-4 text-sm text-slate-400">
              Create a project first.
            </p>
          ) : (
            <PortalUploadForm
              fileField="files"
              uploadedBy="studio"
              submitLabel="Upload"
              className="mt-5"
            >
              {projectSelect}
              <label className={labelClass}>
                Files
                <input
                  name="files"
                  type="file"
                  multiple
                  required
                  accept={UPLOAD_ACCEPT}
                  className={fieldClass}
                />
              </label>
              <label className={labelClass}>
                Note
                <input name="note" maxLength={500} className={fieldClass} />
              </label>
            </PortalUploadForm>
          )}
        </section>

        <section
          id="projects"
          aria-labelledby="projects-heading"
          className={`${panel} scroll-mt-24 lg:col-span-2`}
        >
          <p className={eyebrow}>Projects</p>
          <h2
            id="projects-heading"
            className="mt-2 text-2xl font-semibold text-white"
          >
            Stage, site, analytics, Drive, and next milestone
          </h2>
          <ul className="mt-5 grid gap-4 md:grid-cols-2">
            {projects.map((project) => (
              <li
                key={project.id}
                className="rounded-2xl border border-white/10 bg-black/25 p-5"
              >
                <h3 className="font-semibold text-white">
                  {projectLabel(project.id)}
                </h3>
                <PortalForm
                  action={updatePortalProject}
                  submitLabel="Save project"
                  busyLabel="Saving…"
                  resetOnSuccess={false}
                  compact
                  className="mt-3"
                >
                  <input type="hidden" name="projectId" value={project.id} />
                  <label className={labelClass}>
                    Stage
                    <select
                      name="status"
                      defaultValue={project.status}
                      className={fieldClass}
                    >
                      {PROJECT_STAGES.map((stage) => (
                        <option key={stage.id} value={stage.id}>
                          {stage.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className={labelClass}>
                    Website link
                    <input
                      name="siteUrl"
                      type="url"
                      defaultValue={project.site_url ?? ''}
                      placeholder="https://"
                      className={fieldClass}
                    />
                  </label>
                  <label className={labelClass}>
                    Analytics site tag
                    <input
                      name="analyticsSiteTag"
                      defaultValue={project.analytics_site_tag ?? ''}
                      placeholder="32 characters, from Cloudflare Web Analytics"
                      maxLength={32}
                      spellCheck={false}
                      className={fieldClass}
                    />
                  </label>
                  <label className={labelClass}>
                    Client&apos;s Drive folder
                    <input
                      name="driveFolderUrl"
                      type="url"
                      defaultValue={project.drive_folder_url ?? ''}
                      placeholder="https://drive.google.com/drive/folders/…"
                      className={fieldClass}
                    />
                  </label>
                  <div className="grid gap-3 sm:grid-cols-[1fr_160px]">
                    <label className={labelClass}>
                      Next milestone
                      <input
                        name="nextMilestone"
                        defaultValue={project.next_milestone ?? ''}
                        maxLength={200}
                        className={fieldClass}
                      />
                    </label>
                    <label className={labelClass}>
                      Target date
                      <input
                        name="nextMilestoneDue"
                        type="date"
                        defaultValue={project.next_milestone_due ?? ''}
                        className={fieldClass}
                      />
                    </label>
                  </div>
                </PortalForm>
              </li>
            ))}
          </ul>
        </section>

        <AdminServices
          clients={clients}
          services={services}
          className={panel}
          eyebrowClassName={eyebrow}
        />

        {plans && (
          <AdminBilling
            {...plans}
            clients={clients}
            services={services ?? []}
            className={panel}
            eyebrowClassName={eyebrow}
          />
        )}

        <AdminBalances
          clients={clients}
          data={balances}
          today={dayIn(new Date())}
          className={panel}
          eyebrowClassName={eyebrow}
        />

        <AdminConnections
          clients={clients}
          data={connections}
          className={panel}
          eyebrowClassName={eyebrow}
        />

        <AdminSiteEditor
          clients={clients}
          data={siteEditor}
          tokenSet={getSiteEditorToken() !== null}
          className={panel}
          eyebrowClassName={eyebrow}
        />

        <AdminSiteTools
          clients={clients}
          data={siteTools}
          className={panel}
          eyebrowClassName={eyebrow}
        />

        <section
          id="attach-client"
          aria-labelledby="client-heading"
          className={`${panel} scroll-mt-24`}
        >
          <p className={eyebrow}>Access</p>
          <h2
            id="client-heading"
            className="mt-2 text-2xl font-semibold text-white"
          >
            Attach a client
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-400">
            The client signs up at /sign-up with this exact email. Once Clerk
            verifies it, their dashboard connects automatically.
          </p>
          <PortalForm
            action={createPortalClient}
            submitLabel="Save client"
            className="mt-5"
          >
            <label className={labelClass}>
              Email
              <input
                name="email"
                type="email"
                required
                className={fieldClass}
              />
            </label>
            <label className={labelClass}>
              Name
              <input
                name="displayName"
                required
                maxLength={200}
                className={fieldClass}
              />
            </label>
            <label className={labelClass}>
              Business
              <input name="company" maxLength={200} className={fieldClass} />
            </label>
            <label className={labelClass}>
              Priority requests
              <select name="tier" defaultValue="premium" className={fieldClass}>
                <option value="premium">On: can mark a request urgent</option>
                <option value="standard">Off</option>
              </select>
            </label>
          </PortalForm>
          <ul className="mt-6 divide-y divide-white/10 text-sm">
            {clients.map((client) => (
              <li
                key={client.id}
                className="flex flex-wrap justify-between gap-2 py-2.5"
              >
                <span className="text-white">
                  {client.display_name}
                  <span className="block text-xs text-slate-400">
                    {client.email}
                  </span>
                </span>
                <span className="text-xs text-slate-400">
                  Priority requests {client.tier === 'premium' ? 'on' : 'off'} ·{' '}
                  {client.clerk_user_id ? 'signed in' : 'not signed in yet'}
                  {client.active ? '' : ' · inactive'}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section
          id="new-project"
          aria-labelledby="new-project-heading"
          className={`${panel} scroll-mt-24`}
        >
          <p className={eyebrow}>Setup</p>
          <h2
            id="new-project-heading"
            className="mt-2 text-2xl font-semibold text-white"
          >
            Open a project
          </h2>
          {clients.length === 0 ? (
            <p className="mt-4 text-sm text-slate-400">
              Attach a client first.
            </p>
          ) : (
            <PortalForm
              action={createPortalProject}
              submitLabel="Create project"
              className="mt-5"
            >
              <label className={labelClass}>
                Client
                <select name="clientId" required className={fieldClass}>
                  {clients.map((client) => (
                    <option key={client.id} value={client.id}>
                      {client.display_name} ({client.email})
                    </option>
                  ))}
                </select>
              </label>
              <label className={labelClass}>
                Project name
                <input
                  name="name"
                  required
                  maxLength={200}
                  className={fieldClass}
                />
              </label>
              <label className={labelClass}>
                Website link
                <input
                  name="siteUrl"
                  type="url"
                  placeholder="https://"
                  className={fieldClass}
                />
              </label>
              <label className={labelClass}>
                Analytics site tag{' '}
                <span className="font-normal text-slate-400">(optional)</span>
                <input
                  name="analyticsSiteTag"
                  placeholder="32 characters, from Cloudflare Web Analytics"
                  maxLength={32}
                  spellCheck={false}
                  className={fieldClass}
                />
              </label>
              <label className={labelClass}>
                Client&apos;s Drive folder{' '}
                <span className="font-normal text-slate-400">(optional)</span>
                <input
                  name="driveFolderUrl"
                  type="url"
                  placeholder="https://drive.google.com/drive/folders/…"
                  className={fieldClass}
                />
              </label>
              <label className={labelClass}>
                Stage
                <select
                  name="status"
                  defaultValue="discovery"
                  className={fieldClass}
                >
                  {PROJECT_STAGES.map((stage) => (
                    <option key={stage.id} value={stage.id}>
                      {stage.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className={labelClass}>
                Summary for the client
                <textarea
                  name="summary"
                  rows={3}
                  maxLength={2000}
                  className={fieldClass}
                />
              </label>
            </PortalForm>
          )}
          {files.length > 0 && (
            <div id="recent-files" className="mt-8 scroll-mt-24">
              <h3 className="text-sm font-semibold text-white">Recent files</h3>
              <ul className="mt-2 divide-y divide-white/10 text-sm">
                {files.slice(0, 10).map((file) => (
                  <li key={file.id} className="flex justify-between gap-3 py-2">
                    <span className="min-w-0 truncate text-slate-300">
                      {file.file_name}
                      <span className="block text-xs text-slate-500">
                        {projectLabel(file.project_id)} · {file.uploaded_by} ·{' '}
                        {formatBytes(file.size_bytes)}
                      </span>
                    </span>
                    {file.downloadUrl && (
                      <a
                        href={file.downloadUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="shrink-0 text-cyan hover:text-white"
                      >
                        Download
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>
    </main>
  );

  return (
    <AdminShell page="home" nav={nav}>
      {content}
    </AdminShell>
  );
}
