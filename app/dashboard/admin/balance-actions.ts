'use server';

import { revalidatePath } from 'next/cache';

import { getDb, nowIso } from '@/lib/db';
import {
  dayIn,
  formatCents,
  parseBalanceInput,
  parsePaymentInput,
} from '@/lib/portal/balance';
import { getPortalViewer } from '@/lib/portal/server';
import type { ActionResult } from '@/lib/portal/shared';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Db = NonNullable<ReturnType<typeof getDb>>;

const denied: ActionResult = { ok: false, message: 'Studio access required.' };
const failed = (message: string): ActionResult => ({ ok: false, message });

/**
 * Form text. The cap is far above every limit, so a long paste reaches the
 * rules in lib/portal/balance.ts and is refused with a reason, not cut here.
 */
function text(form: FormData, field: string): string {
  const value = form.get(field);
  return typeof value === 'string' ? value.trim().slice(0, 1000) : '';
}

async function requireAdmin(): Promise<Db | null> {
  const viewer = await getPortalViewer();
  const db = getDb();
  if (!viewer?.isAdmin || !db) return null;
  return db;
}

function done(message: string): ActionResult {
  revalidatePath('/dashboard');
  revalidatePath('/dashboard/admin');
  return { ok: true, message };
}

/** What to say when a write fails; names the migration when it is missing. */
function couldNot(what: string, error: unknown): ActionResult {
  console.error(`[portal] ${what} failed`, error);
  const missing = String(error).includes('no such table');
  return failed(
    `Could not ${what}.${missing ? ' This needs database update 0008.' : ''}`,
  );
}

/** Payments that count: recorded and not removed. */
async function paidSoFar(db: Db, clientId: string): Promise<number> {
  const row = await db
    .prepare(
      `select coalesce(sum(amount_cents), 0) as paid from portal_client_payments
       where client_id = ? and voided_at is null`,
    )
    .bind(clientId)
    .first<{ paid: number }>();
  return row?.paid ?? 0;
}

/** Sets up or changes one client's balance and turns their meter on or off. */
export async function saveClientBalance(form: FormData): Promise<ActionResult> {
  const db = await requireAdmin();
  if (!db) return denied;

  const clientId = text(form, 'clientId');
  if (!UUID.test(clientId)) return failed('Pick a client.');
  const input = parseBalanceInput({
    planLabel: text(form, 'planLabel'),
    total: text(form, 'total'),
    minimum: text(form, 'minimum'),
    firstDue: text(form, 'firstDue'),
    intervalDays: text(form, 'intervalDays'),
  });
  if (!input.ok) return failed(input.message);
  const { planLabel, totalCents, minimumCents, firstDue, intervalDays } =
    input.value;
  const show = form.get('show') === 'on';

  const now = nowIso();
  try {
    const client = await db
      .prepare('select display_name from portal_clients where id = ?')
      .bind(clientId)
      .first<{ display_name: string }>();
    if (!client) return failed('That client no longer exists.');
    const paid = await paidSoFar(db, clientId);
    if (totalCents < paid) {
      return failed(
        `The total cannot be less than the ${formatCents(paid)} already recorded.`,
      );
    }
    await db.batch([
      db
        .prepare(
          `insert into portal_client_balances
            (client_id, plan_label, total_cents, minimum_cents, first_due,
             interval_days, created_at, updated_at)
           values (?, ?, ?, ?, ?, ?, ?, ?)
           on conflict (client_id) do update set
             plan_label = excluded.plan_label,
             total_cents = excluded.total_cents,
             minimum_cents = excluded.minimum_cents,
             first_due = excluded.first_due,
             interval_days = excluded.interval_days,
             updated_at = excluded.updated_at`,
        )
        .bind(
          clientId,
          planLabel,
          totalCents,
          minimumCents,
          firstDue,
          intervalDays,
          now,
          now,
        ),
      show
        ? db
            .prepare(
              `insert into portal_client_boxes (client_id, box, created_at)
               values (?, 'payments', ?)
               on conflict (client_id, box) do nothing`,
            )
            .bind(clientId, now)
        : db
            .prepare(
              `delete from portal_client_boxes
               where client_id = ? and box = 'payments'`,
            )
            .bind(clientId),
    ]);
    return done(
      `Balance saved for ${client.display_name}. Their payment meter is ${show ? 'showing' : 'hidden'}.`,
    );
  } catch (error) {
    return couldNot('save the balance', error);
  }
}

