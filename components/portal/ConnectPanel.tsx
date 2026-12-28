'use client';

import { appGuides, type AppGuide } from '@/lib/portal/ai-app-steps';
import { cn } from '@/lib/utils';

import { CopyBlock, GuideSteps } from './GuideSteps';
import { ChevronDownIcon } from './PortalIcons';

/** One AI app: closed until picked, so five apps stay a short list. */
function AppSteps({
  app,
  connector,
  yours,
}: {
  app: AppGuide;
  connector: string;
  /** The studio marked this as an app the client uses. */
  yours: boolean;
}) {
  return (
    <details className="group rounded-lg border border-white/[0.08] bg-void/60">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-lg px-3 text-sm font-semibold text-silver transition hover:text-plasma focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma [&::-webkit-details-marker]:hidden">
        <span className="flex flex-wrap items-center gap-2">
          <span>
            {app.label}
            <span className="sr-only"> steps for {connector}</span>
          </span>
          {yours && (
            <span className="rounded border border-plasma/35 bg-plasma/10 px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-plasma">
              You use this
            </span>
          )}
        </span>
        <ChevronDownIcon className="h-4 w-4 shrink-0 text-muted transition-transform group-open:rotate-180 motion-reduce:transition-none" />
      </summary>
      <div className="space-y-2 border-t border-white/[0.08] px-3 py-3">
        <GuideSteps steps={app.steps} />
        <p className="text-xs leading-5 text-muted">{app.note}</p>
      </div>
    </details>
  );
}

/**
 * A connector's address and the steps to add it to each AI app. The steps are
 * in lib/portal/ai-app-steps.ts.
 *
 * `uses` lists the apps the studio marked for this client (ids from AI_APPS in
 * lib/portal/site-editor.ts). Those show first.
 */
export function ConnectPanel({
  id,
  name,
  address,
  signIn,
  flush = false,
  uses = [],
}: {
  id: string;
  name: string;
  address: string;
  signIn: boolean;
  /** No rule above it, for a panel that is not under a button. */
  flush?: boolean;
  /** Ids of the AI apps this client uses. Their steps show first. */
  uses?: readonly string[];
}) {
  const apps = appGuides({ name, address, signIn });
  const isYours = (app: AppGuide) => uses.includes(app.id);
  const ordered = [
    ...apps.filter(isYours),
    ...apps.filter((app) => !isYours(app)),
  ];

  return (
    <div
      id={id}
      className={cn(
        'space-y-4 text-sm leading-6 text-slate-300',
        !flush && 'border-t border-white/[0.08] pt-4',
      )}
    >
      <div>
        <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
          Server address
        </p>
        <CopyBlock what="Address" text={address} about={`for ${name}`} />
      </div>

      <div className="space-y-2">
        <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
          Pick your AI app
        </p>
        {ordered.map((app) => (
          <AppSteps
            key={app.id}
            app={app}
            connector={name}
            yours={isYours(app)}
          />
        ))}
      </div>
    </div>
  );
}
