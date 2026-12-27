# Boxes that differ per client on the dashboard (part 1: payment meter)

Status: part 1 approved by King Fee on 2026-12-27 ("good"). Built and tested
locally on `feat/client-dashboard-boxes`; not committed, not live.

## Why

King Fee: "All dashboards are different." The first client to need more than
the standard dashboard pays off a fixed balance in scheduled payments and has a
lifetime plan, and the dashboard has no way to show either. This repository is
public, so the client is not named here. Today every client sees the same boxes, the plan badge only knows the
monthly plans, and nothing records a payment made outside Stripe.

## Decided by King Fee

- Dashboards differ per client. The first client gets boxes other clients do
  not.
- Her plan is Lifetime.
- A payment meter with a bar: $500 total, $125 paid, the rest left.
- Scheduled payments every 30 days. The first is January 28 (taken as 2027,
  said on 2026-12-27). Her minimum payment is $50.

## The parts

Each part gets its own design and approval. This document covers part 1 only.

| Part                                                                                                        | Status                                                                                      |
| ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 1. Per-client switches, payment meter, Lifetime label                                                       | Approved. This document.                                                                    |
| 2. Notices box (to do, update, learn) and site links                                                        | Approved as described on 2026-12-27. Waits on the Google Workspace answer below.            |
| 3. Social media business profiles                                                                           | Asked for on 2026-12-27. Design proposed, not yet approved.                                 |
| 4. Connector for Claude, ChatGPT, Muse, Grok and Gemini                                                     | Asked for on 2026-12-27. Each app's own steps must be read from its help pages first.       |
| 5. Google Workspace portal (sync, notices, scheduling, drives, courses, to-dos)                             | Asked for on 2026-12-27. Changes part 2, so it is settled before part 2 is built.           |
| 6. Site editor tied to her repository (change, pull request, publish)                                       | Blocked: the repository address no longer resolves, and it needs a new GitHub credential.   |
| 7. Assistant in the dashboard (finding things, updates, to-dos, recommendations from site health and tasks) | Asked for on 2026-12-27. Builds on parts 2 and 5, so it comes after them. Not yet designed. |

### Part 4: what each app's own help page says (read 2026-12-27)

Read again before any step is written; these pages change.

| App     | Can a client add her own connector by its address?                                                                                                               | Source                                                                                              |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Claude  | Yes, on every plan. Free accounts get one.                                                                                                                       | https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp |
| ChatGPT | Only Business, Enterprise and Edu, on the web. On Business, only admins and owners. Personal plans: not found.                                                   | https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt               |
| Gemini  | Only a personal Google account, 18 or over, in the US, in English. Not a work or school account, so not the clients' Google Workspace sign-ins.                  | https://support.google.com/gemini/answer/17209137                                                   |
| Grok    | Yes, all users, at grok.com/connectors. Sign-in for a custom server is not described.                                                                            | https://docs.grok.com/grok/connectors                                                               |
| Muse    | Meta's Muse. It can build a "Custom Connector" in conversation; pasting a connector address is not described for the app, only for the developer tool Muse Code. | https://www.meta.com/help/artificial-intelligence/1687253048996149/                                 |

## Goals

- King Fee can turn a box on for one client without changing any other client's
  dashboard.
- The client sees what she has paid, what is left, when the next payment is
  scheduled and the least she can pay.
- King Fee records each payment in admin in under a minute.
- The plan badge can say "Lifetime".

## Non-goals

- Taking a payment. Nothing here charges a card or talks to Stripe.
- Late fees, reminders or emails.
- Changing the monthly plans (design of 2026-12-21).

## What would make this a failure

- Another client sees a box they were not given.
- The meter shows a number King Fee did not enter.
- The page reads as if a card will be charged.
- A payment recorded twice by a double click.

## What the client sees

A "Payments" box above "Your services", only when King Fee has turned it on:

