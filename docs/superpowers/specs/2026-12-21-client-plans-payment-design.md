# Plans and payment on the client dashboard (stage 2 of 3)

Status: approved by King Fee on 2026-12-21. Being built; not live.

Stage 1 ("Your services") is live. Its design is
`2026-12-20-client-services-dashboard-design.md`.

## Why

Clients can now see what they have. King Fee wants them to pay monthly for it
from the same page, and wants the dashboard to know who is paying for what.

Today it cannot know:

- Nothing records a purchase after it happens. The site has no Stripe webhook,
  no purchase table and no way for a client to manage billing.
- On the live site, checkout sends every buyer to a general Stripe payment link
  (checked December 21, 2026). The build has no Stripe publishable key, so the
  on-page checkout never loads. Stripe gets the payment, but not which dashboard
  account made it.
- The "Premium" badge comes from a setting King Fee picks by hand, not from a
  payment.

## Decided by King Fee

- Two separate ladders. Honey Bee Online Solutions sells its social media plans
  with its own billing. This dashboard sells only what Fee The Developer already
  publishes. No new prices.
- The client buys the plugin once, then pays Premium monthly. Cancelling keeps
  the plugin.
- The public MCP server is the minimum level, on every plan.
- Plus waits until there is an MCP add-on to sell. The private MCP server waits
  for a price.
- Billing stays on Stripe.

## The plans

| Plan       | Price                          | What the client pays for                      | How they get it                   |
| ---------- | ------------------------------ | --------------------------------------------- | --------------------------------- |
| Free       | $0                             | The dashboard and the public MCP              | Automatic                         |
| Premium    | $25 (Claude) or $20 (ChatGPT)  | Upkeep for one plugin they bought             | Button on that plugin's card      |
| Elite      | from $120 a month              | Website Maintenance & Support                 | Button in the plan panel          |
| Enterprise | from $245 or from $595 a month | Cloud Management, or Fee Developer Protection | "Ask about this"; King Fee quotes |

Prices are read from `lib/pricing-catalog.json`, never typed into the page.

**A higher plan does not include a lower one.** Each is a separate monthly
service, as published. Someone with a Claude plugin and website care pays $25
and $120. The page says "Each service is billed on its own" so nobody expects a
bundle. Bundling would be a new price, and that is King Fee's decision.

**The plan name shown is the highest one being paid for.** A client paying for
plugin upkeep and website care sees "Elite" and both services listed under it.

**Monthly services with no plan name:** Starter Hosting, Public-Data Monitoring
and Developer Change Block. They are listed with their price when a client pays
for them, and do not change the plan name.

**No monthly price exists** for the Gemini, Microsoft 365 or GitHub packages.
Those cards show no Premium button.

## Goals

- A client can start, see and cancel a monthly plan without emailing anyone.
- The plan shown always matches what Stripe is billing.
- King Fee can see every monthly client and every payment problem in one place.
- Stage 3 can ask one question, "what is this client paying for?", and trust the
  answer.

## Non-goals

- No Plus, add-ons, bundles, private MCP or Honey Bee items.
- No access changes on any MCP server. That is stage 3.
- No changes to the public service pages or public checkout.
- No plan switching or pausing inside Stripe's billing page. Moving up is a new
  service.
- No one-time purchases, deposits, or refunds and disputes on them, anywhere in
  this section. Only monthly services.
- One login per client, as now. Several logins per company is separate work.

## What would make this a failure

- Someone sees or manages another company's billing.
- Someone is charged twice for the same thing.
- A paying client is shown as Free, or a lapsed one as paid.
- A client loses urgent requests they have today.

## What the client sees

### Plan panel

A "Your plan" panel directly above "Your services".

```
YOUR PLAN
Elite                                        [Manage billing]
Website Maintenance & Support   $120 a month   Renews January 21
Claude Plugin Maintenance       $25 a month    Renews January 9
Each service is billed on its own. Cancel any time.
```

On Free:

```
YOUR PLAN
Free
Your dashboard and the Fee The Developer MCP are included.

Premium      Keep your plugin up to date      from $20 a month
Elite        Website care                     from $120 a month   [Start Elite]
Enterprise   Cloud management or protection   from $245 a month   [Ask about this]
```

Plans above the client's own stay listed, so moving up is always visible. The
Premium row says "Start it from your plugin's card" when a delivered plugin has
no upkeep, and links to the Claude and ChatGPT packages when they have no plugin.

