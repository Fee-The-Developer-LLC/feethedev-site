-- Links and tasks for one client, shown in two boxes on /dashboard.
--
-- King Fee turns each box on for one client in /dashboard/admin ("Client links
-- and connections"). The switches are rows in portal_client_boxes (0008):
-- 'links' and 'connections'. The rules are in lib/portal/connections.ts.
--
--   portal_client_links   a link in the Links box: the client's website or a
--                         social media or business profile.
--       kind              a link kind from lib/portal/connections.ts
--                         (LINK_KINDS), such as instagram.
--       label             the name on the button. Blank uses the kind's name.
--       url               https only. Never a key, password or signed link.
--       removed_at        set by "Remove" in admin. The row is kept and no
--                         longer shows.
--   portal_client_tasks   something the client has to do, shown in the
--                         Connections box. The first are Google Workspace ones.
--       topic             a topic from lib/portal/connections.ts (TASK_TOPICS).
--       preset            the ready-made task it came from (WORKSPACE_TASKS),
--                         so the same one is not assigned twice.
--       done_at, done_by  when it was marked done, and by the client or the
--                         studio.
--       removed_at        set by "Remove" in admin. The row is kept.
--
-- Each client's live site link stays on portal_projects.site_url and shows in
-- the Links box without a row here.
--
-- Nothing in 0001-0008 is changed. Apply with: npm run db:migrate:remote (or the
-- "D1 migrations" workflow). The dashboard works before it is applied.

create table if not exists portal_client_links (
  id text primary key,
  submission_id text not null unique,
  client_id text not null references portal_clients (id) on delete cascade,
  kind text not null check (length(kind) between 1 and 40),
  label text check (label is null or length(label) between 1 and 60),
  url text not null check (url like 'https://%' and length(url) <= 500),
  removed_at text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
create index if not exists portal_client_links_client_idx
  on portal_client_links (client_id, created_at);

create table if not exists portal_client_tasks (
  id text primary key,
  submission_id text not null unique,
  client_id text not null references portal_clients (id) on delete cascade,
  topic text not null check (length(topic) between 1 and 40),
  preset text check (preset is null or length(preset) between 1 and 40),
  title text not null check (length(title) between 3 and 120),
  details text check (details is null or length(details) between 1 and 500),
  link_url text
    check (link_url is null
      or (link_url like 'https://%' and length(link_url) <= 500)),
  done_at text,
  done_by text check (done_by is null or done_by in ('client', 'studio')),
  removed_at text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  check ((done_at is null) = (done_by is null))
);
create index if not exists portal_client_tasks_client_idx
  on portal_client_tasks (client_id, created_at);
