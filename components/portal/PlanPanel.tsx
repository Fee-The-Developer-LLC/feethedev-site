'use client';

import Link from 'next/link';
import { useEffect } from 'react';

import type { DashboardPlan } from '@/lib/portal/billing-deps';
import type { PlanLine, PlanOffer } from '@/lib/portal/plans';
import { cn } from '@/lib/utils';

import { BillingButton } from './BillingButton';

const buttonClass =
  'inline-flex min-h-11 items-center justify-center rounded-lg border border-white/15 px-3.5 text-sm font-semibold text-silver transition hover:border-plasma/50 hover:text-plasma focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma';

const startClass =
  'inline-flex min-h-11 items-center justify-center rounded-lg bg-plasma px-4 font-display text-sm font-semibold text-void transition hover:bg-plasma/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma focus-visible:ring-offset-2 focus-visible:ring-offset-void';

const linkClass =
  'inline-flex min-h-11 items-center rounded text-sm font-semibold text-plasma hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma';

const toneClass: Record<PlanLine['tone'], string> = {
  live: 'text-emerald',
  progress: 'text-blue-200',
  idle: 'text-slate-300',
  problem: 'text-coral',
};

function ServiceLine({ line }: { line: PlanLine }) {
  return (
    <li className="flex flex-col gap-3 py-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 space-y-1">
        <p className="break-words text-sm font-semibold text-silver">
          {line.name}
          {line.detail && (
            <span className="font-normal text-muted"> for {line.detail}</span>
          )}
        </p>
        {line.price && (
          <p className="text-sm tabular-nums text-slate-300">
            {line.price}
            {line.beforeDiscount && ', before your discount'}
          </p>
        )}
        <p className={cn('text-sm', toneClass[line.tone])}>{line.text}</p>
      </div>
      {line.cancel && (
        <BillingButton
          target={{
            kind: 'cancel',
            subscriptionId: line.cancel.subscriptionId,
          }}
          className="inline-flex min-h-11 items-center rounded text-left text-sm font-semibold text-muted underline-offset-4 hover:text-silver hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma sm:text-right"
          wrapperClassName="sm:max-w-[45%] sm:shrink-0 sm:text-right"
        >
          <span>
            Cancel
            {line.cancel.together.length > 0
              ? ` with ${line.cancel.together.join(' and ')}`
              : ''}
            <span className="sr-only"> ({line.name})</span>
          </span>
        </BillingButton>
      )}
    </li>
  );
}

function OfferAction({
  offer: { plan, action },
  askHref,
}: {
  offer: PlanOffer;
  askHref: string;
}) {
  switch (action.kind) {
    case 'start':
      return (
        <BillingButton
          target={{ kind: 'elite' }}
          className={cn(startClass, 'w-full sm:w-auto')}
        >
          Start {plan}
        </BillingButton>
      );
    case 'ask':
      return (
        <a href={askHref} className={cn(buttonClass, 'w-full sm:w-auto')}>
          <span>
            Ask about this
            <span className="sr-only"> ({plan})</span>
          </span>
        </a>
      );
    case 'note':
      return action.href ? (
        <a href={action.href} className={linkClass}>
          {action.text}
        </a>
      ) : (
        <p className="text-sm text-slate-300">{action.text}</p>
      );
    case 'links':
      return (
        <p className="flex flex-wrap gap-x-4">
          {action.links.map((link) => (
            <Link key={link.href} href={link.href} className={linkClass}>
              {link.label}
            </Link>
          ))}
        </p>
      );
  }
}

/**
 * The client's plan, what they pay for, and what they could move up to. The
 * rules live in lib/portal/plans.ts; this only draws the result.
 */
export function PlanPanel({
  plan: { view, message },
  askHref = '#messages',
}: {
  plan: DashboardPlan;
  /** Where "Ask about this" goes on a page with no messages section. */
  askHref?: string;
}) {
  // Drops "?billing=…" so a reload does not ask Stripe or thank them again.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('billing')) return;
    url.searchParams.delete('billing');
    window.history.replaceState(window.history.state, '', url);
  }, []);

  return (
    <section
      id="plan"
      aria-labelledby="plan-heading"
      className="scroll-mt-20 space-y-4"
    >
      <h2
        id="plan-heading"
        className="font-display text-lg font-semibold text-silver"
      >
        Your plan
      </h2>
      <div className="rounded-xl border border-white/[0.08] bg-card/85 p-5 backdrop-blur-md sm:p-6">
        {!view ? (
          <p className="text-sm leading-6 text-slate-300">
            We can&apos;t show your plan right now. Nothing about your services
            or billing has changed.
          </p>
        ) : (
          <>
            {message && (
              <p
                role="status"
                className="mb-5 rounded-lg border border-emerald/35 bg-emerald/10 px-4 py-3 text-sm text-silver"
              >
                {message}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="font-display text-2xl font-semibold text-silver">
                {view.plan}
              </p>
              {view.manage.length > 0 && (
                <div className="flex flex-wrap gap-3">
                  {view.manage.map((entry) => (
                    <BillingButton
                      key={entry.customerId}
                      target={{ kind: 'manage', customerId: entry.customerId }}
                      className={buttonClass}
                    >
                      {entry.label}
                    </BillingButton>
                  ))}
                </div>
              )}
            </div>

            {view.lines.length > 0 ? (
              <>
                <ul className="mt-3 divide-y divide-white/[0.08]">
                  {view.lines.map((line) => (
                    <ServiceLine key={line.id} line={line} />
                  ))}
                </ul>
                <p className="mt-2 text-sm leading-6 text-muted">
                  Each service is billed on its own. Cancel any time.
                </p>
              </>
            ) : (
              <p className="mt-2 text-sm leading-6 text-slate-300">
                Your dashboard and the Fee The Developer MCP are included.
              </p>
            )}

            {view.offers.length > 0 && (
              <ul
                aria-label="Plans you can add"
                className="mt-5 divide-y divide-white/[0.08] border-t border-white/[0.08]"
              >
                {view.offers.map((offer) => (
                  <li
                    key={offer.plan}
                    className="flex flex-col gap-3 py-4 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <h3 className="font-display text-base font-semibold text-silver">
                        {offer.plan}
                      </h3>
                      <p className="mt-0.5 text-sm leading-6 text-slate-300">
                        {offer.summary},{' '}
                        <span className="tabular-nums">{offer.price}</span>
                      </p>
                      {offer.action.kind === 'start' && (
                        <p className="text-sm leading-6 text-muted">
                          Renews monthly until you cancel.
                        </p>
                      )}
                    </div>
                    <div className="sm:max-w-[45%] sm:shrink-0">
                      <OfferAction offer={offer} askHref={askHref} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </section>
  );
}
