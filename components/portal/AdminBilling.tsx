import type { ReactNode } from 'react';

import {
  attachPayment,
  billOutsideStripe,
  handleNotice,
  linkPaymentPlugin,
  namePayment,
  refreshPlans,
} from '@/app/dashboard/admin/billing-actions';
import {
  PortalForm,
  fieldClass,
  labelClass,
} from '@/components/portal/PortalForm';
import { getAnyCatalogItem, pricingLines } from '@/lib/catalog';
import type { PortalClientRow, PortalClientServiceRow } from '@/lib/db/types';
import type { AdminBillingView } from '@/lib/portal/billing-deps';
import {
  attention,
  blocksBuying,
  formatDay,
  formatRecurring,
  isUpkeep,
  itemKey,
  itemState,
  planFor,
  upkeepKeys,
  type AttentionKind,
  type BillingItem,
} from '@/lib/portal/plans';

const cardClass = 'rounded-2xl border border-white/10 bg-black/25 p-5';

const monthlyServices = pricingLines
  .flatMap((line) => line.items)
  .filter((item) => item.interval !== 'one_time');

const serviceName = (key: string) => getAnyCatalogItem(key)?.name ?? key;

const PROBLEM: Record<AttentionKind, string> = {
  unattached:
    'This monthly payment is not attached to a client. Attach it below.',
  unknown:
    'The site does not know which service this is. Name it below. The client cannot see it until then.',
  duplicate: 'The same service is being paid for more than once.',
  overlap:
    'Fee Developer Protection already covers this service, and both are being paid for.',
  'ended-plugin': 'Upkeep is still billing for a plugin you marked Ended.',
  unpaid:
    'Stripe stopped collecting after failed payments, so it no longer counts as a plan. Cancel it in Stripe before the client starts it again.',
  'payment-failed': 'A monthly payment failed.',
  refund: 'A monthly payment was refunded. The plan did not change.',
  dispute:
    'The client disputed a monthly payment with their bank. The plan did not change.',
  fraud: 'Stripe warns that a monthly payment may be fraud.',
  'maybe-paid':
    'A client tried to start this, but someone with their email may already pay for it, so checkout did not open. If it is theirs, attach it below. If it is someone else’s, mark this handled and they can buy.',
};

function stateText(item: BillingItem, now: number): string {
  const ends = item.ends_at ? `Ends ${formatDay(item.ends_at)}` : null;
  switch (itemState(item, now)) {
    case 'paid':
      return item.current_period_end
        ? [`Paid. Renews ${formatDay(item.current_period_end)}`, ends]
            .filter(Boolean)
            .join('. ')
        : 'Paid';
    case 'ending':
      return ends ?? 'Ending';
    case 'overdue':
      return ['Last payment failed', ends].filter(Boolean).join('. ');
    case 'waiting':
      return 'Waiting for the first payment';
    case 'paused':
      return 'Paused in Stripe';
    case 'gone':
      return 'Unpaid. No longer counts as a plan, but still open in Stripe';
  }
}

function ClientSelect({
  clients,
  value = '',
}: {
  clients: PortalClientRow[];
  value?: string;
}) {
  return (
    <label className={labelClass}>
      Client
      <select
        name="clientId"
        required
        defaultValue={value}
        className={fieldClass}
      >
        <option value="">Pick a client</option>
        {clients.map((client) => (
          <option key={client.id} value={client.id}>
            {client.display_name} ({client.email})
          </option>
        ))}
      </select>
    </label>
  );
}