```
PAYMENTS                                              Lifetime
Your balance
$125 paid of $500                                          25%
[##########..............................]
$375 left

Next payment     Jan 28, 2027, $50 minimum
Schedule         Every 30 days. At the minimum: 8 payments, done by Aug 26, 2027.

Payments so far
Dec 20, 2026     $125     Deposit

Fee The Developer records each payment. Nothing is charged from this page.
```

When nothing is left it says "Paid in full", the bar is full and the schedule
lines are gone. The badge beside her name reads "Lifetime".

## What King Fee sees in admin

A "Client boxes" section in `/dashboard/admin`:

- **Set up a balance:** client, plan name (optional, such as Lifetime), total,
  minimum payment, first payment date, days between payments, and a tick box
  "Show the payment meter on this client's dashboard".
- Per client with a balance: the same fields to change, a short **Record a
  payment** form (amount, date paid, optional note) and the list of payments,
  each with **Remove**.

## Rules

- A box is off until its switch is on for that client.
- Paid is the sum of recorded payments that were not removed. Left is the total
  minus paid, never below zero.
- The next payment date is the first scheduled date on or after today
  (America/Chicago). Scheduled dates are the first date plus whole intervals.
- The next amount is the minimum, or what is left if that is less.
- "Done by" assumes the minimum each time: the next date plus one interval for
  each further payment.
- A payment cannot be more than what is left, cannot be dated in the future, and
  the total cannot be set below what is already paid.
- Remove hides a payment and keeps the record. Nothing is deleted.
- The plan name shows on the badge whenever it is set, with or without the
  meter. It wins over the monthly plan name.
- Limits: plan name 40 characters, note 200, total up to $1,000,000, interval 1
  to 366 days, at most 600 payments at the minimum, dates from 2000 to 2100.
  Over the limit is refused, not cut.
- The client id comes from the sign-in. Every write requires a studio admin.

## Data

Migration `0008_client_boxes.sql`, three new tables, nothing in 0001-0007
changed:

- `portal_client_boxes (client_id, box)`: a row means the box is on.
- `portal_client_balances (client_id, plan_label, total_cents, minimum_cents,
first_due, interval_days)`: one per client.
- `portal_client_payments (id, submission_id, client_id, amount_cents, paid_on,
note, voided_at)`.

The dashboard works before the migration is applied: the boxes stay hidden.

## Approaches considered

1. **Per-client switches plus a studio-kept ledger (chosen).** Small, matches
   how services are assigned today, and needs no payment provider.
2. **Stripe payment plan.** Stripe would hold the schedule and charge her card.
   Rejected for now: King Fee asked for a meter, not automatic charges, and the
   live Stripe account switch is still gated.
3. **One fixed "tier" of dashboard per plan.** Rejected: King Fee said dashboards
   differ per client, not per plan.

## Calls made by the builder (not decided by King Fee)

- The meter shows the schedule, not lateness. A missed date is not flagged; the
  next scheduled date is shown instead.
- An early payment lowers what is left but does not move the next date: paid on
  Jan 20, the box still says "Next payment Jan 28" until that day passes. King
  Fee may want the date to move on; that needs a rule for which payments count
  toward which date.
- Remove takes two clicks, so a stray click cannot take a payment off a balance.
- "Done by" at the minimum pace is shown.
- The box sits above "Your services".
- Payments are removed (hidden), never deleted.

## Open before monthly plans are switched on

Plans are off today (`PORTAL_PLANS`). Once they are on, a Lifetime client would
see the monthly plan panel, with its "Start" buttons, right under her meter.
Decide then whether a studio-set plan name hides that panel.

## How it is checked

- `scripts/portal-balance.test.mjs`: the rules above, including her numbers
  ($500, $125, $50, every 30 days from 2027-01-28 gives 8 payments ending
  2027-08-26 with a last payment of $25).
- `npm run lint`, `npx tsc --noEmit`, `npm run portal:test`, `npm run build`.

## Going live (each needs King Fee's yes)

1. Commit, push and open a pull request.
2. Apply migration 0008 to production.
3. Merge (this deploys the site).
4. In admin: set up her balance, record the $125 payment with its real date,
   tick the box.
