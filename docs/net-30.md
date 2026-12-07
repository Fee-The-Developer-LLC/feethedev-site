# Net 30 accounts

Fee The Developer LLC offers Net 30 terms to qualified businesses for all software and Hive services. Applicants use `/net-30`; a decision is promised within 48 hours of a complete application.

## Flow

- `app/net-30/page.tsx` and `components/Net30ApplicationForm.tsx` collect the business, a DUNS number and/or EIN (at least one), a contact, and an optional PDF, PNG or JPG (max 10 MB).
- `POST /api/net30` (`app/api/net30/route.ts`) validates with `lib/net30.ts`, checks the file by its bytes, writes the file to the private R2 `UPLOADS` bucket under `net30/<submission id>/`, and inserts a row in D1 `net30_applications`. A retry with the same submission id returns the same reference.
- The response carries only `reference` and `decisionDueAt` (submission time plus 48 hours). It never returns the DUNS or EIN.

## Data handling

- `duns` and `ein` are stored as nine digits, only in D1, only reachable through the Worker's `DB` binding. The route does not log request bodies or error details.
- Documents stay in R2 with no public URL.

## Deploying

1. Run the "D1 migrations" workflow from this branch to apply `migrations/0003_net30_applications.sql` before merging (the merge deploys immediately and the code needs the table).
2. No new bindings or secrets: it reuses `DB` and `UPLOADS`.

## Not built yet

- A review queue and an authorized document download for admins (use `PORTAL_ADMIN_EMAILS` and a Clerk check, like `/api/portal/files/[id]`).
- Decision emails and a 48-hour overdue alert. Until then, review `net30_applications` where `status = 'received'` ordered by `decision_due_at`.
- Rate limiting on `/api/net30` (add a Cloudflare WAF rate-limit rule).
- Credit limits and payment terms text. None are published; do not state any until approved.