States, in plain words:

| Situation                                     | What the panel says                                                    | Counts as paid  |
| --------------------------------------------- | ---------------------------------------------------------------------- | --------------- |
| Paid up                                       | "Renews {date}"                                                        | Yes             |
| Cancelled, time left                          | "Ends {date}. You won't be charged again."                             | Yes, until then |
| A renewal failed, Stripe has not ended it     | "Your last payment didn't go through. Update your card."               | Yes, meanwhile  |
| First payment not finished, or still clearing | "Waiting for your first payment"                                       | No              |
| Card declined at checkout                     | "Your first payment hasn't gone through yet", and they can start again | No              |
| Ends after more payments                      | "Renews {date}. Ends {date}."                                          | Yes, until then |
| King Fee paused collection in Stripe          | "Paused"                                                               | No              |
| Unpaid after the last retry, or ended         | No longer listed                                                       | No              |
| Billed outside Stripe (set in admin)          | "Billed directly by Fee The Developer"                                 | Yes             |
| Cannot be read                                | "We can't show your plan right now." No plan name or buy buttons       | Unknown         |

**The first payment must actually arrive.** Stripe marks some subscriptions
active before that: bank debits still clearing, and invoices emailed but not
paid. The dashboard waits for the first invoice to be paid, including one a full
discount brings to $0. A service that is waiting or paused still blocks buying
the same thing again.

If a client has a discount such as the veteran 30%, the line adds "before your
discount", and the exact amount is on their Stripe invoices.

### Plugin cards

For the Claude Plugin Package, ChatGPT Plugin Package and All-Platform AI
Package:

- **Being set up:** "Premium starts when your plugin is delivered: $25 a month."
- **Active, no upkeep paid:** a "Start Premium, $25 a month" button.
- **Active, upkeep paid:** "Premium: kept up to date".

The All-Platform package has both upkeeps, so its button starts both in one
payment and shows both prices ($25 and $20 a month). A second plugin has its own
card and its own upkeep, as published.

### Care plans as services

A care plan paid through Stripe appears as a service card with the status
Active, unless King Fee already assigned that service. It also removes the
matching suggestion from "Available to add", using the stage 1 rules.

### Paying

The button opens Stripe's own checkout page, made by our server for that signed-in
account. Next to it: "Renews monthly until you cancel." Discount codes work, as
they do today. Afterwards the client returns to the dashboard, which confirms
the payment with Stripe before saying "You're on Elite."

"Manage billing" opens Stripe's billing page, where they can change the card and
see invoices. Each service in the panel also has its own "Cancel" link, which
opens Stripe's cancel step for that service and ends it when the paid month is
over. It needs its own link because Stripe's billing page can hide Cancel while a
payment is overdue. The All-Platform pair is one payment, so it is cancelled
together, and the link says so.

### When Elite cannot be started online

Elite's published price is a starting price for one site. The button shows
"Ask about this" instead of "Start Elite" when the client:

- has more than one website on the dashboard,
- has a care service assigned, or a project at Ongoing care, with no payment on
  record, because they may already pay another way, or
- already has Fee Developer Protection.

### Accounts not attached to a client record

They see Free, and may start Elite. The payment is tied to their sign-in. When
King Fee later creates their client record, the plan moves to it at their next
visit. If their sign-in matches more than one client record, nothing moves by
itself and King Fee chooses.

A client whose record King Fee has switched off still sees what they are paying
for and can cancel it, but cannot buy.

## The "Premium" setting that exists today

`portal_clients.tier` stops meaning a plan. It becomes a "Priority requests"
switch in admin, and still decides who can mark a request urgent. No stored value
changes, so nobody loses anything.

- The "Premium" badge becomes the plan name from Stripe, and is hidden on Free.
- "Urgent (premium)" becomes "Urgent". "Premium support" becomes "Priority
  support".
- New clients in the admin form still start with it on, as now.

Paying for a plan does not switch it on, because no published plan promises it.

## What King Fee sees in admin

A "Plans and payments" section.

- **Needs attention:** monthly payments with no client attached, monthly payments
  for a service the site does not recognise, failed payments, refunds, disputes,
  fraud warnings, the same service or overlapping care paid for twice, and upkeep
  still billing on a plugin marked Ended. Each has a link to it in Stripe and a
  "Mark handled" button. Nothing is cancelled or refunded from the dashboard.
