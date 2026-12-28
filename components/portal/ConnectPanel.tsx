'use client';

import { Fragment, useRef, useState, type ReactNode } from 'react';

import { cn } from '@/lib/utils';

import { ChevronDownIcon } from './PortalIcons';

const linkClass =
  'text-plasma underline underline-offset-2 hover:text-silver focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma';

const copyButtonClass =
  'mt-2 inline-flex min-h-11 items-center rounded-lg border border-white/15 px-3.5 text-xs font-semibold text-silver transition hover:border-plasma/50 hover:text-plasma focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma';

function StepLink({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className={linkClass}>
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

/** One AI app: closed until picked, so five apps stay a short list. */
function AppSteps({
  app,
  connector,
  note,
  yours,
  children,
}: {
  app: string;
  connector: string;
  note: string;
  /** The studio marked this as an app the client uses. */
  yours: boolean;
  children?: ReactNode;
}) {
  return (
    <details className="group rounded-lg border border-white/[0.08] bg-void/60">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-lg px-3 text-sm font-semibold text-silver transition hover:text-plasma focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma [&::-webkit-details-marker]:hidden">
        <span className="flex flex-wrap items-center gap-2">
          <span>
            {app}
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
        {children && (
          <ol className="list-decimal space-y-1 pl-5">{children}</ol>
        )}
        <p className="text-xs leading-5 text-muted">{note}</p>
      </div>
    </details>
  );
}

/**
 * How to add an MCP server (a connector) to each AI app.
 *
 * Every step and limit was read from the vendor's own help page on the date
 * beside it. These pages change: read the page again before changing a step.
 *   Claude   https://support.claude.com/en/articles/11175166 (2026-12-27)
 *   ChatGPT  https://help.openai.com/en/articles/12584461 (2026-12-27). The
 *            names of the authentication choices are from
 *            https://developers.openai.com/api/docs/guides/developer-mode
 *            (2026-12-21); the help page does not name them.
 *   Gemini   https://support.google.com/gemini/answer/17209137 (2026-12-27)
 *   Grok     https://docs.grok.com/grok/connectors (2026-12-27)
 *   Muse     The exception. Meta's help page,
 *            https://www.meta.com/help/superintelligence/1687253048996149/,
 *            could not be opened by a tool on 2026-12-27. The steps here are
 *            what three independent guides agree on: ask Muse in a chat to
 *            add a custom connector, and give it the name, the address and
 *            the sign-in method. They were NOT checked in the Muse app. Try
 *            them there, and change them if Muse differs.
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
  const addressRef = useRef<HTMLElement>(null);
  const museRef = useRef<HTMLElement>(null);
  const [copyResult, setCopyResult] = useState('');
  const [museResult, setMuseResult] = useState('');

  const museMessage = [
    'Create a custom connector for a remote MCP server, then connect to it.',
    `Name: ${name}`,
    'Transport: streamable HTTP',
    `URL: ${address}`,
    `Sign-in: ${signIn ? 'OAuth' : 'none'}`,
  ].join('\n');

  const copyFrom = async (
    text: string,
    source: HTMLElement | null,
    what: string,
    report: (message: string) => void,
  ) => {
    try {
      await navigator.clipboard.writeText(text);
      report(`${what} copied.`);
    } catch {
      // Clipboard access can be blocked; select it so the client can copy it.
      if (source) window.getSelection()?.selectAllChildren(source);
      report(
        `Could not copy. The ${what.toLowerCase()} is selected, copy it by hand.`,
      );
    }
  };

  const apps: { id: string; panel: (yours: boolean) => ReactNode }[] = [
    {
      id: 'claude',
      panel: (yours) => (
        <AppSteps
          app="Claude"
          connector={name}
          yours={yours}
          note="Free Claude accounts can add one custom connector. On Team and Enterprise, an owner adds it first."
        >
          <li>
            Open{' '}
            <StepLink href="https://claude.ai/customize/connectors">
              Connectors
            </StepLink>
            .
          </li>
          <li>Select Add, then Add custom connector.</li>
          <li>Paste the address and select Continue.</li>
          <li>
            {signIn
              ? 'Keep the sign-in method Claude finds, select Add, then sign in when asked.'
              : 'Under Sign-in method choose No sign-in, then select Add.'}
          </li>
          <li>
            In a chat, select the plus button, then Connectors, and turn it on.
          </li>
        </AppSteps>
      ),
    },
    {
      id: 'chatgpt',
      panel: (yours) => (
        <AppSteps
          app="ChatGPT"
          connector={name}
          yours={yours}
          note="OpenAI lists this for Business, Enterprise and Edu plans, on the web only. A workspace admin may need to add it."
        >
          <li>
            On the web, open{' '}
            <StepLink href="https://chatgpt.com/plugins">Plugins</StepLink>.
          </li>
          <li>Select the plus button, then Add custom MCP server.</li>
          <li>Enter a name and paste the address under Connection.</li>
          <li>
            For authentication choose {signIn ? 'OAuth' : 'No authentication'}.
            Read the risk warning, check I understand and want to continue, then
            select Create as a plugin.
          </li>
          <li>
            Install the new plugin, start a chat, then type @ and pick it.
          </li>
        </AppSteps>
      ),
    },
    {
      id: 'gemini',
      panel: (yours) => (
        <AppSteps
          app="Gemini"
          connector={name}
          yours={yours}
          note="Google lists this for personal Google accounts only: 18 or over, in the US, in English, with History on. It does not work with a work or school account, so not with a Google Workspace address."
        >
          <li>
            On a computer, open{' '}
            <StepLink href="https://gemini.google.com">
              gemini.google.com
            </StepLink>
            .
          </li>
          <li>
            At the bottom, select Settings, then Connected Apps. If Connected
            Apps is not there, select Personal Intelligence first.
          </li>
          <li>
            Under Custom apps, use the Add a custom app link to get started
            field, or select Add a custom app.
          </li>
          <li>
            Paste the address, select Next, then follow the steps on screen
            {signIn ? ' and sign in when asked' : ''}.
          </li>
          <li>In a chat, type @ and pick the app.</li>
        </AppSteps>
      ),
    },
    {
      id: 'grok',
      panel: (yours) => (
        <AppSteps
          app="Grok"
          connector={name}
          yours={yours}
          note="Grok lists connectors for all Grok users. On Grok Business and Enterprise, a team admin sets a connector up first."
        >
          <li>
            Open{' '}
            <StepLink href="https://grok.com/connectors">
              grok.com/connectors
            </StepLink>
            .
          </li>
          <li>Select New Connector, then Custom.</li>
          <li>
            Paste the address
            {signIn ? ' and sign in when asked' : ''}.
          </li>
        </AppSteps>
      ),
    },
    {
      id: 'muse',
      panel: (yours) => (
        <AppSteps
          app="Muse"
          connector={name}
          yours={yours}
          note="We have not been able to check these steps in Muse itself. If Muse asks for something they do not cover, send Fee The Developer a message."
        >
          <li>Open Muse and start a new chat.</li>
          <li>
            Send Muse this message:
            <code
              ref={museRef}
              className="mt-1.5 block whitespace-pre-wrap break-all rounded-lg border border-white/10 bg-void/90 px-3 py-2 font-mono text-xs text-silver"
            >
              {museMessage}
            </code>
            <button
              type="button"
              onClick={() =>
                copyFrom(museMessage, museRef.current, 'Message', setMuseResult)
              }
              className={copyButtonClass}
            >
              Copy message
              <span className="sr-only"> for Muse, for {name}</span>
            </button>
            <span
              role="status"
              aria-live="polite"
              className="block text-xs text-muted"
            >
              {museResult}
            </span>
          </li>
          <li>
            {signIn
              ? 'When Muse shows the sign-in, sign in with your own account and approve.'
              : 'Approve the connector when Muse asks.'}
          </li>
          <li>Ask Muse to use {name}, to check it works.</li>
        </AppSteps>
      ),
    },
  ];
  const isYours = (appId: string) => uses.includes(appId);
  const ordered = [
    ...apps.filter((app) => isYours(app.id)),
    ...apps.filter((app) => !isYours(app.id)),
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
        <code
          ref={addressRef}
          className="mt-1.5 block break-all rounded-lg border border-white/10 bg-void/90 px-3 py-2 font-mono text-xs text-silver"
        >
          {address}
        </code>
        <button
          type="button"
          onClick={() =>
            copyFrom(address, addressRef.current, 'Address', setCopyResult)
          }
          className={copyButtonClass}
        >
          Copy address
          <span className="sr-only"> for {name}</span>
        </button>
        <p role="status" aria-live="polite" className="text-xs text-muted">
          {copyResult}
        </p>
      </div>

      <div className="space-y-2">
        <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
          Pick your AI app
        </p>
        {ordered.map((app) => (
          <Fragment key={app.id}>{app.panel(isYours(app.id))}</Fragment>
        ))}
      </div>
    </div>
  );
}
