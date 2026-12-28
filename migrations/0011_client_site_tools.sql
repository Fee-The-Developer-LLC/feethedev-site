-- A client's own website, and the tools the studio has turned on for it.
--
-- King Fee connects a site and ticks its tools in /dashboard/admin ("Client
-- site tools"). Each save signs the list and sends it to the site, and the site
-- answers with every tool it has and where each stands. The rules are in
-- lib/portal/site-tools.ts.
--
--   portal_client_site_tools   one website per client.
--       origin       https://the-site, no path. The signed list is only ever
--                    sent to this address.
--       tools_on     JSON array of the tool keys the studio turned on. The
--                    keys come from the site's own answer, so nothing about a
--                    client's tools is in this repository.
--       seq          the list's number. It goes up on every send, so a site
--                    can refuse an older list that arrives late.
--       report       JSON: what the site last answered. Tool names, on or
--                    off, ready or not, and the names of settings a tool still
--                    needs. Never a key or a password.
--       sent_at      when a list was last sent, delivered or not.
--       send_error   why the last send failed. Null after a delivered one.
--
-- This is not portal_client_sites (0010), which holds where the site editor
-- finds a client's repository. The two do not depend on each other.
--
-- Nothing in 0001-0010 is changed. Apply with: npm run db:migrate:remote (or the
-- "D1 migrations" workflow). The dashboard works before it is applied.

create table if not exists portal_client_site_tools (
  client_id text primary key references portal_clients (id) on delete cascade,
  origin text not null unique
    check (origin like 'https://%' and length(origin) <= 200),
  tools_on text not null default '[]',
  seq integer not null default 0 check (seq >= 0),
  report text,
  reported_at text,
  sent_at text,
  send_error text check (send_error is null or length(send_error) <= 300),
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
