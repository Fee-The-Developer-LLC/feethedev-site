'use client';

import { useRef, useState } from 'react';

import type { Step } from '@/lib/portal/ai-app-steps';

const linkClass =
  'text-plasma underline underline-offset-2 hover:text-silver focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma';

const copyButtonClass =
  'mt-2 inline-flex min-h-11 items-center rounded-lg border border-white/15 px-3.5 text-xs font-semibold text-silver transition hover:border-plasma/50 hover:text-plasma focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma';

/** Text to copy, with its button. Selects the text when copying is blocked. */
export function CopyBlock({
  what,
  text,
  about,
}: {
  /** "Address" or "Message": what the button copies. */
  what: string;
  text: string;
  /** Said after the button's words to a screen reader. */
  about: string;
}) {
  const source = useRef<HTMLElement>(null);
  const [result, setResult] = useState('');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setResult(`${what} copied.`);
    } catch {
      if (source.current) {
        window.getSelection()?.selectAllChildren(source.current);
      }
      setResult(
        `Could not copy. The ${what.toLowerCase()} is selected, copy it by hand.`,
      );
    }
  };
  return (
    <>
      <code
        ref={source}
        className="mt-1.5 block whitespace-pre-wrap break-all rounded-lg border border-white/10 bg-void/90 px-3 py-2 font-mono text-xs text-silver"
      >
        {text}
      </code>
      <button type="button" onClick={copy} className={copyButtonClass}>
        Copy {what.toLowerCase()}
        <span className="sr-only"> {about}</span>
      </button>
      <span
        role="status"
        aria-live="polite"
        className="block text-xs text-muted"
      >
        {result}
      </span>
    </>
  );
}

/** Numbered steps. Links off this dashboard open in a new tab. */
export function GuideSteps({ steps }: { steps: Step[] }) {
  return (
    <ol className="list-decimal space-y-1 pl-5">
      {steps.map((step, index) => (
        <li key={index} className="whitespace-pre-line break-words">
          {step.parts.map((part, at) =>
            typeof part === 'string' ? (
              part
            ) : part.href.startsWith('#') ? (
              <a key={at} href={part.href} className={linkClass}>
                {part.text}
              </a>
            ) : (
              <a
                key={at}
                href={part.href}
                target="_blank"
                rel="noreferrer"
                className={linkClass}
              >
                {part.text}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            ),
          )}
          {step.copy && <CopyBlock {...step.copy} />}
        </li>
      ))}
    </ol>
  );
}
