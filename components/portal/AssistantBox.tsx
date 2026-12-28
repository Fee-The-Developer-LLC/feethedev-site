'use client';

import { useEffect, useRef, useState } from 'react';

import { sendClientMessage } from '@/app/dashboard/actions';
import {
  ASSISTANT_LIMITS,
  answer,
  nextUp,
  suggestions,
  type AssistantContext,
  type Guide,
} from '@/lib/portal/assistant';
import { PORTAL_LIMITS } from '@/lib/portal/shared';
import { cn } from '@/lib/utils';

import { GuideSteps } from './GuideSteps';
import { PortalForm, fieldClass, portalLabelClass } from './PortalForm';

const labelClass =
  'font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-muted';
const buttonClass =
  'inline-flex min-h-11 items-center justify-center rounded-lg px-4 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma focus-visible:ring-offset-2 focus-visible:ring-offset-void';
const quietClass =
  'border border-white/15 text-silver hover:border-plasma/50 hover:text-plasma';

type Shown = {
  /** Goes up with each answer, so the same question twice still moves focus. */
  turn: number;
  /** What was typed or picked. Empty for "Show me how". */
  question: string;
  guide: Guide | null;
  related: Guide[];
};

/** Sends a question on as a message. The reply comes back in Messages. */
function SendOn({ question, open }: { question: string; open: boolean }) {
  const [sent, setSent] = useState(false);
  const done = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (sent) done.current?.focus();
  }, [sent]);

  if (sent) {
    return (
      <p
        ref={done}
        tabIndex={-1}
        role="status"
        className="text-sm text-emerald focus:outline-none"
      >
        Sent to Fee The Developer. The reply comes back in{' '}
        <a href="#messages" className="font-semibold underline">
          Messages
        </a>
        .
      </p>
    );
  }
  const form = (
    <PortalForm
      action={async (data) => {
        const result = await sendClientMessage(data);
        if (result.ok) setSent(true);
        return result;
      }}
      submitLabel="Send to Fee The Developer"
      variant="plasma"
      resetOnSuccess={false}
      className="mt-2"
    >
      <label className={portalLabelClass}>
        Your question
        <textarea
          name="body"
          required
          rows={2}
          maxLength={PORTAL_LIMITS.messageChars}
          defaultValue={question}
          className={fieldClass}
        />
      </label>
      <p className="text-xs text-muted">Leave out passwords and keys.</p>
    </PortalForm>
  );
  if (open) return form;
  return (
    <details>
      <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold text-plasma hover:text-silver focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma">
        Not what you need? Ask Fee The Developer
      </summary>
      {form}
    </details>
  );
}

/**
 * The client's assistant: what to do next, and a box to ask anything. Answers
 * come from the guides in lib/portal/assistant.ts, not from an AI model, and a
 * question without a guide is passed to Fee The Developer.
 */
