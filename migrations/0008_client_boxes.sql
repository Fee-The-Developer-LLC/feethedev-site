-- Boxes that differ per client on /dashboard, and the payment meter.
--
-- Every client sees the standard dashboard. King Fee turns extra boxes on for
-- one client in /dashboard/admin ("Client boxes"). The first box is the payment
-- meter: a fixed balance the client pays off in scheduled payments.
--
-- The studio records each payment by hand. Nothing here charges a card or talks
-- to Stripe, and no card or bank detail is stored.
--
--   portal_client_boxes     a row means the box is on for that client. No row,
--                           no box. Box names are listed in
--                           lib/portal/balance.ts (CLIENT_BOXES).
--   portal_client_balances  one per client.
--       plan_label          the plan name on the client's badge, such as
--                           Lifetime. Shown whenever it is set.
--       total_cents         the whole balance.
--       minimum_cents       the least a scheduled payment can be.
--       first_due           the first scheduled payment, a real calendar day
--                           written YYYY-MM-DD.
--       interval_days       days between scheduled payments.
--   portal_client_payments  one row per payment received.
--       paid_on             the day it was paid, a plain date.
--       voided_at           set by "Remove" in admin. The row is kept and no
--                           longer counts.
--
-- Nothing in 0001-0007 is changed. Apply with: npm run db:migrate:remote (or the
-- "D1 migrations" workflow). The dashboard works before it is applied.

create table if not exists portal_client_boxes (
  client_id text not null references portal_clients (id) on delete cascade,
  box text not null check (length(box) between 1 and 40),
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  primary key (client_id, box)
);

create table if not exists portal_client_balances (
  client_id text primary key references portal_clients (id) on delete cascade,
  plan_label text check (plan_label is null or length(plan_label) between 1 and 40),
  total_cents integer not null check (total_cents between 1 and 100000000),
  minimum_cents integer not null
    check (minimum_cents between 1 and total_cents),
  first_due text not null
    check (first_due between '2000-01-01' and '2100-12-31'
      and date(first_due) is first_due),
  interval_days integer not null default 30
    check (interval_days between 1 and 366),
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

create table if not exists portal_client_payments (
  id text primary key,
  submission_id text not null unique,
  client_id text not null references portal_clients (id) on delete cascade,
  amount_cents integer not null check (amount_cents between 1 and 100000000),
  paid_on text not null
    check (paid_on between '2000-01-01' and '2100-12-31'
      and date(paid_on) is paid_on),
  note text check (note is null or length(note) between 1 and 200),
  voided_at text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
create index if not exists portal_client_payments_client_idx
  on portal_client_payments (client_id, paid_on);
