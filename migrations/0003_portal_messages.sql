-- Client messages: one conversation per client between the client and the
-- studio, optionally tagged to one of the client's projects.
--
-- Same conventions as 0001_init.sql. Every read and write goes through the
-- site's Worker after the Clerk session is checked, and every client query is
-- scoped by the client_id resolved from that session, never from form input.
--
-- read_at is set when the other side has seen the message: a studio message
-- is marked read when the client opens /dashboard, a client message when the
-- studio replies or presses "Mark read" in /dashboard/admin.
-- Apply with: npm run db:migrate:remote (or the "D1 migrations" workflow).

create table if not exists portal_messages (
  id text primary key,
  submission_id text not null unique,
  client_id text not null references portal_clients (id) on delete cascade,
  project_id text references portal_projects (id) on delete set null,
  author text not null check (author in ('client', 'studio')),
  author_clerk_user_id text not null,
  body text not null check (length(body) between 1 and 4000),
  read_at text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
create index if not exists portal_messages_client_idx
  on portal_messages (client_id, created_at desc);
create index if not exists portal_messages_unread_idx
  on portal_messages (author, read_at);
