# Per-client boxes, payment meter and Lifetime label: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let King Fee turn a payment meter on for one client, record payments
against a fixed balance, and show a studio-set plan name such as Lifetime.

**Architecture:** All money, date and form rules live in one pure module that
Node tests directly. Three new D1 tables hold the switches, the balance and the
payments. The dashboard and admin pages only load rows and render.

**Tech stack:** Next 15 server components and server actions, Cloudflare D1,
Clerk, Tailwind, `node --test`.

**Spec:** [design](../specs/2026-12-27-client-dashboard-boxes-design.md)

**Execution:** native, in one session, then one independent review. King Fee
approved the design on 2026-12-27.

## Global constraints

- No commit, push, pull request, production migration or merge without King
  Fee's yes for that step. Tasks end with checks, not commits.
- Nothing charges a card. No Stripe call, no new dependency.
- Tables in 0001-0007 do not change. The dashboard works before 0008 is applied.
- A box is off until its switch is on for that client.
- The client id comes from the sign-in. Every write requires a studio admin.
- Money is whole cents. No floating-point arithmetic on dollars.
- Dates are plain `YYYY-MM-DD` days. "Today" is the day in America/Chicago.
- Limits: plan name 40, note 200, total up to $1,000,000, interval 1 to 366
  days, at most 600 payments at the minimum, dates from 2000 to 2100. Over the
  limit is refused, not cut.

## Review focus

1. Today is exactly a scheduled date: that date is the next payment, not the one
   after.
2. The minimum is more than what is left: the next amount is what is left.
3. A removed payment does not count as paid.
4. Typed money: `$1,250.50`, `50` and `0.29` parse exactly; `5.555`, `-5`,
   `1e3` and `abc` are refused.
5. Paid is more than the total (total lowered later): left is 0, the bar is
   100%, never a negative number.
6. `2027-02-30` is refused; adding 30 days to Jan 28 crosses the month
   correctly; 9 pm in Chicago is still that day although UTC is the next.

Each has a test in Task 1.

## Files

| File                                           | Responsibility                                                  |
| ---------------------------------------------- | --------------------------------------------------------------- |
| `lib/portal/balance.ts` (new)                  | Pure rules: money, dates, the meter view, form checks           |
| `scripts/portal-balance.test.mjs` (new)        | Tests for the rules                                             |
| `migrations/0008_client_boxes.sql` (new)       | Three tables                                                    |
| `lib/db/types.ts`                              | Row types for the three tables                                  |
| `lib/portal/server.ts`                         | `loadClientBalance`, `loadAdminBalances`                        |
| `app/dashboard/admin/balance-actions.ts` (new) | `saveClientBalance`, `recordClientPayment`, `voidClientPayment` |
| `components/portal/AdminBalances.tsx` (new)    | Admin "Client boxes" section                                    |
| `components/portal/PaymentMeter.tsx` (new)     | Client "Payments" box                                           |
| `app/dashboard/admin/page.tsx`                 | Load and render `AdminBalances`                                 |
| `app/dashboard/page.tsx`                       | Load the balance, build the view, pass it down                  |
| `components/portal/ClientWorkspaceView.tsx`    | Badge uses the plan name; render `PaymentMeter`                 |
| `package.json`                                 | Add the test file to `portal:test`                              |

---

### Task 1: Rules

**Files:** create `lib/portal/balance.ts`, `scripts/portal-balance.test.mjs`;
modify `package.json` (`portal:test` gains `scripts/portal-balance.test.mjs`).

**Produces:**

```ts
export const CLIENT_BOXES: readonly { id: 'payments'; label: string }[];
export type ClientBoxId = 'payments';
export const BALANCE_LIMITS: {
  planLabel: 40;
  note: 200;
  maxCents: 100_000_000;
  maxIntervalDays: 366;
};
export function parseDollars(raw: string): number | null; // cents
export function formatCents(cents: number): string; // "$125", "$125.50", "$1,250"
export function isPlainDate(value: string): boolean;
export function addDays(date: string, days: number): string;
export function dayIn(now: Date, timeZone?: string): string; // default America/Chicago
export function formatDay(date: string): string; // "Jan 28, 2027"
export type BalanceView = {
  planLabel: string | null;
  totalCents: number;
  paidCents: number;
  leftCents: number;
  percent: number; // 0-100, whole, 100 only when nothing is left
  paidInFull: boolean;
  minimumCents: number;
  intervalDays: number;
  next: { date: string; amountCents: number } | null;
  paymentsLeft: number; // at the minimum pace
  payoffDate: string | null; // at the minimum pace
  payments: {
    id: string;
    amountCents: number;
    paidOn: string;
    note: string | null;
  }[];
};
export function balanceView(
  balance: PortalClientBalanceRow,
  payments: PortalClientPaymentRow[],
  today: string,
): BalanceView;
type Parsed<T> = { ok: true; value: T } | { ok: false; message: string };
export function parseBalanceInput(raw: {
  planLabel: string;
  total: string;
  minimum: string;
  firstDue: string;
  intervalDays: string;
}): Parsed<{
  planLabel: string | null;
  totalCents: number;
  minimumCents: number;
  firstDue: string;
  intervalDays: number;
}>;
export function parsePaymentInput(
  raw: { amount: string; paidOn: string; note: string },
  context: { today: string; leftCents: number },
): Parsed<{ amountCents: number; paidOn: string; note: string | null }>;
```

