'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useId, useState } from 'react';

import type { ServicesView } from '@/lib/portal/service-view';
import type { UpkeepView } from '@/lib/portal/plans';
import type { ServiceCard, Suggestion } from '@/lib/portal/services';
import { cn } from '@/lib/utils';

import { BillingButton } from './BillingButton';
import { ConnectPanel } from './ConnectPanel';
import { ArrowIcon, ChevronDownIcon, ExternalLinkIcon } from './PortalIcons';

const FEATURES_SHOWN = 5;

const cardClass =
  'flex min-w-0 overflow-hidden rounded-xl border border-white/[0.08] bg-card/85 backdrop-blur-md';

const gridClass = 'grid items-start gap-4 sm:grid-cols-2 2xl:grid-cols-3';

const actionClass =
  'inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-white/15 px-3.5 text-sm font-semibold text-silver transition hover:border-plasma/50 hover:text-plasma focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma';

const toneClass: Record<ServiceCard['status']['tone'], string> = {
  live: 'border-emerald/35 bg-emerald/10 text-emerald',
  progress: 'border-electric/35 bg-electric/15 text-blue-200',
  idle: 'border-white/15 bg-white/[0.06] text-slate-300',
};

function Illustration({ src, className }: { src: string; className: string }) {
  return (
    <div className={cn('relative bg-void', className)}>
      <Image
        src={src}
        alt=""
        fill
        sizes="(min-width: 1536px) 270px, (min-width: 640px) 50vw, 100vw"
        className="object-cover"
      />
    </div>
  );
}

/** A plugin's monthly upkeep: start it, or how it stands. */
function Upkeep({
  card,
  upkeep: { kind, text },
  askHref,
}: {
  card: ServiceCard;
  upkeep: UpkeepView;
  askHref: string;
}) {
  const forName = <span className="sr-only"> ({card.name})</span>;
  if (kind === 'start') {
    return (
      <div className="space-y-2">
        <BillingButton
          target={{ kind: 'upkeep', serviceId: card.id }}
          className={cn(actionClass, 'py-2')}
        >
          <span>
            {text}
            {forName}
          </span>
        </BillingButton>
        <p className="text-xs leading-5 text-muted">
          Renews monthly until you cancel.
        </p>
      </div>
    );
  }
  if (kind === 'ask') {
    return (
      <a href={askHref} className={actionClass}>
        <span>
          Ask about Premium
          {forName}
        </span>
      </a>
    );
  }
  return (
    <p
      className={cn(
        'text-sm leading-6',
        kind === 'covered' ? 'text-emerald' : 'text-slate-300',
      )}
    >
      {text}
    </p>
  );
}