function MonthlySelect() {
  return (
    <label className={labelClass}>
      Service
      <select name="serviceKey" required defaultValue="" className={fieldClass}>
        <option value="">Pick a service</option>
        {monthlyServices.map((item) => (
          <option key={item.slug} value={item.slug}>
            {item.name}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Admin: who pays for what every month, and anything that needs a person. */
export function AdminBilling({
  now,
  billing,
  stripeUrl,
  visibleToClients,
  clients,
  services,
  className,
  eyebrowClassName,
}: AdminBillingView & {
  clients: PortalClientRow[];
  services: PortalClientServiceRow[];
  className: string;
  eyebrowClassName: string;
}) {
  const clientName = (id: string | null) => {
    const client = clients.find((entry) => entry.id === id);
    return client ? (client.company ?? client.display_name) : null;
  };
  const owner = (item: BillingItem): string =>
    clientName(item.client_id) ??
    `${billing?.payers[item.stripe_customer_id] ?? item.stripe_customer_id} (not attached)`;
  const nameOf = (item: BillingItem) => {
    const key = itemKey(item);
    return key ? serviceName(key) : item.service_name;
  };
  const stripeLink = (path: string, about: string): ReactNode => (
    <a
      href={`${stripeUrl}${path}`}
      target="_blank"
      rel="noreferrer"
      className="text-sm font-semibold text-cyan hover:text-white"
    >
      Open in Stripe
      <span className="sr-only"> ({about}, opens in a new tab)</span>
    </a>
  );

  const items = (billing?.items ?? []).filter((item) =>
    blocksBuying(item, now),
  );
  const problems = billing
    ? attention({
        now,
        services,
        items: billing.items,
        direct: billing.direct,
        notices: billing.notices,
      })
    : [];

  return (
    <section
      id="plans"
      aria-labelledby="plans-heading"
      className={`${className} scroll-mt-24 lg:col-span-2`}
    >
      <p className={eyebrowClassName}>Billing</p>
      <h2 id="plans-heading" className="mt-2 text-2xl font-semibold text-white">
        Plans and payments
      </h2>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">
        Monthly services, copied from Stripe. Refunds, price changes and
        cancelling for a client are done in Stripe.{' '}
        {visibleToClients
          ? 'Clients can see their plan.'
          : 'Clients cannot see plans yet. Set PORTAL_PLANS to “on” in Cloudflare when everyone who already pays is attached.'}
      </p>

      {!billing ? (
        <p className="mt-4 text-sm text-coral">
          Plans could not be read. This needs database update 0007
          (0007_portal_billing.sql).
        </p>
      ) : (
        <div className="mt-5 space-y-8">
          <PortalForm
            action={refreshPlans}
            submitLabel="Refresh from Stripe"
            busyLabel="Reading Stripe…"
            compact
          >
            {null}
          </PortalForm>

          <div>
            <h3 className="font-semibold text-white">Needs attention</h3>
            {problems.length === 0 ? (
              <p className="mt-3 text-sm text-slate-400">Nothing right now.</p>
            ) : (
              <ul className="mt-3 grid gap-3 lg:grid-cols-2">
                {problems.map((problem) => {
                  const about = billing.items.filter(
                    (item) =>
                      item.stripe_subscription_id === problem.subscriptionId,
                  );
                  const title = about.length
                    ? `${owner(about[0])}: ${about.map(nameOf).join(' and ')}`
                    : 'Monthly payment';
                  return (
                    <li key={problem.id} className={cardClass}>
                      <h4 className="break-words font-semibold text-white">
                        {title}
                      </h4>
                      <p className="mt-1 text-sm leading-6 text-slate-300">
                        {PROBLEM[problem.kind]}
                      </p>
                      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-3">
                        {problem.subscriptionId &&
                          stripeLink(
                            `subscriptions/${problem.subscriptionId}`,
                            title,
                          )}
                        <PortalForm
                          action={handleNotice}
                          submitLabel="Mark handled"
                          busyLabel="Saving…"
                          compact
                          className="!space-y-0"
                        >
                          <input
                            type="hidden"
                            name="noticeId"
                            value={problem.id}
                          />
                          <input
                            type="hidden"
                            name="kind"
                            value={problem.kind}
                          />
                        </PortalForm>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div>
            <h3 className="font-semibold text-white">All monthly services</h3>
            {items.length === 0 ? (
              <p className="mt-3 text-sm text-slate-400">
                None yet. Refresh from Stripe to bring in existing ones.
              </p>
            ) : (
              <ul className="mt-3 space-y-3">
                {items.map((item) => {
                  const key = itemKey(item);
                  const plan = planFor(key);
                  const plugins = services.filter(
                    (row) =>
                      row.client_id === item.client_id &&
                      key !== null &&
                      upkeepKeys(row.service_key).includes(key),
                  );
                  const name = nameOf(item);
                  return (
                    <li key={item.stripe_item_id}>
                      <details
                        open={!item.client_id || !key}
                        className={cardClass}
                      >
                        <summary className="cursor-pointer">
                          <span className="break-words font-semibold text-white">
                            {owner(item)}
                          </span>{' '}
                          <span className="text-sm text-slate-300">
                            {[
                              name,
                              plan,
                              formatRecurring(item) ?? 'price varies',
                              item.discounted ? 'before a discount' : null,
                              stateText(item, now),
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        </summary>
                        <div className="mt-4 grid items-start gap-6 md:grid-cols-2">
                          <PortalForm
                            action={attachPayment}
                            submitLabel={
                              item.client_id ? 'Move to client' : 'Attach'
                            }
                            busyLabel="Saving…"
                            resetOnSuccess={false}
                            compact
                          >
                            <input
                              type="hidden"
                              name="customerId"
                              value={item.stripe_customer_id}
                            />
                            <ClientSelect
                              clients={clients}
                              value={item.client_id ?? ''}
                            />
                            <p className="text-xs leading-5 text-slate-400">
                              Moves everything this payer has in Stripe. The
                              client will see it and can open its invoices.
                            </p>
                          </PortalForm>

                          {!item.service_key && (
                            <PortalForm
                              action={namePayment}
                              submitLabel="Name it"
                              busyLabel="Saving…"
                              resetOnSuccess={false}
                              compact
                            >
                              <input
                                type="hidden"
                                name="itemId"
                                value={item.stripe_item_id}
                              />
                              <MonthlySelect />
                            </PortalForm>
                          )}

                          {key && isUpkeep(key) && item.client_id && (
                            <PortalForm
                              action={linkPaymentPlugin}
                              submitLabel="Save plugin"
                              busyLabel="Saving…"
                              resetOnSuccess={false}
                              compact
                            >
                              <input
                                type="hidden"
                                name="itemId"
                                value={item.stripe_item_id}
                              />
                              <label className={labelClass}>
                                Plugin this covers
                                <select
                                  name="serviceId"
                                  defaultValue={item.client_service_id ?? ''}
                                  className={fieldClass}
                                >
                                  <option value="">First one without it</option>
                                  {plugins.map((row) => (
                                    <option key={row.id} value={row.id}>
                                      {row.title ?? row.service_name}
                                    </option>
                                  ))}
                                </select>
                              </label>
                            </PortalForm>
                          )}
                        </div>
                        <p className="mt-4">
                          {stripeLink(
                            `subscriptions/${item.stripe_subscription_id}`,
                            `${owner(item)}, ${name}`,
                          )}
                        </p>
                      </details>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div>
            <h3 className="font-semibold text-white">Billed outside Stripe</h3>
            <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-400">
              For a client who pays you another way. It counts as paid until you
              turn it off.
            </p>
            <div className="mt-3 grid items-start gap-6 lg:grid-cols-2">
              <PortalForm
                action={billOutsideStripe}
                submitLabel="Turn on"
                busyLabel="Saving…"
                compact
              >
                <input type="hidden" name="on" value="yes" />
                <div className="grid gap-3 sm:grid-cols-2">
                  <ClientSelect clients={clients} />
                  <MonthlySelect />
                </div>
              </PortalForm>
              {billing.direct.length > 0 && (
                <ul className="space-y-3">
                  {billing.direct.map((row) => (
                    <li key={row.id} className={cardClass}>
                      <p className="text-sm text-slate-300">
                        <span className="font-semibold text-white">
                          {clientName(row.client_id) ?? 'Client'}
                        </span>{' '}
                        {serviceName(row.service_key)}, since{' '}
                        {formatDay(row.started_at)}
                      </p>
                      <PortalForm
                        action={billOutsideStripe}
                        submitLabel="Turn off"
                        busyLabel="Saving…"
                        compact
                        className="mt-3"
                      >
                        <input type="hidden" name="on" value="no" />
                        <input
                          type="hidden"
                          name="clientId"
                          value={row.client_id}
                        />
                        <input
                          type="hidden"
                          name="serviceKey"
                          value={row.service_key}
                        />
                      </PortalForm>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
