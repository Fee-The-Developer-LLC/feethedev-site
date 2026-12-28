-- The site editor: one client's website repository wired into their dashboard,
-- and the AI apps a client uses.
--
-- King Fee sets a client up in /dashboard/admin ("Client site editor and AI
-- apps") and turns the box on there. The switch is a row in
-- portal_client_boxes (0008): 'site-editor'. The rules are in
-- lib/portal/site-editor.ts and the steps in lib/portal/site-drafts.ts.
--
-- A client may change two things only: the color values in one stylesheet and
-- the pictures in one folder. A change is saved as a draft (a branch named
-- portal/<id> and a pull request in the client's repository) and then
-- published (the pull request is merged). Everything else is sent to the
-- studio as a message.
--
--   portal_client_apps    the AI apps a client uses, so their steps show first
--                         in the Connections box.
--       app               an app id from lib/portal/site-editor.ts (AI_APPS).
--   portal_client_sites   where one client's site lives. One site per client.
--       repo              owner/name on GitHub.
--       branch            the branch the site is published from.
--       colors_path       the stylesheet whose color values may change.
--       images_path       the folder whose pictures may be replaced.
--       site_url          the live site, https only.
--       images_web_path   where that folder shows on the live site.
--       publish_mode      'client' publishes without waiting; 'studio' sends
--                         each change to King Fee to publish.
--       auto_deploy       1 when the site deploys by itself after a merge.
--   portal_site_changes   every draft, and what became of it.
--       head_ref          the draft's branch, portal/<id>.
--       base_sha          the commit the draft was made from.
--       head_sha          the draft's one commit. Publishing merges this
--                         commit and no other.
--       summary           JSON: the colors and pictures changed.
--       status            open (saved), waiting (sent to the studio),
--                         published, discarded (by the client) or declined
--                         (by the studio).
--
-- No key or token is stored here. The GitHub token is the Worker secret
-- PORTAL_SITE_EDITOR_GITHUB_TOKEN.
--
-- Nothing in 0001-0009 is changed. Apply with: npm run db:migrate:remote (or the
-- "D1 migrations" workflow). The dashboard works before it is applied.

create table if not exists portal_client_apps (
  client_id text not null references portal_clients (id) on delete cascade,
  app text not null check (length(app) between 1 and 20),
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  primary key (client_id, app)
);

create table if not exists portal_client_sites (
  client_id text primary key references portal_clients (id) on delete cascade,
  repo text not null check (length(repo) between 3 and 140),
  branch text not null check (length(branch) between 1 and 100),
  colors_path text not null check (length(colors_path) between 1 and 200),
  images_path text not null check (length(images_path) between 1 and 200),
  site_url text not null
    check (site_url like 'https://%' and length(site_url) <= 300),
  images_web_path text not null
    check (images_web_path like '/%' and length(images_web_path) <= 200),
  publish_mode text not null default 'studio'
    check (publish_mode in ('client', 'studio')),
  auto_deploy integer not null default 0 check (auto_deploy in (0, 1)),
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

create table if not exists portal_site_changes (
  id text primary key,
  submission_id text not null unique,
  client_id text not null references portal_clients (id) on delete cascade,
  repo text not null check (length(repo) between 3 and 140),
  branch text not null check (length(branch) between 1 and 100),
  head_ref text not null check (head_ref like 'portal/%'),
  base_sha text not null check (length(base_sha) = 40),
  head_sha text not null check (length(head_sha) = 40),
  pr_number integer not null check (pr_number > 0),
  summary text not null check (length(summary) between 2 and 12000),
  status text not null default 'open'
    check (status in ('open', 'waiting', 'published', 'discarded', 'declined')),
  merged_sha text check (merged_sha is null or length(merged_sha) = 40),
  decided_by text check (decided_by is null or decided_by in ('client', 'studio')),
  decided_at text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
create index if not exists portal_site_changes_client_idx
  on portal_site_changes (client_id, created_at);
-- One draft per client at a time.
create unique index if not exists portal_site_changes_one_draft
  on portal_site_changes (client_id)
  where status in ('open', 'waiting');
