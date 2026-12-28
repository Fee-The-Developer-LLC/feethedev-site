/**
 * Rules for the payment meter: a fixed balance a client pays off in scheduled
 * payments that the studio records in admin. Nothing here charges a card.
 *
 * Pure: rows and typed form text in, plain objects out. Money is whole cents
 * and is never parsed as a decimal number. Dates are plain YYYY-MM-DD days;
 * "today" is the day in America/Chicago, like the rest of the dashboard.
 */
import type {
  PortalClientBalanceRow,
  PortalClientPaymentRow,
} from '@/lib/db/types';

/** Boxes King Fee can turn on for one client. Off until a row says on. */
export const CLIENT_BOXES = [
  { id: 'payments', label: 'Payment meter' },
  // The rules for these two are in lib/portal/connections.ts.
  { id: 'links', label: 'Links' },
  { id: 'connections', label: 'Connections' },
  // The rules for this one are in lib/portal/site-editor.ts.
  { id: 'site-editor', label: 'Site editor' },
  // The rules for this one are in lib/portal/assistant.ts.
  { id: 'assistant', label: 'Assistant' },
] as const;
export type ClientBoxId = (typeof CLIENT_BOXES)[number]['id'];

export const BALANCE_LIMITS = {
  planLabel: 40,
  note: 200,
  /** $1,000,000. */
  maxCents: 100_000_000,
  maxIntervalDays: 366,
  /** The most payments a balance may take when each is the minimum. */
  maxPayments: 600,
  /** Dates outside these are typing mistakes (year 202, year 20270). */
  minDate: '2000-01-01',
  maxDate: '2100-12-31',
} as const;

const DAY_MS = 86_400_000;
const MONEY = /^\$?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?$/;
const PLAIN_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Typed dollars ("500", "$1,250.50") to cents, or null when it is not money. */
export function parseDollars(raw: string): number | null {
  const match = MONEY.exec(raw.trim());
  if (!match) return null;
  const whole = Number(match[1].replace(/,/g, ''));
  const part = Number((match[2] ?? '').padEnd(2, '0'));
  const cents = whole * 100 + part;
  return Number.isSafeInteger(cents) ? cents : null;
}

/** "$125", "$125.50", "$1,250". */
export function formatCents(cents: number): string {
  const size = Math.abs(cents);
  const part = size % 100;
  const dollars = Math.floor(size / 100).toLocaleString('en-US');
  const tail = part ? `.${String(part).padStart(2, '0')}` : '';
  return `${cents < 0 ? '-' : ''}$${dollars}${tail}`;
}

/** Midnight UTC of a plain date, or null when it is not a real calendar day. */
function utcTime(value: string): number | null {
  const match = PLAIN_DATE.exec(value);
  if (!match) return null;
  const [year, month, day] = [match[1], match[2], match[3]].map(Number);
  const time = Date.UTC(year, month - 1, day);
  const back = new Date(time);
  return back.getUTCFullYear() === year &&
    back.getUTCMonth() === month - 1 &&
    back.getUTCDate() === day
    ? time
    : null;
}

export const isPlainDate = (value: string): boolean => utcTime(value) !== null;

/** A real calendar day inside the range the forms accept. */
const isUsableDate = (value: string): boolean =>
  isPlainDate(value) &&
  value >= BALANCE_LIMITS.minDate &&
  value <= BALANCE_LIMITS.maxDate;

/** The furthest instant a JavaScript date can hold. */
const MAX_TIME = 8.64e15;

/**
 * A plain date moved by whole days. An unreadable date, or a move past what a
 * date can hold, comes back as is: this never throws.
 */
export function addDays(date: string, days: number): string {
  const time = utcTime(date);
  if (time === null) return date;
  const moved = time + days * DAY_MS;
  if (!Number.isFinite(moved) || Math.abs(moved) > MAX_TIME) return date;
  return new Date(moved).toISOString().slice(0, 10);
}

/** The calendar day it is in a time zone, as YYYY-MM-DD. */
export function dayIn(now: Date, timeZone = 'America/Chicago'): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const pick = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? '';
  return `${pick('year')}-${pick('month')}-${pick('day')}`;
}

const dayFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

/** "Jan 28, 2027". An unreadable date comes back as is. */
export function formatDay(date: string): string {
  const time = utcTime(date);
  return time === null ? date : dayFormat.format(new Date(time));
}

export type BalanceView = {
  planLabel: string | null;
  totalCents: number;
  paidCents: number;
  leftCents: number;
  /** Whole percent paid. 100 only when nothing is left. */
  percent: number;
  paidInFull: boolean;
  minimumCents: number;
  intervalDays: number;
  /** The next scheduled payment. Null when paid in full. */
  next: { date: string; amountCents: number } | null;
  /** Payments still to make when each one is the minimum. */
  paymentsLeft: number;
  /** The last scheduled date when each payment is the minimum. */
  payoffDate: string | null;
  /** Newest first. Removed payments are left out. */
  payments: {
    id: string;
    amountCents: number;
    paidOn: string;
    note: string | null;
  }[];
};

/** The first scheduled date on or after today. */
function nextDueDate(
  firstDue: string,
  intervalDays: number,
  today: string,
): string | null {
  const first = utcTime(firstDue);
  const now = utcTime(today);
  if (first === null || now === null) return null;
  if (now <= first) return firstDue;
  const daysPast = Math.round((now - first) / DAY_MS);
  return addDays(firstDue, Math.ceil(daysPast / intervalDays) * intervalDays);
}

