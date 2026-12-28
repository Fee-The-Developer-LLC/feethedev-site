import {
  addClientLink,
  addClientTask,
  assignWorkspaceTasks,
  removeClientLink,
  removeClientTask,
  saveClientBoxes,
  setClientTaskStatus,
} from '@/app/dashboard/admin/connection-actions';
import {
  PortalForm,
  fieldClass,
  labelClass,
} from '@/components/portal/PortalForm';
import type { PortalClientRow } from '@/lib/db/types';
import { dayIn, formatDay } from '@/lib/portal/balance';
import {
  LINK_KINDS,
  TASK_TOPICS,
  WORKSPACE_TASKS,
  shownLink,
} from '@/lib/portal/connections';
import type { AdminConnections as AdminConnectionsData } from '@/lib/portal/server';

const optional = <span className="font-normal text-slate-400">(optional)</span>;

const subheadClass = 'text-sm font-semibold text-white';
const hintClass = 'mt-1 block text-xs font-normal leading-5 text-slate-400';
const checkClass = 'mt-0.5 h-4 w-4 shrink-0 accent-plasma';
const changeClass =
  'cursor-pointer text-xs font-semibold text-slate-300 hover:text-white';

const kindLabel = (kind: string) =>
  LINK_KINDS.find((item) => item.id === kind)?.label ?? 'Link';
const topicLabel = (topic: string) =>
  TASK_TOPICS.find((item) => item.id === topic)?.label ?? 'Other';

/**
 * Admin: the Links, Connections and Assistant boxes for one client, the links
 * in the first and the tasks in the second. Each is off until switched on.
 */