function ServiceArticle({
  card,
  upkeep,
  askHref,
}: {
  card: ServiceCard;
  upkeep: UpkeepView | undefined;
  askHref: string;
}) {
  const [connectOpen, setConnectOpen] = useState(false);
  const [allFeatures, setAllFeatures] = useState(false);
  const panelId = useId();
  const { action, features } = card;
  const extra = features.length - FEATURES_SHOWN;
  const shown = allFeatures ? features : features.slice(0, FEATURES_SHOWN);
  const forName = <span className="sr-only"> ({card.name})</span>;

  return (
    <li className={cn(cardClass, 'flex-col')}>
      <Illustration src={card.art} className="aspect-[16/9]" />
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="space-y-2">
          <h3 className="break-words font-display text-base font-semibold text-silver">
            {card.name}
          </h3>
          <p
            className={cn(
              'w-fit rounded border px-2 py-0.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em]',
              toneClass[card.status.tone],
            )}
          >
            <span className="sr-only">Status: </span>
            {card.status.label}
          </p>
        </div>

        {shown.length > 0 && (
          <ul className="space-y-1.5 text-sm leading-6 text-slate-300">
            {shown.map((feature, index) => (
              <li key={index} className="flex gap-2.5">
                <span
                  aria-hidden="true"
                  className="mt-2.5 h-1 w-1 shrink-0 rounded-full bg-plasma"
                />
                <span className="min-w-0 break-words">{feature}</span>
              </li>
            ))}
          </ul>
        )}
        {extra > 0 && (
          <button
            type="button"
            aria-expanded={allFeatures}
            onClick={() => setAllFeatures((open) => !open)}
            className="min-h-6 w-fit text-xs font-semibold text-plasma hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma"
          >
            {allFeatures ? 'Show fewer' : `and ${extra} more`}
            {forName}
          </button>
        )}
        {card.description && (
          <p className="break-words text-sm leading-6 text-slate-300">
            {card.description}
          </p>
        )}
        {card.note && (
          <p className="break-words border-l-2 border-plasma/40 pl-3 text-sm leading-6 text-silver">
            {card.note}
          </p>
        )}

        <div className="mt-auto space-y-4 pt-1">
          {upkeep && <Upkeep card={card} upkeep={upkeep} askHref={askHref} />}
          {action.kind === 'connect' && (
            <>
              <button
                type="button"
                aria-expanded={connectOpen}
                aria-controls={connectOpen ? panelId : undefined}
                onClick={() => setConnectOpen((open) => !open)}
                className={actionClass}
              >
                <span>
                  How to connect
                  {forName}
                </span>
                <ChevronDownIcon
                  className={cn(
                    'h-4 w-4 transition-transform motion-reduce:transition-none',
                    connectOpen && 'rotate-180',
                  )}
                />
              </button>
              {connectOpen && (
                <ConnectPanel
                  id={panelId}
                  name={card.name}
                  address={action.address}
                  signIn={action.signIn}
                />
              )}
            </>
          )}
          {action.kind === 'open' && (
            <a
              href={action.href}
              target="_blank"
              rel="noreferrer"
              className={actionClass}
            >
              <span>
                {action.label}
                <span className="sr-only">
                  {' '}
                  ({card.name}, opens in a new tab)
                </span>
              </span>
              <ExternalLinkIcon className="h-4 w-4" />
            </a>
          )}
          {action.kind === 'ask' && (
            <a href={askHref} className={actionClass}>
              <span>
                Ask about this
                {forName}
              </span>
            </a>
          )}
          {action.kind === 'projects' && (
            <a href="#projects" className={actionClass}>
              View projects
            </a>
          )}
        </div>
      </div>
    </li>
  );
}

// Offers stay compact on phones, so messages are not pushed far down.
function SuggestionItem({ item }: { item: Suggestion }) {
  return (
    <li className={cn(cardClass, 'sm:flex-col')}>
      <Illustration
        src={item.art}
        className="w-24 shrink-0 sm:aspect-[16/9] sm:w-full"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-3 p-4">
        <h4 className="font-display text-base font-semibold text-silver">
          {item.name}
        </h4>
        <p className="text-sm font-semibold tabular-nums text-silver">
          {item.price}
          {item.upkeep && (
            <span className="mt-0.5 block text-xs font-normal leading-5 text-muted">
              {item.upkeep}
            </span>
          )}
        </p>
        <Link href={item.href} className={cn(actionClass, 'mt-auto')}>
          <span>
            See details
            <span className="sr-only"> ({item.name})</span>
          </span>
          <ArrowIcon />
        </Link>
      </div>
    </li>
  );
}

/**
 * What the client has and up to three things they could add. The rules live in
 * lib/portal/services.ts; this only draws the result.
 */
export function ServicesSection({
  cards,
  suggestions,
  upkeep,
  askHref = '#messages',
}: ServicesView & {
  /** Where "Ask about this" goes on a page with no messages section. */
  askHref?: string;
}) {
  return (
    <section
      id="services"
      aria-labelledby="services-heading"
      className="scroll-mt-20 space-y-4"
    >
      <h2
        id="services-heading"
        className="font-display text-lg font-semibold text-silver"
      >
        Your services
      </h2>
      <ul className={gridClass}>
        {cards.map((card) => (
          <ServiceArticle
            key={card.id}
            card={card}
            upkeep={upkeep[card.id]}
            askHref={askHref}
          />
        ))}
      </ul>

      {suggestions.length > 0 && (
        <>
          <h3 className="pt-2 font-display text-base font-semibold text-silver">
            Available to add
          </h3>
          <ul className={gridClass}>
            {suggestions.map((item) => (
              <SuggestionItem key={item.key} item={item} />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
