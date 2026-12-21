# Admin inbox and Drive records sync (2026-12-20)

Status: built on branch `feat/admin-inbox-drive-sync`, PR only. Not merged, not deployed. Drive sync is inert until the credential steps below are done.

## What it adds

- `/dashboard/admin/inbox` (studio admins only): one feed of /start intakes, change requests, messages and client files, with counts, a kind filter, intake status control and a Drive status badge per record.
- `lib/portal/drive-sync.ts`: copies each record into the client's own Google Drive folder, the account's source of truth. D1 stays the working copy.
- `migrations/0005_drive_sync.sql`: `drive_sync` ledger (one row per record, unique on kind + ref_id). Nothing in 0001 to 0004 changes.

## Where records go

| Record         | Drive location                                                                                     |
| -------------- | -------------------------------------------------------------------------------------------------- |
| Change request | `<client folder>/Requests/<date>_request_<title>.md`                                               |
| Message        | `<client folder>/Messages/<date>_message_<author>.md`                                              |
| Client upload  | `<client folder>/Uploads from client/<id>_<name>` (up to 10 MB; larger is skipped for a hand copy) |
| Studio file    | `<client folder>/Shared by studio/...`                                                             |
| /start intake  | `DRIVE_INTAKE_FOLDER_ID/Intakes/<date>_intake_<name>.md`                                           |

`<client folder>` is the Drive folder link on the client's project (Studio admin, project, Drive folder). A record with no folder linked is marked skipped and retried on the next sync once a folder is linked.

## Order of operations (King Fee)

1. Run the D1 migrations workflow (`d1-migrations.yml`, workflow_dispatch) from this PR branch so `drive_sync` exists.
2. Merge the PR on GitHub. Merging deploys.
3. Link each client's Drive folder on its project in Studio admin.
4. Create the Google credential (needs King Fee, not done by Claude):
   - Google Cloud project: enable the Drive API; create an OAuth client; get a refresh token for the Google account that owns or can edit the client folders.
   - Scope: `https://www.googleapis.com/auth/drive` attaches existing folders. `drive.file` is narrower but only reaches folders the app creates itself.
5. Set Worker secrets on `feethedev-site` (Cloudflare, Workers, Settings, Variables and secrets): `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REFRESH_TOKEN`. Optional variable: `DRIVE_INTAKE_FOLDER_ID`.
6. Open the inbox and press Sync to Drive now.

Until step 5 the inbox works and shows "Not in Drive yet"; nothing is sent to Google.

## Verified live Cloudflare state (read 2026-12-20, no values read)

`feethedev-site` has secrets `CLERK_SECRET_KEY`, `STRIPE_SECRET_KEY`; bindings `DB` (feethedev-db) and `UPLOADS` (feethedev-client-uploads); no cron triggers; no Google variables.

## Known limits

- Sync runs on demand (button). A Cron Trigger is a later change request.
- Drive copies are snapshots at sync time; later status changes stay in the portal.
- Client site Workers with their own forms (vickys-lash-site, hairline-matters-site and others) are not wired here.
- Account ownership: the "Fee The Developer LLC" Drive folder is owned by the Hutchrok account. Pick which Google account owns client records before creating the credential.
- `docs/handoffs/FTD_CLIENT_PORTAL_2026-11-04.md` still says Supabase; data is in D1.