- [ ] **Step 1: Write the failing tests** in `scripts/portal-balance.test.mjs`
      (same header as `scripts/portal-plans.test.mjs`). Names and assertions:
  - `her numbers`: balance 50000 / minimum 5000 / first `2027-01-28` / every 30
    days, one payment of 12500, today `2026-12-27` gives paid 12500, left
    37500, percent 25, next `{ date: '2027-01-28', amountCents: 5000 }`,
    paymentsLeft 8, payoffDate `2027-08-26`, paidInFull false.
  - `a scheduled date is the next payment on that day`: today `2027-01-28` gives
    `2027-01-28`; today `2027-01-29` gives `2027-02-27`; today `2027-02-27`
    gives `2027-02-27`.
  - `the last payment is what is left`: left 2500 with minimum 5000 gives next
    amount 2500, paymentsLeft 1, payoffDate equal to the next date.
  - `a removed payment does not count`: a payment with `voided_at` set is not in
    paid and not in `payments`.
  - `paid in full`: paid equal to total gives left 0, percent 100, next null,
    payoffDate null, paymentsLeft 0; paid above total gives the same, left 0.
  - `percent is 100 only when nothing is left`: 49999 of 50000 gives 99.
  - `payments are newest first`.
  - `money parses exactly`: `$1,250.50` is 125050, `50` is 5000, `0.29` is 29,
    `500.5` is 50050; `5.555`, `-5`, `1e3`, `abc`, empty and `1,25` are null.
  - `money prints`: 12500 is `$125`, 12550 is `$125.50`, 125000 is `$1,250`.
  - `dates`: `2027-02-30` and `2027-1-5` are not plain dates;
    `addDays('2027-01-28', 30)` is `2027-02-27`;
    `dayIn(new Date('2027-01-29T03:00:00Z'))` is `2027-01-28`;
    `formatDay('2027-01-28')` is `Jan 28, 2027`.
  - `balance form`: her values parse; minimum above total, total 0, total above
    $1,000,000, interval 0 or 367 or `30.5`, a bad date and a 41-character plan
    name are each refused with a message; a blank plan name is null.
  - `payment form`: 5000 against left 37500 parses; more than left, zero, a
    future date and a 201-character note are refused; a blank note is null.
- [ ] **Step 2: Run** `node --test scripts/portal-balance.test.mjs`. Expected:
      fails, module not found.
- [ ] **Step 3: Implement** `lib/portal/balance.ts`. Money is parsed from the
      string by digits, never `parseFloat`. Dates use `Date.UTC`. The next date
      is `firstDue` when today is on or before it, otherwise `firstDue` plus
      `ceil(daysBetween / interval)` intervals.
- [ ] **Step 4: Run** the same command. Expected: all pass. Add the file to
      `portal:test` and run `npm run portal:test`.

### Task 2: Data

**Files:** create `migrations/0008_client_boxes.sql`; modify `lib/db/types.ts`,
`lib/portal/server.ts`.

**Produces:**

```ts
// lib/db/types.ts
export type PortalClientBoxRow = {
  client_id: string;
  box: string;
  created_at: string;
};
export type PortalClientBalanceRow = {
  client_id: string;
  plan_label: string | null;
  total_cents: number;
  minimum_cents: number;
  first_due: string;
  interval_days: number;
  created_at: string;
  updated_at: string;
};
export type PortalClientPaymentRow = {
  id: string;
  submission_id: string;
  client_id: string;
  amount_cents: number;
  paid_on: string;
  note: string | null;
  voided_at: string | null;
  created_at: string;
};
// lib/portal/server.ts
export type ClientBalance = {
  balance: PortalClientBalanceRow;
  payments: PortalClientPaymentRow[];
  shown: boolean;
};
export async function loadClientBalance(
  clientId: string,
): Promise<ClientBalance | null>;
export type AdminBalances = {
  balances: PortalClientBalanceRow[];
  payments: PortalClientPaymentRow[];
  boxes: PortalClientBoxRow[];
};
export async function loadAdminBalances(): Promise<AdminBalances | null>;
```

