'use client';

import { useState, useTransition } from 'react';

import { setTaskDone } from '@/app/dashboard/task-actions';
import { taskGuide } from '@/lib/portal/assistant';
import { dayIn, formatDay } from '@/lib/portal/balance';
import type { TaskItem, TasksView } from '@/lib/portal/connections';
import type { ActionResult } from '@/lib/portal/shared';
import { cn } from '@/lib/utils';

import { ConnectPanel } from './ConnectPanel';
import { GuideSteps } from './GuideSteps';
import { CheckCircleIcon, ExternalLinkIcon } from './PortalIcons';

const labelClass =
  'font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-muted';

const buttonClass =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma focus-visible:ring-offset-2 focus-visible:ring-offset-void disabled:cursor-wait disabled:opacity-60';

const quietClass =
  'border border-white/15 text-silver hover:border-plasma/50 hover:text-plasma';

/** A connector the client can add to an AI app. */
export type Connector = {
  id: string;
  name: string;
  address: string;
  signIn: boolean;
};

/** Marks one task done, or takes that back. The task then moves lists. */
function TaskButton({
  task,
  done,
}: {
  task: TaskItem;
  /** What the click sets: true marks it done, false puts it back. */
  done: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [problem, setProblem] = useState('');
  const label = done ? 'Mark done' : 'Not done yet';

  return (
    <>
      <button
        type="button"
        disabled={pending}
        aria-busy={pending}
        onClick={() => {
          const form = new FormData();
          form.set('taskId', task.id);
          form.set('done', done ? '1' : '0');
          startTransition(async () => {
            let result: ActionResult;
            try {
              result = await setTaskDone(form);
            } catch {
              result = {
                ok: false,
                message:
                  'Something went wrong. Check your connection and retry.',
              };
            }
            setProblem(result.ok ? '' : result.message);
          });
        }}
        className={cn(
          buttonClass,
          done
            ? 'bg-plasma font-display text-void hover:bg-plasma/90'
            : quietClass,
        )}
      >
        <span>
          {pending ? 'Saving…' : label}
          <span className="sr-only">: {task.title}</span>
        </span>
      </button>
      {problem && (
        <p role="alert" className="w-full text-sm text-coral">
          {problem}
        </p>
      )}
    </>
  );
}

/** The steps for one task, closed until asked for. */
function TaskSteps({ task }: { task: TaskItem }) {
  const guide = taskGuide(task);
  return (
    <details className="mt-2 text-sm leading-6 text-slate-300">
      <summary className="inline-flex min-h-11 cursor-pointer items-center font-semibold text-plasma hover:text-silver focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma">
        How to do this
        <span className="sr-only">: {task.title}</span>
      </summary>
      <div className="space-y-2 pb-1">
        <GuideSteps steps={guide.steps} />
        {guide.note && (
          <p className="text-xs leading-5 text-muted">{guide.note}</p>
        )}
      </div>
    </details>
  );
}

/**
 * Where a client connects things: the tasks the studio assigned (the first are
 * Google Workspace ones), then each of their connectors with the steps for
 * every AI app. The studio assigns tasks in admin; the client marks them done.
 */
export function ConnectionsBox({
  tasks,
  connectors,
  uses = [],
}: {
  tasks: TasksView;
  connectors: Connector[];
  /** Ids of the AI apps this client uses. Their steps show first. */
  uses?: readonly string[];
}) {
  return (
    <section
      id="connections"
      aria-labelledby="connections-heading"
      className="scroll-mt-20 rounded-xl border border-white/[0.08] bg-card/85 p-6 backdrop-blur-md"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className={labelClass}>Connections</p>
          <h2
            id="connections-heading"
            className="mt-1 font-display text-lg font-semibold text-silver"
          >
            Connectors and apps
          </h2>
        </div>
        {tasks.total > 0 && (
          // Spoken when a task moves, so a click is confirmed without sight.
          <p
            role="status"
            className="rounded-md border border-white/15 bg-white/[0.05] px-2 py-1 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-slate-300"
          >
            {tasks.doneCount} of {tasks.total} done
          </p>
        )}
      </div>

      {tasks.total > 0 && (
        <div className="mt-5">
          <h3 className={labelClass}>To do</h3>
          {tasks.groups.length === 0 ? (
            <p className="mt-2 flex items-center gap-2 text-sm text-emerald">
              <CheckCircleIcon className="h-4 w-4 shrink-0" />
              Everything on your list is done.
            </p>
          ) : (
            tasks.groups.map((group) => (
              <div key={group.id} className="mt-3">
                <h4 className="text-sm font-semibold text-silver">
                  {group.label}
                </h4>
                <ul className="mt-2 space-y-2.5">
                  {group.items.map((task) => (
                    <li
                      key={task.id}
                      className="rounded-lg border border-white/10 bg-void/70 p-3.5"
                    >
                      <p className="break-words text-sm font-semibold text-silver">
                        {task.title}
                      </p>
                      {task.details && (
                        <p className="mt-1 whitespace-pre-line break-words text-sm leading-6 text-slate-300">
                          {task.details}
                        </p>
                      )}
                      <TaskSteps task={task} />
                      <div className="mt-2 flex flex-wrap items-center gap-2.5">
                        {task.link && (
                          <a
                            href={task.link}
                            target="_blank"
                            rel="noreferrer"
                            className={cn(buttonClass, quietClass)}
                          >
                            <span>
                              Open
                              <span className="sr-only">
                                : {task.title} (opens in a new tab)
                              </span>
                            </span>
                            <ExternalLinkIcon className="h-4 w-4" />
                          </a>
                        )}
                        <TaskButton task={task} done />
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}

          {tasks.done.length > 0 && (
            <details className="mt-4">
              <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold text-plasma hover:text-silver focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma">
                Done ({tasks.done.length})
              </summary>
              <ul className="mt-1 divide-y divide-white/[0.07]">
                {tasks.done.map((task) => (
                  <li
                    key={task.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-2.5"
                  >
                    <p className="flex min-w-0 items-start gap-2 text-sm text-slate-300">
                      <CheckCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-emerald" />
                      <span className="min-w-0 break-words">
                        {task.title}
                        <span className="block text-xs text-muted">
                          Done{' '}
                          {formatDay(dayIn(new Date(task.doneAt as string)))}
                          {task.doneBy === 'studio' &&
                            ', marked by Fee The Developer'}
                        </span>
                      </span>
                    </p>
                    {task.doneBy === 'client' && (
                      <TaskButton task={task} done={false} />
                    )}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}

      {tasks.total === 0 && connectors.length === 0 && (
        <p className="mt-3 text-sm leading-6 text-muted">
          Nothing to connect yet. Fee The Developer adds your tasks here.
        </p>
      )}

      {connectors.length > 0 && (
        <div className={tasks.total > 0 ? 'mt-6' : 'mt-5'}>
          <h3 className={labelClass}>AI apps</h3>
          <p className="mt-2 text-sm leading-6 text-slate-300">
            Add a connector to the AI app you use. Copy its address, pick your
            app, then follow that app&apos;s steps.
          </p>
          <ul className="mt-3 grid items-start gap-4 md:grid-cols-2">
            {connectors.map((connector) => (
              <li
                key={connector.id}
                className="min-w-0 rounded-lg border border-white/10 bg-void/70 p-4"
              >
                <h4 className="mb-3 break-words font-display text-base font-semibold text-silver">
                  {connector.name}
                </h4>
                <ConnectPanel
                  id={`connections-${connector.id}`}
                  name={connector.name}
                  address={connector.address}
                  signIn={connector.signIn}
                  uses={uses}
                  flush
                />
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="mt-4 text-xs leading-5 text-muted">
        Stuck on a step?{' '}
        <a
          href="#messages"
          className="font-semibold text-plasma hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma"
        >
          Send a message
        </a>
      </p>
    </section>
  );
}
