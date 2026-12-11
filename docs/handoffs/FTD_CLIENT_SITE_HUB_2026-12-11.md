# Client site hub in the client dashboard (Dec 11, 2026)

Owner: Fee The Developer LLC. Requested by King Fee on Dec 11, 2026.
Branch: `feat/portal-site-hub`. Status: REVIEW (draft PR, not deployed).

## What King Fee asked for

Each client's dashboard should connect to their website, show analytics for
it, let them upload photos and changes for the site, reach the Drive folder
he already made for them, and keep requests and messages in one place.

## What the portal already had (audit, Dec 11)

| Need                         | Before this branch                                                                                                                              |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Site linked to the dashboard | Yes: `portal_projects.site_url`, shown as a link                                                                                                |
| Upload photos and changes    | Yes: change requests with up to 5 attachments, plus a Files upload, stored in private R2 (`UPLOADS`), served only after a Clerk ownership check |
| Requests and messages        | Yes: change requests with status, and the Messages panel (migration 0003)                                                                       |
| Analytics                    | No                                                                                                                                              |
| Drive folder                 | No                                                                                                                                              |

Live database on Dec 11: no clients and no projects yet, so nobody can use
the portal until clients are attached in `/dashboard/admin`.

## What this branch adds

1. **Site status.** Each project with a site link shows "Online" and the
   response time, or "Not responding right now", from one GET when the
   dashboard loads (5 s timeout).
2. **Site analytics.** Visits, page views, a 30-day bar chart, top pages and
   top referrers from Cloudflare Web Analytics, read through the GraphQL
   Analytics API (`rumPageloadEventsAdaptiveGroups`, filtered by site tag).
   Fails soft: until it is connected the card says numbers show once Fee
   connects analytics; on an API error it says they could not load. Nothing
   is estimated.
3. **Shared Drive folder.** A per-project "Open in Google Drive" link. The
   portal only links: Google's own sharing decides who can open the folder,
   so nothing reads, copies or changes Drive. Links are normalized to
   `https://drive.google.com/drive/folders/<id>` with the query string
   dropped.
4. **Change your site.** Shortcuts to Request a change and Upload photos.
   iPhone photos (HEIC/HEIF) are now accepted.
5. **Admin.** Two new optional fields per project in `/dashboard/admin`:
   analytics site tag and the client's Drive folder.

Files: `migrations/0004_portal_site_links.sql`, `lib/portal/site-insights.ts`,
`lib/portal/shared.ts`, `lib/db/index.ts`, `lib/db/types.ts`,
`app/dashboard/page.tsx`, `app/dashboard/admin/actions.ts`,
`app/dashboard/admin/page.tsx`, `components/portal/ClientWorkspaceView.tsx`,
`.env.example`.

## Steps that need King Fee's yes

1. Merge the PR (merging to main deploys).
2. Apply migration 0004 to the live database (adds two columns, no data
   change). Until it runs, the new admin fields do not save and the client
   cards show no Drive link; everything else keeps working.
3. Create a Cloudflare API token with only Account > Account Analytics >
   Read and save it as the Worker secret `PORTAL_ANALYTICS_API_TOKEN`
   (`npx wrangler secret put PORTAL_ANALYTICS_API_TOKEN`). Never paste it in
   chat or code.
4. Per client site: add it in Cloudflare > Web Analytics (the JS snippet, or
   one click for sites proxied by Cloudflare), copy its site tag into the
   project in `/dashboard/admin`.
5. Attach each client and open their project in `/dashboard/admin`.

## Drive sharing, before linking folders

- The 07 Clients folder is shared with 8 to 9 accounts, including one that is
  not identified. Every client folder inside it inherits that sharing.
  Linking a folder in the portal does not widen access, but the folder is
  only as private as its Drive sharing. Review sharing before linking.
- Aaron Draper's folder holds a doc with live keys. Move or rotate those
  before linking that folder for him.

## Later options (not built)

- Show the folder's files inside the portal: needs a Google Cloud project and
  a service account or OAuth, plus per-client sharing to that account.
- Analytics for sites not on Cloudflare Web Analytics (for example Google
  Analytics 4) need their own API credentials per property.

## Verification

- Prettier on the changed files. Type check, lint and both builds run in the
  Quality workflow on the PR (no local install).
- Drive link check tested: accepts `/drive/folders/<id>` and
  `/drive/u/0/folders/<id>`, rejects http, look-alike hosts, file links and
  other Google hosts.
- The Web Analytics GraphQL fields are taken from Cloudflare's documented
  `rumPageloadEventsAdaptiveGroups` dataset; confirm on the first project
  with a site tag (errors are logged with the prefix `[portal] analytics`).
