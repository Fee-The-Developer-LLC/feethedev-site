'use client';

import { useRef, useState } from 'react';

const linkClass =
  'text-plasma underline underline-offset-2 hover:text-silver focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma';

function StepLink({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className={linkClass}>
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

/**
 * How to add an MCP server to Claude and ChatGPT.
 *
 * Button names were read from the vendors' own pages on 2026-12-21. Check them
 * again before changing a step:
 *   https://support.claude.com/en/articles/11175166
 *   https://developers.openai.com/api/docs/guides/developer-mode
 *   https://help.openai.com/en/articles/12584461
 */
export function ConnectPanel({
  id,
  name,
  address,
  signIn,
}: {
  id: string;
  name: string;
  address: string;
  signIn: boolean;
}) {
  const addressRef = useRef<HTMLElement>(null);
  const [copyResult, setCopyResult] = useState('');

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopyResult('Address copied.');
    } catch {
      // Clipboard access can be blocked; select it so the client can copy it.
      if (addressRef.current) {
        window.getSelection()?.selectAllChildren(addressRef.current);
      }
      setCopyResult(
        'Could not copy. The address is selected, copy it by hand.',
      );
    }
  };

  return (
    <div
      id={id}
      className="space-y-4 border-t border-white/[0.08] pt-4 text-sm leading-6 text-slate-300"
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
          onClick={copy}
          className="mt-2 inline-flex min-h-11 items-center rounded-lg border border-white/15 px-3.5 text-xs font-semibold text-silver transition hover:border-plasma/50 hover:text-plasma focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma"
        >
          Copy address
          <span className="sr-only"> for {name}</span>
        </button>
        <p role="status" aria-live="polite" className="text-xs text-muted">
          {copyResult}
        </p>
      </div>

      <div>
        <h4 className="font-semibold text-silver">In Claude</h4>
        <ol className="mt-1 list-decimal space-y-1 pl-5">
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
        </ol>
        <p className="mt-1 text-xs leading-5 text-muted">
          Free Claude accounts can add one custom connector. On Team and
          Enterprise, an owner adds it first.
        </p>
      </div>

      <div>
        <h4 className="font-semibold text-silver">In ChatGPT</h4>
        <ol className="mt-1 list-decimal space-y-1 pl-5">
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
        </ol>
        <p className="mt-1 text-xs leading-5 text-muted">
          OpenAI lists this for Business, Enterprise and Edu plans, on the web
          only. A workspace admin may need to add it.
        </p>
      </div>
    </div>
  );
}
