-- Drive sync ledger: which portal records have been copied into the client's
-- own Google Drive folder.
--
-- The studio's D1 database stays the working copy; the client's Drive folder
-- (portal_projects.drive_folder_url) is their own source of truth for records.
-- One row per record, written only after a Drive write succeeds or fails, so
-- a record with no row is simply "not synced yet" and is picked up on the next
-- run. Nothing in 0001-0004 is changed.
--
--   kind        what was copied: a /start intake, a change request, a message
--               or an uploaded file.
--   status      synced = written to Drive; failed = last attempt errored
--               (retried on the next run, attempts counts them); skipped = the
--               record has nowhere to go (no Drive folder linked).
--   drive_file_id  the Drive file id of the copy, for synced rows.
--
-- Same conventions as 0001_init.sql. Apply with: npm run db:migrate:remote
-- (or the "D1 migrations" workflow), before merging the PR that ships the code.

create table if not exists drive_sync (
  id text primary key,
  kind text not null check (kind in ('intake', 'request', 'message', 'file')),
  ref_id text not null,
  client_id text references portal_clients (id) on delete set null,
  project_id text references portal_projects (id) on delete set null,
  status text not null check (status in ('synced', 'failed', 'skipped')),
  drive_file_id text,
  attempts integer not null default 1 check (attempts >= 1),
  last_error text check (last_error is null or length(last_error) <= 500),
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  synced_at text,
  unique (kind, ref_id)
);
create index if not exists drive_sync_status_idx on drive_sync (status, kind);
