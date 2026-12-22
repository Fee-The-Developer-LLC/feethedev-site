# Cloudflare Workers Deployment

This Next.js application deploys to Cloudflare Workers through the OpenNext adapter.

- Worker name: `feethedev-site` (recreated 2026-12-10; the original `fee-the-developer` Worker was deleted)
- Account: `Fee@feethedeveloper.com's Account` (`62738e2bb751720449f1cd904f6d175f`, pinned as `account_id` in `wrangler.jsonc`)

## Authentication

`wrangler deploy` needs the `workers_scripts:write` scope. A token holding only
the legacy `workers:write` scope fails with `No access to the specified resource`
against `/workers/scripts/...`. Refresh it with:

```bash
npx wrangler login
```

Or export a scoped API token (Workers Scripts:Edit) instead:

```bash
export CLOUDFLARE_API_TOKEN=...
```

Check what the current token holds with `npx wrangler whoami`.

## Configuration split

`wrangler.jsonc` → `vars` holds only values that are safe to commit: the site
and booking URLs and the Clerk publishable key.

Secrets are never committed. Push them from `.env.local` with:

```bash
npm run cf:secrets            # dry run, prints names and lengths
node scripts/set-cloudflare-secrets.mjs --apply
```

That covers `CLERK_SECRET_KEY` and `STRIPE_SECRET_KEY`.
The merch store was removed on 2026-11-08; the `MERCH_*_STRIPE_LINK` Worker
secrets are no longer read and can be deleted with `wrangler secret delete`.

`NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` is a build-time value, not a Worker
secret or var. `components/EmbeddedStripeCheckout.tsx` reads it in the browser,
so Next.js inlines it during `next build`; it must be in `.env.local` locally,
or in the Workers Builds build variables (see [Build](#build)). Adding it to
`wrangler.jsonc` `vars` alone does nothing for the client bundle. Without it, `/checkout/[slug]`
falls back to the Stripe-hosted Payment Link. See `.env.example` for every
variable name.

`CLERK_SECRET_KEY` is load-bearing. `middleware.ts` enforces `/dashboard`
protection when both Clerk keys are present and fails closed with `404` when
they are not.

## Build

### Production: Workers Builds

Every push to `main` is built and deployed by Cloudflare Workers Builds, the
Git integration on the `feethedev-site` Worker. It is the only automatic
deployer; there is no GitHub Actions deploy. Its settings live in the dashboard
under **Workers & Pages → feethedev-site → Settings → Build**:

| Setting         | Value                                                  |
| --------------- | ------------------------------------------------------ |
| Build command   | `npx opennextjs-cloudflare build`                      |
| Deploy command  | `npx wrangler deploy`                                  |
| Preview command | default (`npx wrangler preview`)                       |
| API token       | the auto-generated Workers Builds token (no D1 access) |

The build command must be the OpenNext build. `npm run build` is plain
`next build`: it succeeds, but it writes only `.next/`, so the deploy then fails
with `The entry-point file at ".open-next/worker.js" was not found`. Do not fix
that by pointing the `build` script in `package.json` at OpenNext: OpenNext runs
`npm run build` itself, so the build would call itself.

**Build variables and secrets** (the build section of the same page, not the
Worker's runtime variables). Next.js reads these during the build and bakes
them into the output, so they must be set here as well as at runtime:

| Name                                 | Kind     |
| ------------------------------------ | -------- |
| `CLERK_SECRET_KEY`                   | secret   |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`  | variable |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | variable |
| `NEXT_PUBLIC_SITE_URL`               | variable |
| `NEXT_PUBLIC_BOOKING_URL`            | variable |
| `NEXT_PUBLIC_CLIENT_BOOKING_URL`     | variable |
| `NEXT_PUBLIC_CONSULT_PRICE`          | variable |
| `NEXT_PUBLIC_STUDIO_NOTICE`          | variable |
| `NEXT_PUBLIC_GA_MEASUREMENT_ID`      | variable |

Without the Clerk pair, pages prerendered during the build come out without
Clerk sign-in. Without the Stripe key, `/checkout/[slug]` falls back to the
Payment Link. Neither shows up as a build failure.

Workers Builds does not run D1 migrations (its token has no D1 permission).
Apply them before merging the PR that needs them; see
[Data and files](#data-and-files-cloudflare-d1--r2).

### Manual deploy

```bash
npm run deploy    # opennextjs-cloudflare build && opennextjs-cloudflare deploy
```

A manual deploy is overwritten by the next push to `main`.

### Windows caveat

OpenNext warns that it is not fully supported on Windows, and in this repo its
child `npm run build` aborts with status 134 while the same build succeeds when
run directly. Work around it by producing the standalone output first and
letting OpenNext reuse it:

```bash
NEXT_PRIVATE_STANDALONE=true npm run build
npx opennextjs-cloudflare build --skipNextBuild
npx wrangler deploy
```

Prefer WSL or Linux CI for a clean single-command build.

On a machine with Windows Smart App Control / Application Control enabled,
`opennextjs-cloudflare build` fails with `ERR_DLOPEN_FAILED` ("An Application
Control policy has blocked this file") on
`@ast-grep/napi-win32-x64-msvc/ast-grep-napi.win32-x64-msvc.node`. There is no
local workaround: build through Workers Builds (push to `main`) or WSL/Linux.
`wrangler secret put` and `wrangler d1 ...` still work from Windows.

`wrangler.jsonc` deliberately has no `build.command`. `npm run deploy` already
runs the OpenNext build, so a custom build command there makes `wrangler deploy`
re-enter that build. Workers Builds ignores it anyway and uses the dashboard
build command.

## Local verification

```bash
npx wrangler dev --local --port 8787
```

Runtime secrets come from `.dev.vars` (gitignored). This runs the real `workerd`
runtime and is the production-parity check. Verified routes:

- `/` returns 200
- `/dashboard` returns 307 to `/sign-in` (Clerk middleware active)
- `/services/<slug>` pages render their Stripe checkout links
- `/api/db/health` reports the D1/R2 bindings and `service_catalog` reachability

## Data and files (Cloudflare D1 + R2)

Supabase has been removed. Client records, project intakes, the client portal
and the service catalog live in D1 database `feethedev-db` (binding `DB`).
Portal uploads live in the private R2 bucket `feethedev-client-uploads`
(binding `UPLOADS`) and are downloaded only through `/api/portal/files/[id]`,
which checks the Clerk session. The browser sends each file (up to 25 MB, 5 per
form) in 5 MB parts to `/api/portal/uploads/[id]`, which joins them with an R2
multipart upload, so the Worker never holds a whole file. Auth is Clerk. There are no database
credentials: access is by Worker binding only.

- Schema and seed: `migrations/` (`0001_init.sql`, `0002_seed_service_catalog.sql`,
  `0003_portal_messages.sql`).
- Apply: deploys do not run migrations. Apply a new one before merging the PR
  that needs it, because the merge deploys at once. Either run
  `npm run db:migrate:remote` from a machine logged in with `wrangler login`,
  or run the **D1 migrations** GitHub Actions workflow by hand from the PR
  branch (its `CLOUDFLARE_API_TOKEN` secret needs D1 Edit). Check what is
  pending with `npx wrangler d1 migrations list DB --remote`.
- Local: `npm run db:migrate:local`, then `npm run preview`.
- Catalog changes: edit `lib/pricing-catalog.json`, then
  `npm run pricing:sql -- migrations/<next>_service_catalog_<name>.sql`.
- Health: `/api/db/health` returns 503 until migrations are applied.

Data copied from the old Supabase project, if any, must be exported and
imported separately (see the migration PR notes).

## Monthly plans (Stripe)

Clients can start, see and cancel monthly services on `/dashboard`. Stripe is the
record; D1 keeps a copy (`0007_portal_billing.sql`). The design and the order for
going live are in
`docs/superpowers/specs/2026-12-21-client-plans-payment-design.md`.

Two switches, both off until set:

1. **Studio side** ("Plans and payments" in `/dashboard/admin`): appears once
   `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` are Worker secrets. It needs
   migration 0007.
2. **Client side**: also needs `PORTAL_PLANS` set to `on`. Before that, press
   **Refresh from Stripe** and attach everyone who already pays. Any other value
   hides plans again.

The webhook, in the same Stripe account and mode as the secret key:

- Address: `https://feethedeveloper.com/api/stripe/webhook`
- API version: `2026-03-25.dahlia`, the one in `lib/stripe-api.ts`
- Events: the `STRIPE_EVENTS` list in `lib/portal/billing.ts`

If `STRIPE_SECRET_KEY` is a restricted key, it needs:

- Write: Customers, Checkout Sessions, Customer portal.
- Read: Subscriptions, Invoices, Prices, Products, Charges, PaymentIntents,
  Disputes, and Radar early fraud warnings.

In Stripe's customer portal settings, allow updating the card, seeing invoices
and cancelling at the end of the period. Leave plan switching and pausing off.

## Domain cutover

Cut over on 2026-10-14 to Worker version
`e562c976-83f1-473f-a524-a669a2c7d994` at 100% traffic. The staged code upload
was version `df11e695-8840-4d58-b1b4-a68cf7aabd82`; the second version adds the
seven required Worker secrets without briefly serving the application without
them.

The two pre-cutover DNS records were unproxied CNAMEs:

- `feethedeveloper.com` → `c2ee0eef8c97ab4f.vercel-dns-016.com`
- `www.feethedeveloper.com` → `c2ee0eef8c97ab4f.vercel-dns-016.com`

Cloudflare now owns both hostnames as Worker custom domains. The account API
reports proxied placeholder records for both and public resolver `1.1.1.1`
returns Cloudflare anycast addresses. Google mail and domain-verification
records were not changed.

Post-cutover checks:

- `/`, `/merch`, `/sign-in`, `/start`, `/robots.txt`, and
  `/sitemap.xml` return `200` from the Cloudflare edge.
- `/dashboard` returns `307` to `/sign-in?redirect_url=%2Fdashboard`, and the
  Clerk sign-in widget loads in Chrome.
- `/merch` renders all four Stripe checkout links.
- The browser console showed no warnings or errors on the checked Fee The
  Developer routes.
- the former Supabase health route was replaced by `/api/db/health` (D1).

## Recovery

The Vercel project has been removed, so restoring the two old CNAMEs is not a
working rollback. Recover by deploying a corrected Worker version and moving
100% traffic to it with `wrangler versions deploy`. Keep version
`e562c976-83f1-473f-a524-a669a2c7d994` available as the first known-good
Cloudflare release. Removing the custom domains without a replacement would
turn the public site back into an outage.

## Security and operations

- Worker observability is enabled in `wrangler.jsonc`.
- Static Next.js assets use immutable one-year caching.
- Runtime compatibility uses `nodejs_compat`.
- `NEXT_PUBLIC_RESEND_API_KEY` in `.env.local` is a live `re_…` key carrying a
  browser-exposed prefix and is read by nothing in the source. It is not set on
  Cloudflare; rotate and remove it.
