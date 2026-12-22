-- Monthly plans on /dashboard and "Plans and payments" in /dashboard/admin.
--
-- Stripe is the record. portal_subscription_items is a copy, rewritten from a
-- fresh Stripe read by the webhook, by a client returning from Stripe, and by
-- "Refresh from Stripe". No payer name, payer email or card detail is stored.
--
--   portal_billing_customers   who a Stripe customer belongs to. client_id once
--                              attached; clerk_user_id for a sign-in that has
--                              no client record yet; neither while unattached.
--   portal_subscription_items  one row per monthly service, because one
--                              subscription can hold two.
--       service_key            from the Stripe price or product tag.
--       studio_service_key     picked in admin when Stripe carries no known tag.
--       paid_once              1 after any invoice was paid. Stripe can call a
--                              subscription active before that.
--       client_service_id      the plugin an upkeep covers.
--       studio_linked          1 when that was picked in admin.
--       read_at                when Stripe was read (ms). An older read never
--                              replaces a newer one.
--   portal_direct_billing      services billed outside Stripe, set in admin.
--   portal_billing_notices     alerts, one row each. The id says what happened,
--                              so a repeated Stripe notice adds nothing.
--
-- Nothing in 0001-0006 is changed. Apply with: npm run db:migrate:remote (or the
-- "D1 migrations" workflow). The dashboard works before it is applied.

create table if not exists portal_billing_customers (
  stripe_customer_id text primary key check (stripe_customer_id like 'cus_%'),
  client_id text references portal_clients (id) on delete set null,
  clerk_user_id text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
create index if not exists portal_billing_customers_client_idx
  on portal_billing_customers (client_id);
create index if not exists portal_billing_customers_user_idx
  on portal_billing_customers (clerk_user_id);

create table if not exists portal_subscription_items (
  stripe_item_id text primary key,
  stripe_subscription_id text not null,
  stripe_customer_id text not null
    references portal_billing_customers (stripe_customer_id),
  service_key text,
  studio_service_key text,
  service_name text not null check (length(service_name) between 1 and 200),
  status text not null,
  paid_once integer not null default 0 check (paid_once in (0, 1)),
  collection_paused integer not null default 0
    check (collection_paused in (0, 1)),
  amount_cents integer,
  currency text not null default 'usd',
  billing_interval text not null default 'month',
  interval_count integer not null default 1,
  discounted integer not null default 0 check (discounted in (0, 1)),
  current_period_end text,
  ends_at text,
  client_service_id text
    references portal_client_services (id) on delete set null,
  studio_linked integer not null default 0 check (studio_linked in (0, 1)),
  read_at integer not null,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
create index if not exists portal_subscription_items_sub_idx
  on portal_subscription_items (stripe_subscription_id);
create index if not exists portal_subscription_items_customer_idx
  on portal_subscription_items (stripe_customer_id);

create table if not exists portal_direct_billing (
  id text primary key,
  client_id text not null references portal_clients (id) on delete cascade,
  service_key text not null check (length(service_key) between 1 and 100),
  started_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ended_at text
);
create unique index if not exists portal_direct_billing_open_idx
  on portal_direct_billing (client_id, service_key) where ended_at is null;

create table if not exists portal_billing_notices (
  id text primary key check (length(id) between 1 and 300),
  kind text not null,
  stripe_subscription_id text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  handled_at text
);
create index if not exists portal_billing_notices_open_idx
  on portal_billing_notices (created_at) where handled_at is null;
