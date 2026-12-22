'use client';

import { useEffect, useState, type ReactNode } from 'react';

import { openPlanPage, type PlanTarget } from '@/app/dashboard/billing-actions';
import { cn } from '@/lib/utils';

/** Opens one of Stripe's pages: checkout, billing, or cancelling. */
export function BillingButton({
  target,
  className,
  wrapperClassName,
  children,
}: {
  target: PlanTarget;
  className: string;
  wrapperClassName?: string;
  children: ReactNode;
}) {
  const [opening, setOpening] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // The browser's Back button can bring this page back exactly as it was left.
  useEffect(() => {
    const reset = (event: PageTransitionEvent) => {
      if (event.persisted) setOpening(false);
    };
    window.addEventListener('pageshow', reset);
    return () => window.removeEventListener('pageshow', reset);
  }, []);

  const open = async () => {
    setOpening(true);
    setProblem(null);
    try {
      const result = await openPlanPage(target);
      if (result.ok) {
        window.location.assign(result.url);
        return;
      }
      setProblem(result.message);
    } catch {
      setProblem('Something went wrong. Check your connection and retry.');
    }
    setOpening(false);
  };

  return (
    <div className={cn('min-w-0', wrapperClassName)}>
      <button
        type="button"
        onClick={open}
        disabled={opening}
        aria-busy={opening}
        className={cn(className, 'disabled:cursor-wait disabled:opacity-60')}
      >
        {opening ? 'Opening…' : children}
      </button>
      <p
        role="status"
        className={cn('text-sm leading-6 text-coral', problem && 'mt-2')}
      >
        {problem}
      </p>
    </div>
  );
}
