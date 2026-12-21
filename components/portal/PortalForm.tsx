'use client';

import {
  useRef,
  useState,
  useTransition,
  type KeyboardEvent,
  type ReactNode,
} from 'react';

import type { ActionResult } from '@/lib/portal/shared';
import { cn } from '@/lib/utils';

function newSubmissionId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : '00000000-0000-4000-8000-000000000000'.replace(/0/g, () =>
        Math.floor(Math.random() * 16).toString(16),
      );
}

/**
 * Submits a server action without a page reload, shows the result, and
 * resets on success. Adds a fresh `submissionId` per attempt so a double
 * click stores one record.
 */
export function PortalForm({
  action,
  submitLabel,
  busyLabel = 'Sending…',
  className,
  children,
  resetOnSuccess = true,
  compact = false,
  variant = 'default',
  fullWidthSubmit = false,
  submitOnModEnter = false,
  footerHint,
  submitIcon,
}: {
  action: (form: FormData) => Promise<ActionResult>;
  submitLabel: string;
  busyLabel?: string;
  className?: string;
  children: ReactNode;
  resetOnSuccess?: boolean;
  compact?: boolean;
  variant?: 'default' | 'plasma';
  fullWidthSubmit?: boolean;
  submitOnModEnter?: boolean;
  footerHint?: string;
  submitIcon?: ReactNode;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [submissionId, setSubmissionId] = useState(newSubmissionId);
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, startTransition] = useTransition();

  const handleKeyDown = (event: KeyboardEvent<HTMLFormElement>) => {
    if (
      submitOnModEnter &&
      (event.metaKey || event.ctrlKey) &&
      event.key === 'Enter' &&
      !pending
    ) {
      event.preventDefault();
      formRef.current?.requestSubmit();
    }
  };

  return (
    <form
      ref={formRef}
      noValidate
      onKeyDown={handleKeyDown}
      className={cn('space-y-4', className)}
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(async () => {
          let next: ActionResult;
          try {
            next = await action(data);
          } catch {
            next = {
              ok: false,
              message: 'Something went wrong. Check your connection and retry.',
            };
          }
          setResult(next);
          if (next.ok) {
            if (resetOnSuccess) formRef.current?.reset();
            setSubmissionId(newSubmissionId());
          }
        });
      }}
    >
      <input type="hidden" name="submissionId" value={submissionId} />
      <fieldset disabled={pending} className="space-y-3.5">
        {children}
      </fieldset>
      <div
        className={cn(
          'flex flex-wrap items-center gap-3',
          compact && 'gap-2',
          footerHint && !fullWidthSubmit && 'justify-between',
        )}
      >
        {footerHint && !fullWidthSubmit && (
          <span className="hidden font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-steel sm:inline">
            {footerHint}
          </span>
        )}
        <button
          type="submit"
          disabled={pending}
          aria-busy={pending}
          className={cn(
            'inline-flex min-h-11 items-center justify-center gap-2 font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma focus-visible:ring-offset-2 focus-visible:ring-offset-void disabled:cursor-wait disabled:opacity-60',
            variant === 'plasma'
              ? 'rounded-lg bg-plasma font-display text-void shadow-[0_0_20px_rgba(0,240,255,0.22)] hover:bg-plasma/90'
              : 'rounded-full bg-white text-void hover:bg-slate-200',
            compact ? 'min-h-9 px-4 py-1.5 text-xs' : 'px-5 py-2.5 text-sm',
            fullWidthSubmit && 'w-full',
          )}
        >
          <span>{pending ? busyLabel : submitLabel}</span>
          {!pending && submitIcon}
        </button>
        <p
          role="status"
          aria-live="polite"
          className={cn(
            'text-sm',
            fullWidthSubmit && 'w-full',
            result?.ok ? 'text-emerald' : 'text-coral',
            !result && 'sr-only',
          )}
        >
          {result?.message ?? ''}
        </p>
      </div>
    </form>
  );
}

export const fieldClass =
  'mt-1.5 block w-full rounded-lg border border-white/10 bg-void/90 px-3.5 py-2.5 text-sm text-silver placeholder:text-steel focus:border-plasma/70 focus:outline-none focus:ring-2 focus:ring-plasma/30';

export const labelClass = 'block text-sm font-medium text-slate-200';

export const portalLabelClass =
  'block font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-muted';