/** Records one payment the studio received. Nothing is charged. */
export async function recordClientPayment(
  form: FormData,
): Promise<ActionResult> {
  const db = await requireAdmin();
  if (!db) return denied;

  const submissionId = text(form, 'submissionId');
  const clientId = text(form, 'clientId');
  if (!UUID.test(submissionId)) {
    return failed('Refresh the page and try again.');
  }
  if (!UUID.test(clientId)) return failed('Pick a client.');

  try {
    const balance = await db
      .prepare(
        'select total_cents from portal_client_balances where client_id = ?',
      )
      .bind(clientId)
      .first<{ total_cents: number }>();
    if (!balance) return failed('Set up a balance for this client first.');

    // A double click sends the same submission id. Say it is saved instead of
    // refusing the second one as more than what is left.
    const repeat = await db
      .prepare('select id from portal_client_payments where submission_id = ?')
      .bind(submissionId)
      .first();
    if (repeat) return done('That payment is already recorded.');

    const paid = await paidSoFar(db, clientId);
    const input = parsePaymentInput(
      {
        amount: text(form, 'amount'),
        paidOn: text(form, 'paidOn'),
        note: text(form, 'note'),
      },
      { today: dayIn(new Date()), leftCents: balance.total_cents - paid },
    );
    if (!input.ok) return failed(input.message);
    const { amountCents, paidOn, note } = input.value;

    // The amount is checked again inside the insert, so two payments saved at
    // the same moment cannot add up to more than the total.
    const saved = await db
      .prepare(
        `insert into portal_client_payments
          (id, submission_id, client_id, amount_cents, paid_on, note, created_at)
         select ?, ?, ?, ?, ?, ?, ?
         where (
           select coalesce(sum(amount_cents), 0) from portal_client_payments
           where client_id = ? and voided_at is null
         ) + ? <= (
           select total_cents from portal_client_balances where client_id = ?
         )
         on conflict (submission_id) do nothing`,
      )
      .bind(
        crypto.randomUUID(),
        submissionId,
        clientId,
        amountCents,
        paidOn,
        note,
        nowIso(),
        clientId,
        amountCents,
        clientId,
      )
      .run();
    if (!saved.meta.changes) {
      return failed(
        'The balance changed while this was saving. Refresh the page and try again.',
      );
    }

    const left = balance.total_cents - paid - amountCents;
    return done(
      `${formatCents(amountCents)} recorded. ${left > 0 ? `${formatCents(left)} left.` : 'Paid in full.'}`,
    );
  } catch (error) {
    return couldNot('record the payment', error);
  }
}

/** "Remove": the payment stops counting and the row is kept. */
export async function voidClientPayment(form: FormData): Promise<ActionResult> {
  const db = await requireAdmin();
  if (!db) return denied;

  const paymentId = text(form, 'paymentId');
  if (!UUID.test(paymentId)) return failed('Refresh the page and try again.');

  try {
    const result = await db
      .prepare(
        `update portal_client_payments set voided_at = ?
         where id = ? and voided_at is null`,
      )
      .bind(nowIso(), paymentId)
      .run();
    if (!result.meta.changes) {
      return failed('That payment was already removed.');
    }
    return done('Payment removed. It no longer counts.');
  } catch (error) {
    return couldNot('remove the payment', error);
  }
}