- **All monthly services:** client, service, plan, price, state and next date.
- **Attach to a client:** for payments made through a private or public payment
  link. Shows the payer's name and email from Stripe, read at that moment and not
  stored. For plugin upkeep, King Fee also picks which plugin, and can move an
  attached payment to another client, for example when someone's email changes and
  they get a new record.
- **Name the service:** for a monthly payment the site does not recognise. King
  Fee picks which published service it is, or dismisses it.
- **Billed outside Stripe:** King Fee can mark a published monthly service as
  billed directly for a client. It counts as paid until switched off. Nothing
  turns this on by itself, so a lapsed plan is never mistaken for one.
- **Refresh from Stripe:** re-reads everything. The first use brings in
  subscriptions that already exist.

**Quoted prices.** For an Enterprise quote, or Elite at another price, King Fee
creates the subscription in Stripe under the same product with the quoted amount.
The site recognises the product and shows the amount being charged. When a client
moves from Elite or the Developer Change Block to Fee Developer Protection, King
Fee ends the old one in Stripe at the same time. If both keep billing, they
appear under Needs attention.

New plans, cancellations and problems also go to Google Chat, through the alert
already built for requests and files, once its address is set.

## Rules

### Who a payment belongs to

1. Our server creates or reuses a Stripe customer for the signed-in account
   before opening checkout, and saves that link. Every later event is matched by
   Stripe customer id.
2. A session made by the site's on-page checkout for a signed-in visitor also
   counts, because our server set the account on it.
3. Everything else goes to King Fee's list. An email typed at checkout is never
   enough, and neither is an account id carried by a payment link, because the
   buyer can edit that address. A wrong match would show one company another's
   invoices.

Once attached to a client, a payment stays with that client until King Fee moves
it. One client may have several Stripe customers, for example after an
old one is attached. "Manage billing" then offers one entry for each.

### Keeping the plan right

- Stripe is the record. The dashboard keeps a copy so pages load without waiting
  for Stripe.
- Stripe notifies `POST /api/stripe/webhook`. The site checks Stripe's signature
  on the untouched body and refuses anything unsigned or older than five minutes.
- For each notice it re-reads the subscription from Stripe and saves that, rather
  than trusting the notice. Repeats and late arrivals are then harmless. An older
  read never replaces a newer one.
- If saving fails, the site answers with an error so Stripe sends it again.
- Notices handled: checkout completed and async payment succeeded or failed;
  subscription created, updated, deleted, paused and resumed; invoice paid and
  payment failed; refund; dispute opened; early fraud warning. Any that do not
  lead to a subscription are ignored.
- A refund or dispute alerts King Fee and does not change the plan. Only the
  subscription's own state does.
- A service is recognised by the `catalog_slug` tag on its Stripe price, then on
  its product. The lookup key is not used, because it moves to the new price when
  prices change. A subscription with no known tag goes to King Fee's list and is
  never shown to a client until it is named.
- The price shown is the one in the client's own subscription, so an older
  client keeps seeing what they really pay.

### Not charging twice

Before opening checkout the server asks Stripe directly, not only the saved copy.

- One upkeep per plugin card, and one Elite per client.
- Elite is refused for a client on Fee Developer Protection, which already covers
  site care.
- The server also looks in Stripe for a live payment for the same service under
  any of the account's verified emails. If one is not attached yet, checkout does
  not open. The client reads "We may already have a payment for this. Fee The
  Developer will check." and it goes to King Fee's list. No billing details are
  shown, because an email match is only a hint. If King Fee marks it handled
  without attaching it, that payment is someone else's and checkout opens.
- Starting checkout again closes the earlier unfinished one for the same thing,
  so two open tabs cannot both be paid. This also lets someone whose card was
  declined try again at once.
- If a duplicate still happens, for example through a payment link, King Fee sees
  it under Needs attention.

### Access

- The browser sends only which service or plugin was clicked. Account, price and
  customer all come from the server.
- Premium can be started only for a plugin that belongs to that client and is
  Active.
- Billing and cancel pages open only for customers linked to the signed-in
  account.
- Admin actions need a studio admin, as now.
- No card details, payer emails or payer names are stored.

## Data

New migration 0007. Existing tables do not change.

- **Billing customers:** Stripe customer id, plus the client or the sign-in it
  belongs to, or neither while unattached.
- **Subscription items:** one row per monthly service, because one subscription
  can hold two. Stripe ids, service, state, price, renewal date, end date,
  discount yes or no, whether the first payment arrived, the plugin it covers if
  any, and when Stripe was read.