export function AssistantBox({ context }: { context: AssistantContext }) {
  const [question, setQuestion] = useState('');
  const [problem, setProblem] = useState('');
  const [shown, setShown] = useState<Shown | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const next = nextUp(context);
  const starts = suggestions(context);

  // The answer is read out and scrolled to by moving focus to its heading.
  useEffect(() => {
    if (shown) heading.current?.focus();
  }, [shown]);

  const show = (what: Omit<Shown, 'turn'>) =>
    setShown((current) => ({ ...what, turn: (current?.turn ?? 0) + 1 }));

  const ask = (text: string) => {
    const asked = text.trim();
    if (!asked) {
      setProblem('Type your question first.');
      field.current?.focus();
      return;
    }
    setProblem('');
    setQuestion(asked);
    show({ question: asked, ...answer(asked, context) });
  };

  return (
    <section
      id="assistant"
      aria-labelledby="assistant-heading"
      className="scroll-mt-20 rounded-xl border border-plasma/25 bg-card/85 p-6 backdrop-blur-md"
    >
      <p className={labelClass}>Assistant</p>
      <h2
        id="assistant-heading"
        className="mt-1 font-display text-lg font-semibold text-silver"
      >
        What do you need to do?
      </h2>

      <form
        noValidate
        className="mt-4"
        onSubmit={(event) => {
          event.preventDefault();
          ask(question);
        }}
      >
        <label
          htmlFor="assistant-question"
          className="text-sm font-medium text-slate-200"
        >
          Ask anything about your dashboard, your tasks or your site
        </label>
        <div className="mt-1.5 flex flex-col gap-2.5 sm:flex-row">
          <input
            ref={field}
            id="assistant-question"
            type="text"
            autoComplete="off"
            enterKeyHint="search"
            maxLength={ASSISTANT_LIMITS.question}
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem ? 'assistant-problem' : undefined}
            className={cn(fieldClass, '!mt-0 min-h-11')}
          />
          <button
            type="submit"
            className={cn(
              buttonClass,
              'shrink-0 bg-plasma font-display text-void hover:bg-plasma/90',
            )}
          >
            Ask
          </button>
        </div>
        {problem && (
          <p
            id="assistant-problem"
            role="alert"
            className="mt-1.5 text-sm text-coral"
          >
            {problem}
          </p>
        )}
      </form>
      {starts.length > 0 && (
        <ul
          aria-label="Questions to start with"
          className="mt-3 flex flex-wrap gap-2"
        >
          {starts.map((start) => (
            <li key={start}>
              <button
                type="button"
                onClick={() => ask(start)}
                className="min-h-11 rounded-lg border border-white/15 px-3 text-left text-xs font-medium text-slate-300 transition hover:border-plasma/50 hover:text-plasma focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma"
              >
                {start}
              </button>
            </li>
          ))}
        </ul>
      )}

      {shown && (
        <div
          key={shown.turn}
          className="mt-4 rounded-lg border border-white/10 bg-void/70 p-4 text-sm leading-6 text-slate-300"
        >
          <h3
            ref={heading}
            tabIndex={-1}
            className="scroll-mt-24 font-display text-base font-semibold text-silver focus:outline-none"
          >
            {shown.guide?.title ?? 'I do not have a guide for that yet'}
          </h3>
          {shown.guide ? (
            <div className="mt-2 space-y-3">
              <GuideSteps steps={shown.guide.steps} />
              {shown.guide.note && (
                <p className="text-xs leading-5 text-muted">
                  {shown.guide.note}
                </p>
              )}
              {shown.guide.place && (
                <a
                  href={shown.guide.place.href}
                  className={cn(buttonClass, quietClass)}
                >
                  {shown.guide.place.label}
                </a>
              )}
            </div>
          ) : (
            <p className="mt-2">
              {context.messages ? (
                'Send it to Fee The Developer, who can answer it.'
              ) : (
                <>
                  Fee The Developer can answer it:{' '}
                  <a
                    href="#book-time"
                    className="font-semibold text-plasma underline"
                  >
                    book a call
                  </a>
                  .
                </>
              )}
            </p>
          )}
          {shown.related.length > 0 && (
            <div className="mt-4">
              <p className={labelClass}>Or did you mean</p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {shown.related.map((guide) => (
                  <li key={guide.id}>
                    <button
                      type="button"
                      onClick={() =>
                        show({ question: shown.question, guide, related: [] })
                      }
                      className={cn(buttonClass, quietClass, 'text-left')}
                    >
                      {guide.title}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {context.messages && (
            <div className="mt-3">
              <SendOn
                question={shown.question}
                open={!shown.guide || shown.guide.person === true}
              />
            </div>
          )}
        </div>
      )}

      {next.length > 0 && (
        <div className="mt-6">
          <h3 className={labelClass}>Next for you</h3>
          <ul className="mt-1 divide-y divide-white/[0.07]">
            {next.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 py-2.5"
              >
                <span className="min-w-0 flex-1 break-words text-sm text-silver">
                  {item.title}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    show({ question: '', guide: item.guide, related: [] })
                  }
                  className={cn(buttonClass, quietClass)}
                >
                  Show me how
                  <span className="sr-only">: {item.title}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="mt-4 text-xs leading-5 text-muted">
        Answers come from Fee The Developer&apos;s own guides. Your question
        stays on this page unless you send it.
      </p>
    </section>
  );
}
