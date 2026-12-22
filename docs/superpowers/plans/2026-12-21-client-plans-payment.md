# Plans and Payment Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Clients start, see and cancel monthly plans on the dashboard, and the studio sees every monthly payment, with Stripe as the record.

**Architecture:** Pure rules decide plan, offers, refusals and alerts from rows. A billing module copies subscriptions from Stripe into D1, driven by a signed webhook, a return visit and an admin refresh. Buying and cancelling happen on Stripe's own pages, opened by server actions.

**Tech Stack:** Next.js 15 on Cloudflare Workers (OpenNext), D1, Clerk, Stripe REST through `fetch`, `node --test` with `node:sqlite` running the real migrations.

**Spec:** `docs/superpowers/specs/2026-12-21-client-plans-payment-design.md`

## Global Constraints

- Prices come from `lib/pricing-catalog.json`; the amount for an existing payer comes from their subscription.
- Stripe version stays `2026-03-25.dahlia`. Never send `payment_method_types`. Send `integration_identifier`.
- Never store or log payer names, payer emails or card details.
- The browser sends only which plugin or plan was clicked, or which subscription to manage.
- An email or a payment link's account id never attaches a payment to a client.
- Existing tables do not change. `portal_clients.tier` keeps deciding urgent requests.
- Admin side needs migration 0007, `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`. Client side also needs `PORTAL_PLANS=on`.
- No commit, push, migration, deploy or live Stripe change without King Fee's yes.

## Review Focus

1. A client opens billing or cancels with another company's subscription id: refused, no Stripe call.
2. Two notices for one subscription arrive in the wrong order: the newer reading stays.
3. A bank debit that has not cleared: "Waiting for your first payment", and the same thing cannot be bought again.
4. Stripe or D1 is unavailable: the dashboard still opens, shows no plan name, and offers nothing.
5. A payer who used a payment link clicks Start before being attached: refused, and listed for the studio.

## Files

| File                                                               | Responsibility                                                                        |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| `migrations/0007_portal_billing.sql`                               | Four tables: customers, subscription items, direct billing, notices                   |
| `lib/stripe-api.ts`                                                | One Stripe request helper (moved from `lib/stripe-checkout.ts`), `StripeError`        |
| `lib/stripe-signature.ts`                                          | `verifyStripeSignature(body, header, secret, nowMs)`                                  |
| `lib/portal/plans.ts`                                              | Pure rules. No runtime imports                                                        |
| `lib/portal/billing.ts`                                            | Copying Stripe to D1, webhook events, ownership, checkout, billing pages, admin reads |
| `app/api/stripe/webhook/route.ts`                                  | Reads the raw body, verifies, hands over                                              |
| `app/dashboard/billing-actions.ts`                                 | Client actions: start upkeep, start Elite, manage, cancel                             |
| `app/dashboard/admin/billing-actions.ts`                           | Studio actions: refresh, attach, name, direct billing, mark handled                   |
| `components/portal/PlanPanel.tsx`, `BillingButton.tsx`             | Plan panel; button that opens a Stripe page                                           |
| `components/portal/AdminBilling.tsx`                               | "Plans and payments"                                                                  |
| `scripts/portal-plans.test.mjs`, `scripts/portal-billing.test.mjs` | Rules; Stripe stand-in with real SQL                                                  |

Modified: `lib/db/index.ts` and `types.ts` (settings, rows), `lib/portal/server.ts` (switched-off and multiple client records), `lib/portal/service-view.ts` and `services.ts` (paid care cards, plugin upkeep), `lib/portal/notify.ts`, both dashboard pages, `ClientWorkspaceView.tsx`, `ServicesSection.tsx`, `package.json`, `.env.example`, `CLOUDFLARE_DEPLOYMENT.md`.

## Tasks

### Task 1: Tables, Stripe helper and signature

- [ ] Write failing tests: a valid signature passes; a changed body, wrong secret, missing header and a 301-second-old stamp fail; a second `v1` value is accepted (secret rotation).
- [ ] Write 0007, the helper and the verifier. `lib/stripe-checkout.ts` keeps its behaviour.
- [ ] `npm run portal:test` passes.

### Task 2: Plan rules

Produces: `itemState(item)`, `isPaid(state)`, `currentPlan(lines)`, `upkeepFor(service, context)`, `eliteAction(context)`, `buildPlanView(context)`, `careRows(context)`, `attention(context)`.

- [ ] Write failing tests for every row of the design's state table, the highest-plan rule, each reason Elite becomes "Ask about this", upkeep allocation across two plugins and the All-Platform pair, an unlinked upkeep blocking a second purchase, direct billing, and every kind of admin alert.
- [ ] Implement; tests pass.

### Task 3: Copying from Stripe

Produces: `syncSubscription(deps, id)`, `handleStripeEvent(deps, event)`, `claimCustomers(deps, viewer)`, `loadOwnerBilling(deps, owner)`, `refreshFromStripe(deps)`.

- [ ] Write failing tests with a Stripe stand-in over real SQL: repeats, wrong order, two services in one subscription, unknown service, first payment waiting then paid, on-page checkout linking, payment-link account id ignored, one-time events ignored, refund, dispute and fraud notices once each, failure returns an error.
- [ ] Implement, then the webhook route; tests pass.

### Task 4: Buying and managing

Produces: `startCheckout(deps, viewer, target)`, `openBilling(deps, viewer, target)`.

- [ ] Write failing tests: right price and customer, price mismatch refused, plugin of another client refused, not-yet-active plugin refused, already-paid refused from a fresh Stripe read, unattached payer with the same email refused and listed, earlier open checkout closed, another company's subscription refused, overdue plan can be cancelled.
- [ ] Implement with the client actions; tests pass.

### Task 5: Client screens

- [ ] Plan panel, plugin upkeep, paid care cards, plan badge, "Priority" wording, return message, switched-off client.
- [ ] Type check and lint pass.

### Task 6: Admin screens

- [ ] "Plans and payments" with every action in the design, "Priority requests" switch wording, Google Chat alerts.
- [ ] Type check and lint pass.

### Task 7: Prove it

- [ ] Independent review of the whole change; fix what it finds.
- [ ] Production build in the isolated copy, real browser at 1440, 768 and 390px, before and after 0007, both switches off and on, with a Stripe stand-in.
- [ ] Existing portal and pricing tests, format check, `DESIGN.md` and deployment notes.
- [ ] Stripe sandbox pass from the design's checklist. Needs a sandbox key from King Fee.