- **Billed outside Stripe:** client, service, and when King Fee turned it on and
  off.
- **Billing notices:** what King Fee needs to look at, and whether it was handled.
  Each Stripe event is stored once.

Deleting a client leaves the billing rows unattached rather than deleting them.

One server function answers "what is this account paying for?" The dashboard,
admin and stage 3 all use it.

## Switching it on safely

There are two switches, so existing payers can be sorted out before anyone sees a
buy button.

1. **Admin side:** appears once migration 0007, the Stripe key and the webhook
   secret are present. King Fee imports and attaches existing payers here.
2. **Client side:** a separate "show plans to clients" setting in Cloudflare, off
   by default. The plan panel, plugin buttons and paid service cards stay hidden
   until it is on, and turning it off hides them again.

Until then the dashboard looks as it does now, except for the reworded "Priority"
labels.

## Approaches considered

**Knowing who pays**

1. **Stripe notifies the site, and the site keeps a copy (chosen).** Quick pages,
   failed payments noticed at once, and stage 3 can rely on it. Costs a webhook
   and a migration.
2. **Ask Stripe each time the dashboard opens.** Less to build, but every visit
   waits on Stripe, and nobody hears about a failed payment.
3. **King Fee sets the plan by hand.** Already possible, but wrong as soon as a
   card fails.
4. **Clerk's billing.** A second record of who pays, separate from the products
   and prices already in Stripe.

**Taking the payment**

1. **Stripe's own page, opened by our server (chosen).** Works with the secret
   key alone, and always knows the account.
2. **The on-page checkout.** Keeps the client on the site, but needs the missing
   publishable key, from the matching Stripe account.
3. **The existing payment links.** Nothing to build, but they cannot be trusted
   to say who paid.

## How it is checked

- Automated tests with a stand-in for Stripe: plan from subscriptions, every
  state in the table above, repeated and out-of-order notices, bad and old
  signatures, unknown services, two services in one subscription, double-charge
  refusals, and matching rules.
- In a Stripe sandbox, where no real money moves: buy each plan, renew, fail a
  payment, recover it, cancel (also while overdue), pause, refund, dispute, pay by
  a slow bank debit, email an invoice, and use a veteran code. Stripe's test
  clocks cover the renewals.
- In a local browser at desktop, tablet and 390px: Free, Premium, Elite, a client
  with both, an account with no client record, and a second client who must not
  see or open the first one's billing.
- Urgent requests still work for everyone who has them today.
- Existing portal and pricing tests, type check, lint and production build pass.

## Going live

Each step needs King Fee's yes.

1. **Confirm the Stripe account.** The live secret key, the payment links and the
   new webhook must all belong to "Fee The Developer LLC". Not confirmed: the
   Stripe connection available during this design opens Runner Gang's account, so
   it was not read. Also check whether anyone still pays monthly through the older
   "Fee The Developer" Stripe account. The site cannot import those, so King Fee
   would mark them as billed outside Stripe or move them first.
2. Apply migration 0007.
3. Merge, which deploys. Nobody sees plans yet.
4. In Stripe: check the key's permissions, set up the billing page (card,
   invoices, cancel at period end, no switching or pausing), and choose to cancel
   a subscription after its final failed retry.
5. Create the webhook and save its secret in Cloudflare. The admin section
   appears.
6. Press "Refresh from Stripe" and attach existing payers.
7. Turn on "show plans to clients".
8. King Fee makes one real purchase, sees it on the dashboard, then cancels and
   refunds it.

## Not part of this, worth knowing

- **Public checkout:** it needs the LLC account's publishable key in Cloudflare's
  build settings to load on the page. Until then it uses payment links,
  and signed-in buyers there land on King Fee's list.
- **Sales tax:** checkout collects none today and this does not change that.
  Whether monthly services are taxable, and where, is a question for King Fee's
  tax adviser. If tax is needed, Stripe Tax also needs a registration in each
  place before it collects anything:
  https://docs.stripe.com/billing/taxes/collect-taxes.md

## Left to the builder

File, component and column names, exact spacing, Google Chat wording, and how
signatures are verified on Cloudflare, following the existing dashboard style,
`DESIGN.md` and the way the site already calls Stripe. Stay on the Stripe version
the site already uses. Never list payment methods in code; Stripe's settings
decide.