export function AdminConnections({
  clients,
  data,
  className,
  eyebrowClassName,
}: {
  clients: PortalClientRow[];
  data: AdminConnectionsData | null;
  className: string;
  eyebrowClassName: string;
}) {
  return (
    <section
      id="client-links"
      aria-labelledby="client-links-heading"
      className={`${className} scroll-mt-24 lg:col-span-2`}
    >
      <p className={eyebrowClassName}>Per client</p>
      <h2
        id="client-links-heading"
        className="mt-2 text-2xl font-semibold text-white"
      >
        Client links and connections
      </h2>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">
        Three more boxes for one client&apos;s dashboard, each off until you
        turn it on. Links shows their website and their social media and
        business profiles. Connections shows their connectors with the steps for
        Claude, ChatGPT, Gemini, Grok and Muse, and the tasks you assign here.
        The client marks a task done on their dashboard; the studio Chat space
        is told, and it shows here. Assistant shows what to do next and answers
        questions from the guides; one it has no guide for can be sent to you as
        a message.
      </p>

      {!data ? (
        <p className="mt-4 text-sm text-coral">
          Links and tasks could not be read. This needs database update 0009
          (0009_client_links_tasks.sql).
        </p>
      ) : clients.length === 0 ? (
        <p className="mt-4 text-sm text-slate-400">Attach a client first.</p>
      ) : (
        <div className="mt-5 space-y-3">
          {clients.map((client) => {
            const boxOn = (box: string) =>
              data.boxes.some(
                (row) => row.client_id === client.id && row.box === box,
              );
            const linksOn = boxOn('links');
            const connectionsOn = boxOn('connections');
            const assistantOn = boxOn('assistant');
            const links = data.links.filter(
              (row) => row.client_id === client.id,
            );
            const tasks = data.tasks.filter(
              (row) => row.client_id === client.id,
            );
            const tasksDone = tasks.filter((row) => row.done_at).length;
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
                    Links box {linksOn ? 'showing' : 'hidden'} · {links.length}{' '}
                    {links.length === 1 ? 'link' : 'links'} · Connections box{' '}
                    {connectionsOn ? 'showing' : 'hidden'} · Assistant{' '}
                    {assistantOn ? 'showing' : 'hidden'} · {tasksDone} of{' '}
                    {tasks.length} {tasks.length === 1 ? 'task' : 'tasks'} done
                  </span>
                </summary>

                <div className="mt-5 grid items-start gap-8 lg:grid-cols-2">
                  <div className="space-y-6">
                    <div>
                      <h3 className={subheadClass}>Boxes</h3>
                      <PortalForm
                        action={saveClientBoxes}
                        submitLabel="Save boxes"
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
                        <label className="flex items-start gap-3 text-sm font-medium text-slate-200">
                          <input
                            name="links"
                            type="checkbox"
                            defaultChecked={linksOn}
                            className={checkClass}
                          />
                          <span>
                            Show the Links box
                            <span className={hintClass}>
                              Their site link and the links below.
                            </span>
                          </span>
                        </label>
                        <label className="flex items-start gap-3 text-sm font-medium text-slate-200">
                          <input
                            name="connections"
                            type="checkbox"
                            defaultChecked={connectionsOn}
                            className={checkClass}
                          />
                          <span>
                            Show the Connections box
                            <span className={hintClass}>
                              Their connectors with each AI app&apos;s steps,
                              and the tasks on the right.
                            </span>
                          </span>
                        </label>
                        <label className="flex items-start gap-3 text-sm font-medium text-slate-200">
                          <input
                            name="assistant"
                            type="checkbox"
                            defaultChecked={assistantOn}
                            className={checkClass}
                          />
                          <span>
                            Show the Assistant
                            <span className={hintClass}>
                              What to do next, and a box to ask for steps.
                            </span>
                          </span>
                        </label>
                      </PortalForm>
                    </div>

                    <div>
                      <h3 className={subheadClass}>Links</h3>
                      <p className="mt-1 text-xs leading-5 text-slate-400">
                        The site link comes from their project and shows by
                        itself, once per site.
                      </p>
                      {links.length === 0 ? (
                        <p className="mt-2 text-sm text-slate-400">
                          None added yet.
                        </p>
                      ) : (
                        <ul className="mt-2 divide-y divide-white/10">
                          {links.map((row) => {
                            const name = row.label ?? kindLabel(row.kind);
                            return (
                              <li
                                key={row.id}
                                className="flex flex-wrap items-start justify-between gap-3 py-3"
                              >
                                <p className="min-w-0 text-sm text-slate-200">
                                  {name}
                                  {row.label && (
                                    <span className="text-slate-400">
                                      {' '}
                                      · {kindLabel(row.kind)}
                                    </span>
                                  )}
                                  <a
                                    href={row.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="block break-all text-xs text-plasma hover:underline"
                                  >
                                    {shownLink(row.url)}
                                    <span className="sr-only">
                                      {' '}
                                      (opens in a new tab)
                                    </span>
                                  </a>
                                </p>
                                <details className="text-right">
                                  <summary className={changeClass}>
                                    Remove
                                    <span className="sr-only">
                                      {' '}
                                      the link {name}
                                    </span>
                                  </summary>
                                  <PortalForm
                                    action={removeClientLink}
                                    submitLabel={`Remove ${name}`}
                                    busyLabel="Removing…"
                                    resetOnSuccess={false}
                                    compact
                                    className="mt-2"
                                  >
                                    <input
                                      type="hidden"
                                      name="linkId"
                                      value={row.id}
                                    />
                                  </PortalForm>
                                </details>
                              </li>
                            );
                          })}
                        </ul>
                      )}

                      <h4 className={`${subheadClass} mt-4`}>Add a link</h4>
                      <PortalForm
                        action={addClientLink}
                        submitLabel="Add link"
                        busyLabel="Adding…"
                        compact
                        className="mt-3"
                      >
                        <input
                          type="hidden"
                          name="clientId"
                          value={client.id}
                        />
                        <div className="grid gap-3 sm:grid-cols-2">
                          <label className={labelClass}>
                            Kind
                            <select
                              name="kind"
                              required
                              defaultValue=""
                              className={fieldClass}
                            >
                              <option value="">Pick a kind</option>
                              {LINK_KINDS.map((kind) => (
                                <option key={kind.id} value={kind.id}>
                                  {kind.label}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className={labelClass}>
                            Name {optional}
                            <input
                              name="label"
                              placeholder="Shop account"
                              className={fieldClass}
                            />
                          </label>
                        </div>
                        <label className={labelClass}>
                          Link
                          <input
                            name="url"
                            required
                            inputMode="url"
                            placeholder="https://"
                            className={fieldClass}
                          />
                          <span className={hintClass}>
                            The page the client should land on: their profile,
                            or the page where they manage it. Never a link with
                            a key or password in it.
                          </span>
                        </label>
                      </PortalForm>
                    </div>
                  </div>

                  <div className="space-y-6">
                    <div>
                      <h3 className={subheadClass}>Tasks</h3>
                      <p className="mt-1 text-xs leading-5 text-slate-400">
                        Shown in their Connections box, to do first.
                      </p>
                      {tasks.length === 0 ? (
                        <p className="mt-2 text-sm text-slate-400">
                          None assigned yet.
                        </p>
                      ) : (
                        <ul className="mt-2 divide-y divide-white/10">
                          {tasks.map((row) => (
                            <li
                              key={row.id}
                              className="flex flex-wrap items-start justify-between gap-3 py-3"
                            >
                              <p className="min-w-0 text-sm text-slate-200">
                                {row.title}
                                <span className="block text-xs text-slate-400">
                                  {topicLabel(row.topic)} ·{' '}
                                  {row.done_at
                                    ? `Done ${formatDay(dayIn(new Date(row.done_at)))} by ${row.done_by === 'client' ? 'the client' : 'the studio'}`
                                    : 'To do'}
                                  {row.link_url &&
                                    ` · ${shownLink(row.link_url)}`}
                                </span>
                              </p>
                              <details className="text-right">
                                <summary className={changeClass}>
                                  Change
                                  <span className="sr-only">
                                    {' '}
                                    the task {row.title}
                                  </span>
                                </summary>
                                <PortalForm
                                  action={setClientTaskStatus}
                                  submitLabel={
                                    row.done_at
                                      ? 'Put back on their list'
                                      : 'Mark done'
                                  }
                                  busyLabel="Saving…"
                                  resetOnSuccess={false}
                                  compact
                                  className="mt-2"
                                >
                                  <input
                                    type="hidden"
                                    name="taskId"
                                    value={row.id}
                                  />
                                  <input
                                    type="hidden"
                                    name="done"
                                    value={row.done_at ? '0' : '1'}
                                  />
                                </PortalForm>
                                <PortalForm
                                  action={removeClientTask}
                                  submitLabel="Remove task"
                                  busyLabel="Removing…"
                                  resetOnSuccess={false}
                                  compact
                                  className="mt-2"
                                >
                                  <input
                                    type="hidden"
                                    name="taskId"
                                    value={row.id}
                                  />
                                </PortalForm>
                              </details>
                            </li>
                          ))}
                        </ul>
                      )}
                      <p className="mt-2 text-xs leading-5 text-slate-400">
                        Remove takes a link or task off their dashboard and
                        keeps the record.
                      </p>
                    </div>

                    <div>
                      <h4 className={subheadClass}>
                        Assign Google Workspace tasks
                      </h4>
                      <p className="mt-1 text-xs leading-5 text-slate-400">
                        Tick the ones this client has to do. Each opens the
                        Google app named.
                      </p>
                      <PortalForm
                        action={assignWorkspaceTasks}
                        submitLabel="Assign ticked tasks"
                        busyLabel="Assigning…"
                        compact
                        className="mt-3"
                      >
                        <input
                          type="hidden"
                          name="clientId"
                          value={client.id}
                        />
                        {WORKSPACE_TASKS.map((preset) => {
                          const assigned = tasks.some(
                            (row) => row.preset === preset.key,
                          );
                          return (
                            <label
                              key={preset.key}
                              className="flex items-start gap-3 text-sm font-medium text-slate-200"
                            >
                              <input
                                name="preset"
                                type="checkbox"
                                value={preset.key}
                                disabled={assigned}
                                className={checkClass}
                              />
                              <span>
                                {preset.title}
                                <span className={hintClass}>
                                  {assigned
                                    ? 'Already on their list.'
                                    : `${preset.details} Opens ${shownLink(preset.link)}.`}
                                </span>
                              </span>
                            </label>
                          );
                        })}
                      </PortalForm>
                    </div>

                    <div>
                      <h4 className={subheadClass}>Add a task</h4>
                      <PortalForm
                        action={addClientTask}
                        submitLabel="Assign task"
                        busyLabel="Assigning…"
                        compact
                        className="mt-3"
                      >
                        <input
                          type="hidden"
                          name="clientId"
                          value={client.id}
                        />
                        <label className={labelClass}>
                          About
                          <select
                            name="topic"
                            required
                            defaultValue="google-workspace"
                            className={fieldClass}
                          >
                            {TASK_TOPICS.map((topic) => (
                              <option key={topic.id} value={topic.id}>
                                {topic.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className={labelClass}>
                          What the client has to do
                          <input
                            name="title"
                            required
                            placeholder="Accept the shared drive invite"
                            className={fieldClass}
                          />
                        </label>
                        <label className={labelClass}>
                          Details {optional}
                          <textarea
                            name="details"
                            rows={2}
                            className={fieldClass}
                          />
                        </label>
                        <label className={labelClass}>
                          Link {optional}
                          <input
                            name="link"
                            inputMode="url"
                            placeholder="https://"
                            className={fieldClass}
                          />
                          <span className={hintClass}>
                            Where the Open button sends them.
                          </span>
                        </label>
                      </PortalForm>
                    </div>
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
