import {
  recordClientPayment,
  saveClientBalance,
  voidClientPayment,
} from '@/app/dashboard/admin/balance-actions';
import {
  PortalForm,
  fieldClass,
  labelClass,
} from '@/components/portal/PortalForm';
import type { PortalClientBalanceRow, PortalClientRow } from '@/lib/db/types';
import { balanceView, formatCents, formatDay } from '@/lib/portal/balance';
import type { AdminBalances as AdminBalancesData } from '@/lib/portal/server';

const optional = <span className="font-normal text-slate-400">(optional)</span>;

const subheadClass = 'text-sm font-semibold text-white';

/** Cents as the text a money field takes: 12500 is "125.00". */
const asField = (cents: number) =>
  `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;

/**
 * Fields shared by the set-up and change forms. No maxLength on the plan name:
 * a browser would cut a long paste without saying so, while the server refuses
 * it with a reason.
 */
function BalanceFields({
  balance,
  shown = false,
}: {
  balance?: PortalClientBalanceRow;
  shown?: boolean;
}) {
  return (
    <>
      <label className={labelClass}>
        Plan name {optional}
        <input
          name="planLabel"
          defaultValue={balance?.plan_label ?? ''}
          placeholder="Lifetime"
          className={fieldClass}
        />
        <span className="mt-1 block text-xs font-normal leading-5 text-slate-400">
          Shows on the badge beside the client&apos;s name.
        </span>
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={labelClass}>
          Total
          <input
            name="total"
            required
            inputMode="decimal"
            defaultValue={balance ? asField(balance.total_cents) : ''}
            placeholder="500.00"
            className={fieldClass}
          />
        </label>
        <label className={labelClass}>
          Minimum payment
          <input
            name="minimum"
            required
            inputMode="decimal"
            defaultValue={balance ? asField(balance.minimum_cents) : ''}
            placeholder="50.00"
            className={fieldClass}
          />
        </label>
        <label className={labelClass}>
          First payment date
          <input
            name="firstDue"
            type="date"
            required
            defaultValue={balance?.first_due ?? ''}
            className={fieldClass}
          />
        </label>
        <label className={labelClass}>
          Days between payments
          <input
            name="intervalDays"
            type="number"
            required
            min={1}
            max={366}
            step={1}
            defaultValue={balance?.interval_days ?? 30}
            className={fieldClass}
          />
        </label>
      </div>
      <label className="flex items-start gap-3 text-sm font-medium text-slate-200">
        <input
          name="show"
          type="checkbox"
          defaultChecked={shown}
          className="mt-0.5 h-4 w-4 shrink-0 accent-plasma"
        />
        <span>
          Show the payment meter on this client&apos;s dashboard
          <span className="mt-0.5 block text-xs font-normal leading-5 text-slate-400">
            Off, the client sees no balance. The plan name still shows.
          </span>
        </span>
      </label>
    </>
  );
}

/**
 * Admin: boxes that differ per client. The first is the payment meter: a
 * balance the studio keeps by hand. Nothing here charges a card.
 */
export function AdminBalances({
  clients,
  data,
  today,
  className,
  eyebrowClassName,
}: {
  clients: PortalClientRow[];
  data: AdminBalancesData | null;
  /** The day in America/Chicago, YYYY-MM-DD. */
  today: string;
  className: string;
  eyebrowClassName: string;
}) {
  const balanceFor = (clientId: string) =>
    data?.balances.find((row) => row.client_id === clientId);
  const withBalance = clients.filter((client) => balanceFor(client.id));
  const withoutBalance = clients.filter((client) => !balanceFor(client.id));

  return (
    <section
      id="client-boxes"
      aria-labelledby="client-boxes-heading"
      className={`${className} scroll-mt-24 lg:col-span-2`}
    >
      <p className={eyebrowClassName}>Per client</p>
      <h2
        id="client-boxes-heading"
        className="mt-2 text-2xl font-semibold text-white"
      >
        Client boxes
      </h2>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">
        Extra boxes for one client&apos;s dashboard. Each is off until you turn
        it on here. The payment meter shows a balance you keep by hand: record
        each payment when it arrives. Nothing is charged to a card.
      </p>

      {!data ? (
        <p className="mt-4 text-sm text-coral">
          Client boxes could not be read. This needs database update 0008
          (0008_client_boxes.sql).
        </p>
      ) : clients.length === 0 ? (
        <p className="mt-4 text-sm text-slate-400">Attach a client first.</p>
      ) : (
        <div className="mt-5 grid items-start gap-6 lg:grid-cols-2">
          <div>
            <h3 className={subheadClass}>Set up a balance</h3>
            {withoutBalance.length === 0 ? (
              <p className="mt-3 text-sm text-slate-400">
                Every client has a balance. Change one from the list.
              </p>
            ) : (
              <PortalForm
                action={saveClientBalance}
                submitLabel="Save balance"
                busyLabel="Saving…"
                className="mt-3"
              >
                <label className={labelClass}>
                  Client
                  {/* No default: a balance saved to the wrong client shows
                      them another company's money. */}
                  <select
                    name="clientId"
                    required
                    defaultValue=""
                    className={fieldClass}
                  >
                    <option value="">Pick a client</option>
                    {withoutBalance.map((client) => (
                      <option key={client.id} value={client.id}>
                        {client.display_name} ({client.email})
                      </option>
                    ))}
                  </select>
                </label>
                <BalanceFields />
              </PortalForm>
            )}
          </div>

          <div className="space-y-3">
            <h3 className={subheadClass}>Balances</h3>
            {withBalance.length === 0 && (
              <p className="text-sm text-slate-400">No balances set up yet.</p>
            )}
            {withBalance.map((client) => {
              const balance = balanceFor(client.id)!;
              const payments = data.payments.filter(
                (row) => row.client_id === client.id,
              );
              const shown = data.boxes.some(
                (row) => row.client_id === client.id && row.box === 'payments',
              );
              const view = balanceView(balance, payments, today);
              return (
                <details
                  key={client.id}
                  className="rounded-2xl border border-white/10 bg-black/25 p-5"
                >
                  <summary className="cursor-pointer">
                    <span className="font-semibold text-white">
                      {client.display_name}
                    </span>
                    {client.company && (
                      <span className="text-slate-400">
                        {' '}
                        · {client.company}
                      </span>
                    )}
                    <span className="mt-1 block text-xs tabular-nums text-slate-400">
                      {view.planLabel ? `${view.planLabel} · ` : ''}
                      {formatCents(view.paidCents)} of{' '}
                      {formatCents(view.totalCents)} paid ·{' '}
                      {view.next
                        ? `next ${formatDay(view.next.date)}, ${formatCents(view.next.amountCents)}`
                        : view.paidInFull
                          ? 'paid in full'
                          : 'no next date'}{' '}
                      · {shown ? 'meter showing' : 'meter hidden'}
                    </span>
                  </summary>

                  <div className="mt-5 space-y-6">
                    {!view.paidInFull && (
                      <div>
                        <h4 className={subheadClass}>Record a payment</h4>
                        <PortalForm
                          action={recordClientPayment}
                          submitLabel="Record payment"
                          busyLabel="Recording…"
                          compact
                          className="mt-3"
                        >
                          <input
                            type="hidden"
                            name="clientId"
                            value={client.id}
                          />
                          <div className="grid gap-3 sm:grid-cols-2">
                            <label className={labelClass}>
                              Amount
                              <input
                                name="amount"
                                required
                                inputMode="decimal"
                                placeholder={asField(
                                  view.next?.amountCents ?? view.leftCents,
                                )}
                                className={fieldClass}
                              />
                            </label>
                            <label className={labelClass}>
                              Date paid
                              <input
                                name="paidOn"
                                type="date"
                                required
                                defaultValue={today}
                                className={fieldClass}
                              />
                            </label>
                          </div>
                          <label className={labelClass}>
                            Note {optional}
                            <input
                              name="note"
                              placeholder="Shown to the client, such as Deposit"
                              className={fieldClass}
                            />
                          </label>
                        </PortalForm>
                      </div>
                    )}

                    <div>
                      <h4 className={subheadClass}>Payments</h4>
                      {payments.length === 0 ? (
                        <p className="mt-2 text-sm text-slate-400">
                          None recorded yet.
                        </p>
                      ) : (
                        <ul className="mt-2 divide-y divide-white/10">
                          {payments.map((row) => (
                            <li
                              key={row.id}
                              className="flex flex-wrap items-start justify-between gap-3 py-3"
                            >
                              <p
                                className={`min-w-0 text-sm tabular-nums ${row.voided_at ? 'text-slate-500 line-through' : 'text-slate-200'}`}
                              >
                                {formatDay(row.paid_on)} ·{' '}
                                {formatCents(row.amount_cents)}
                                {row.note && (
                                  <span className="text-slate-400">
                                    {' '}
                                    · {row.note}
                                  </span>
                                )}
                              </p>
                              {row.voided_at ? (
                                <span className="text-xs text-slate-400">
                                  Removed, not counted
                                </span>
                              ) : (
                                // Two steps, so one stray click cannot
                                // take a payment off a client's balance.
                                <details className="text-right">
                                  <summary className="cursor-pointer text-xs font-semibold text-slate-300 hover:text-white">
                                    Remove
                                    <span className="sr-only">
                                      {' '}
                                      the {formatCents(row.amount_cents)}{' '}
                                      payment of {formatDay(row.paid_on)}
                                    </span>
                                  </summary>
                                  <PortalForm
                                    action={voidClientPayment}
                                    submitLabel={`Remove ${formatCents(row.amount_cents)}, ${formatDay(row.paid_on)}`}
                                    busyLabel="Removing…"
                                    resetOnSuccess={false}
                                    compact
                                    className="mt-2"
                                  >
                                    <input
                                      type="hidden"
                                      name="paymentId"
                                      value={row.id}
                                    />
                                  </PortalForm>
                                </details>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                      <p className="mt-2 text-xs leading-5 text-slate-400">
                        Remove keeps the record and stops counting it.
                      </p>
                    </div>

                    <div>
                      <h4 className={subheadClass}>Change the balance</h4>
                      <PortalForm
                        action={saveClientBalance}
                        submitLabel="Save balance"
                        busyLabel="Saving…"
                        resetOnSuccess={false}
                        compact
                        className="mt-3"
                      >
                        <input
                          type="hidden"
                          name="clientId"
                          value={client.id}
                        />
                        <BalanceFields balance={balance} shown={shown} />
                      </PortalForm>
                    </div>
                  </div>
                </details>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
