import { formatCents, formatDay, type BalanceView } from '@/lib/portal/balance';
import { cn } from '@/lib/utils';

import { CheckCircleIcon } from './PortalIcons';

const labelClass =
  'font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-muted';

/**
 * The client's balance: paid, left, the next scheduled payment and the
 * payments so far. The studio records each payment in admin; this box only
 * shows them. It never charges a card and has no pay button.
 */
export function PaymentMeter({ view }: { view: BalanceView }) {
  const { next } = view;
  return (
    <section
      id="payments"
      aria-labelledby="payments-heading"
      className="scroll-mt-20 rounded-xl border border-white/[0.08] bg-card/85 p-6 backdrop-blur-md"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className={labelClass}>Payments</p>
          <h2
            id="payments-heading"
            className="mt-1 font-display text-lg font-semibold text-silver"
          >
            Your balance
          </h2>
        </div>
        {view.planLabel && (
          <span className="rounded-md border border-coral/35 bg-coral/10 px-2 py-1 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-coral">
            {view.planLabel}
          </span>
        )}
      </div>

      <div className="mt-5 flex items-baseline justify-between gap-4">
        <p className="text-sm text-slate-300">
          <span className="font-display text-2xl font-semibold tabular-nums text-silver">
            {formatCents(view.paidCents)}
          </span>{' '}
          paid of{' '}
          <span className="tabular-nums">{formatCents(view.totalCents)}</span>
        </p>
        <p className="font-mono text-sm tabular-nums text-slate-300">
          {view.percent}%
        </p>
      </div>
      <div
        role="progressbar"
        aria-label="Balance paid"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={view.percent}
        aria-valuetext={`${formatCents(view.paidCents)} paid of ${formatCents(view.totalCents)}, ${formatCents(view.leftCents)} left`}
        className="mt-3 h-2.5 overflow-hidden rounded-full bg-white/10"
      >
        <div
          className={cn(
            'h-full rounded-full',
            view.paidInFull ? 'bg-emerald' : 'bg-plasma',
          )}
          style={{ width: `${view.percent}%` }}
        />
      </div>
      {view.paidInFull ? (
        <p className="mt-3 flex items-center gap-2 text-sm font-semibold text-emerald">
          <CheckCircleIcon className="h-4 w-4" />
          Paid in full
        </p>
      ) : (
        <p className="mt-3 text-sm text-slate-300">
          <span className="font-semibold tabular-nums text-silver">
            {formatCents(view.leftCents)}
          </span>{' '}
          left
        </p>
      )}

      {next && (
        <dl className="mt-5 grid gap-4 border-t border-white/[0.08] pt-5 sm:grid-cols-2">
          <div>
            <dt className={labelClass}>Next payment</dt>
            <dd className="mt-1 text-sm font-semibold tabular-nums text-silver">
              {formatDay(next.date)}
            </dd>
            <dd className="text-sm tabular-nums text-slate-300">
              {formatCents(next.amountCents)}
              {next.amountCents < view.minimumCents
                ? ', the rest of the balance'
                : ' minimum'}
            </dd>
          </div>
          <div>
            <dt className={labelClass}>Schedule</dt>
            <dd className="mt-1 text-sm font-semibold text-silver">
              {view.intervalDays === 1
                ? 'Every day'
                : `Every ${view.intervalDays} days`}
            </dd>
            {view.payoffDate && (
              <dd className="text-sm tabular-nums text-slate-300">
                {view.paymentsLeft === 1
                  ? 'One payment to go'
                  : `At the minimum: ${view.paymentsLeft} payments, done by ${formatDay(view.payoffDate)}`}
              </dd>
            )}
          </div>
        </dl>
      )}

      <div className="mt-5 border-t border-white/[0.08] pt-5">
        <h3 className={labelClass}>Payments so far</h3>
        {view.payments.length === 0 ? (
          <p className="mt-2 text-sm text-muted">None recorded yet.</p>
        ) : (
          <ul className="mt-1 divide-y divide-white/[0.06]">
            {view.payments.map((payment) => (
              <li
                key={payment.id}
                className="flex items-baseline justify-between gap-4 py-2.5 text-sm"
              >
                <span className="min-w-0 break-words text-slate-300">
                  <span className="tabular-nums">
                    {formatDay(payment.paidOn)}
                  </span>
                  {payment.note && (
                    <span className="text-muted"> · {payment.note}</span>
                  )}
                </span>
                <span className="shrink-0 font-semibold tabular-nums text-silver">
                  {formatCents(payment.amountCents)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="mt-4 text-xs leading-5 text-muted">
        Fee The Developer records each payment. Nothing is charged from this
        page.{' '}
        <a
          href="#messages"
          className="font-semibold text-plasma hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma"
        >
          Ask about a payment
        </a>
      </p>
    </section>
  );
}