/** What the client's payment meter shows. `today` is a plain date. */
export function balanceView(
  balance: PortalClientBalanceRow,
  payments: PortalClientPaymentRow[],
  today: string,
): BalanceView {
  const kept = payments
    .filter((payment) => !payment.voided_at)
    .sort(
      (a, b) =>
        b.paid_on.localeCompare(a.paid_on) ||
        b.created_at.localeCompare(a.created_at),
    );
  const totalCents = balance.total_cents;
  const paidCents = kept.reduce((sum, row) => sum + row.amount_cents, 0);
  const leftCents = Math.max(0, totalCents - paidCents);
  const paidInFull = leftCents === 0;
  const minimumCents = Math.max(1, balance.minimum_cents);
  const intervalDays = Math.max(1, balance.interval_days);

  const date = paidInFull
    ? null
    : nextDueDate(balance.first_due, intervalDays, today);
  const paymentsLeft = Math.ceil(leftCents / minimumCents);

  return {
    planLabel: balance.plan_label,
    totalCents,
    paidCents,
    leftCents,
    percent: paidInFull
      ? 100
      : Math.min(99, Math.max(0, Math.floor((paidCents * 100) / totalCents))),
    paidInFull,
    minimumCents,
    intervalDays,
    next: date
      ? { date, amountCents: Math.min(minimumCents, leftCents) }
      : null,
    paymentsLeft,
    // A saved row outside the form's limits must not break the page.
    payoffDate:
      date && paymentsLeft <= BALANCE_LIMITS.maxPayments
        ? addDays(date, (paymentsLeft - 1) * intervalDays)
        : null,
    payments: kept.map((row) => ({
      id: row.id,
      amountCents: row.amount_cents,
      paidOn: row.paid_on,
      note: row.note,
    })),
  };
}

type Parsed<T> = { ok: true; value: T } | { ok: false; message: string };
const refuse = (message: string) => ({ ok: false as const, message });

export type BalanceInput = {
  planLabel: string | null;
  totalCents: number;
  minimumCents: number;
  firstDue: string;
  intervalDays: number;
};

/** Checks the admin "balance" form. Over a limit is refused, never cut. */
export function parseBalanceInput(raw: {
  planLabel: string;
  total: string;
  minimum: string;
  firstDue: string;
  intervalDays: string;
}): Parsed<BalanceInput> {
  const planLabel = raw.planLabel.trim();
  if (planLabel.length > BALANCE_LIMITS.planLabel) {
    return refuse(
      `Keep the plan name to ${BALANCE_LIMITS.planLabel} characters or fewer.`,
    );
  }
  const totalCents = parseDollars(raw.total);
  if (totalCents === null || totalCents <= 0) {
    return refuse('Enter the total as dollars, like 500 or 500.00.');
  }
  if (totalCents > BALANCE_LIMITS.maxCents) {
    return refuse(
      `The total cannot be more than ${formatCents(BALANCE_LIMITS.maxCents)}.`,
    );
  }
  const minimumCents = parseDollars(raw.minimum);
  if (minimumCents === null || minimumCents <= 0) {
    return refuse('Enter the minimum payment as dollars, like 50.');
  }
  if (minimumCents > totalCents) {
    return refuse('The minimum payment cannot be more than the total.');
  }
  if (Math.ceil(totalCents / minimumCents) > BALANCE_LIMITS.maxPayments) {
    return refuse(
      `That minimum would take more than ${BALANCE_LIMITS.maxPayments} payments. Raise the minimum.`,
    );
  }
  const firstDue = raw.firstDue.trim();
  if (!isUsableDate(firstDue)) {
    return refuse('Pick the date of the first scheduled payment.');
  }
  const interval = raw.intervalDays.trim();
  const intervalDays = /^\d{1,3}$/.test(interval) ? Number(interval) : 0;
  if (intervalDays < 1 || intervalDays > BALANCE_LIMITS.maxIntervalDays) {
    return refuse(
      `Days between payments is a whole number from 1 to ${BALANCE_LIMITS.maxIntervalDays}.`,
    );
  }
  return {
    ok: true,
    value: {
      planLabel: planLabel || null,
      totalCents,
      minimumCents,
      firstDue,
      intervalDays,
    },
  };
}

export type PaymentInput = {
  amountCents: number;
  paidOn: string;
  note: string | null;
};

/** Checks the admin "record a payment" form against what is left today. */
export function parsePaymentInput(
  raw: { amount: string; paidOn: string; note: string },
  context: { today: string; leftCents: number },
): Parsed<PaymentInput> {
  const amountCents = parseDollars(raw.amount);
  if (amountCents === null || amountCents <= 0) {
    return refuse('Enter the payment as dollars, like 50 or 50.00.');
  }
  if (context.leftCents <= 0) {
    return refuse('This balance is already paid in full.');
  }
  if (amountCents > context.leftCents) {
    return refuse(
      `That is more than the ${formatCents(context.leftCents)} left on the balance.`,
    );
  }
  const paidOn = raw.paidOn.trim();
  if (!isUsableDate(paidOn)) {
    return refuse('Pick the date the payment was made.');
  }
  if (paidOn > context.today) {
    return refuse('The payment date cannot be in the future.');
  }
  const note = raw.note.trim();
  if (note.length > BALANCE_LIMITS.note) {
    return refuse(
      `Keep the note to ${BALANCE_LIMITS.note} characters or fewer.`,
    );
  }
  return { ok: true, value: { amountCents, paidOn, note: note || null } };
}