- [ ] **Step 1:** Write the migration in the voice of 0006 and 0007: header
      comment, `create table if not exists`, checks that match the limits,
      `portal_client_boxes` primary key `(client_id, box)`,
      `portal_client_payments.submission_id` unique, index on
      `(client_id, paid_on)`, all three `on delete cascade` from
      `portal_clients`.
- [ ] **Step 2:** Add the row types and the two loaders. Both return null when
      the database or the tables are missing, like `loadClientServices`.
      `loadClientBalance` returns null when the client has no balance row.
- [ ] **Step 3: Run** `npx tsc --noEmit`. Expected: no errors.
- [ ] **Step 4:** Apply 0008 to a scratch SQLite file and run one insert per
      table plus one that breaks each check. Expected: the bad rows are refused.

### Task 3: Admin

**Files:** create `app/dashboard/admin/balance-actions.ts`,
`components/portal/AdminBalances.tsx`; modify `app/dashboard/admin/page.tsx`.

**Consumes:** Task 1 parsers and `balanceView`; Task 2 loaders.

**Produces:** three server actions, each `(form: FormData) => Promise<ActionResult>`:

- `saveClientBalance`: fields `clientId`, `planLabel`, `total`, `minimum`,
  `firstDue`, `intervalDays`, `show`. Upserts the balance and sets or clears
  the `payments` box in one batch. Refuses a total below what is already paid.
- `recordClientPayment`: fields `submissionId`, `clientId`, `amount`, `paidOn`,
  `note`. Inserts once per `submissionId`.
- `voidClientPayment`: field `paymentId`. Sets `voided_at`.

- [ ] **Step 1:** Write the actions with the studio-admin check used in
      `app/dashboard/admin/billing-actions.ts`. Read form text with a cap well
      above each limit so the parser refuses instead of the reader cutting.
- [ ] **Step 2:** Write `AdminBalances` after the pattern of `AdminServices`:
      a set-up form on the left listing only clients without a balance, and one
      `<details>` per client with a balance holding the change form, the
      record-a-payment form and the payment list with Remove. Show "needs
      database update 0008" when the data is null.
- [ ] **Step 3:** Render it in the admin page after `AdminBilling`.
- [ ] **Step 4: Run** `npx tsc --noEmit` and `npm run lint`. Expected: clean.

### Task 4: Client

**Files:** create `components/portal/PaymentMeter.tsx`; modify
`app/dashboard/page.tsx`, `components/portal/ClientWorkspaceView.tsx`.

**Consumes:** `loadClientBalance`, `balanceView`, `dayIn`, `BalanceView`.

- [ ] **Step 1:** `PaymentMeter({ view }: { view: BalanceView })`: the layout in
      the spec. The bar is a `role="progressbar"` with `aria-valuenow`, 0 to
      100 and a label that says the amounts in words. Amounts use
      `tabular-nums`. Exact closing copy: "Fee The Developer records each
      payment. Nothing is charged from this page."
- [ ] **Step 2:** The dashboard page loads the balance with the other client
      loads and passes `planLabel` (whenever set) and `balance` (the view, only
      when shown) to `ClientWorkspaceView`.
- [ ] **Step 3:** In `ClientWorkspaceView`, the badge is `planLabel` when set,
      otherwise as before; `PaymentMeter` renders above the plan panel and
      "Your services".
- [ ] **Step 4: Run** `npx tsc --noEmit`, `npm run lint`,
      `npm run portal:test`, `npm run build`. Expected: all pass.

### Task 5: Review

- [ ] One independent reviewer reads the whole change against the spec and this
      plan's review focus. Fix what is confirmed, re-run Task 4 Step 4.

## Review outcome (2026-12-27)

One independent review, no must-fix findings. Changed after it:

- A balance that would take more than 600 minimum payments is refused, and a
  date too far out to hold no longer throws (a $1,000,000 total with a 1 cent
  minimum crashed the admin page).
- A payment date is checked against the day in America/Chicago.
- The over-payment check runs inside the insert.
- The migration refuses dates that are not real calendar days.
- Remove takes two clicks and its button names the amount and date.
- The meter shows the plan name as typed.

Left as is, written in the spec: an early payment does not move the next date,
and a Lifetime client would see the monthly plan panel once plans are on.
