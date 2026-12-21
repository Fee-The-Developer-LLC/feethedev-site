-- Services a client has, shown as cards in "Your services" on /dashboard.
--
-- King Fee adds and edits rows in /dashboard/admin. There is no delete: status
-- 'ended' hides a service from the client and keeps the record. The Fee The
-- Developer MCP and Website cards are automatic and are not stored here.
--
--   service_key   a slug from lib/pricing-catalog.json, or 'mcp-public' /
--                 'mcp-private' (lib/portal/services.ts).
--   service_name  the name when it was added, still shown if the service later
--                 leaves the price list.
--   link_url      shown to the client. Never a key, password or signed link.
--   features      one per line; blank falls back to the published list.
--
-- One client may have the same service twice (a second use case is a second
-- plugin), so only submission_id is unique. Nothing in 0001-0005 is changed.
--
-- Same conventions as 0001_init.sql. Apply with: npm run db:migrate:remote
-- (or the "D1 migrations" workflow). The dashboard works before it is applied.

create table if not exists portal_client_services (
  id text primary key,
  submission_id text not null unique,
  client_id text not null references portal_clients (id) on delete cascade,
  service_key text not null check (length(service_key) between 1 and 100),
  service_name text not null check (length(service_name) between 1 and 200),
  title text check (title is null or length(title) between 1 and 120),
  status text not null default 'setup'
    check (status in ('setup', 'active', 'paused', 'ended')),
  link_url text check (link_url is null or (link_url like 'https://%' and length(link_url) <= 500)),
  features text check (features is null or length(features) <= 1500),
  note text check (note is null or length(note) <= 300),
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
create index if not exists portal_client_services_client_idx
  on portal_client_services (client_id, created_at);
