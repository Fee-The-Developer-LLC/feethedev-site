# "Your services" on the client dashboard: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show each client the services they have, how to connect the Fee The
Developer MCP, and up to three services they could add; let King Fee manage
assigned services in admin.

**Architecture:** All rules (cards, buttons, suggestions, form checks) live in
one pure module that Node can test directly. A small server module joins those
rules to the price list and artwork. The dashboard and admin pages only load
rows and render.

**Tech stack:** Next 15 server components and server actions, Cloudflare D1,
Clerk, Tailwind, `node --test`.

**Spec:** [design](../specs/2026-12-20-client-services-dashboard-design.md)

**Execution:** native, in one session, then one independent review. King Fee
approved starting the build with the design on 2026-12-21.

## Global constraints

- No commit, push, pull request, production migration or merge without King
  Fee's yes for that step. Tasks end with checks, not commits.
- No plan names, plan changes, payments or add-on sales.
- Never show "Connected". The Fee The Developer MCP card says "Included".
- Prices come only from `lib/pricing-catalog.json` through `lib/services.ts`.
- Artwork comes only from `lib/asset-library.json`, never the `people` category,
  with empty alt text.
- Limits: title 120, link 500, 12 features of 120 each, note 300.
- Client id comes from the session. Writes require a studio admin.
- Existing tables do not change.

## Review focus

1. Two projects for the same website count as one website.
2. An old or malformed project site link is skipped, not a crash.
3. A pasted link or feature over the limit is refused, not silently cut.
4. An MCP address carrying a key (`?key=`, `#token`, `user:pass@`) is refused.
5. A service later removed from the price list still shows its saved name.

Each has a test in Task 1.

## Files

| File                                                                  | Job                                          |
| --------------------------------------------------------------------- | -------------------------------------------- |
| `lib/portal/services.ts` (new)                                        | Pure rules. Type-only imports.               |
| `scripts/portal-services.test.mjs` (new)                              | Tests for the rules, against the real prices |
| `migrations/0006_client_services.sql`(new)                            | `portal_client_services` table               |
| `lib/portal/service-view.ts` (new)                                    | Joins rules to the price list and artwork    |
| `components/portal/ServicesSection.tsx`                               | New. The client section                      |
| `components/portal/ConnectPanel.tsx`                                  | New. Address, Copy, Claude and ChatGPT steps |
| `components/portal/AdminServices.tsx`                                 | New. The admin section                       |
| `lib/db/types.ts`, `lib/portal/server.ts`                             | Row type, two loaders, lookup-failed flag    |
| `app/dashboard/admin/actions.ts`                                      | `addClientService`, `updateClientService`    |
| `app/dashboard/page.tsx`, `admin/page.tsx`, `ClientWorkspaceView.tsx` | Load and place the sections                  |

---

### Task 1: The rules

**Files:** create `lib/portal/services.ts`, `scripts/portal-services.test.mjs`;
modify `lib/db/types.ts` and the `portal:test` script in `package.json`.

**Produces:**

```ts
// lib/db/types.ts
type PortalServiceStatus = 'setup' | 'active' | 'paused' | 'ended';
type PortalClientServiceRow = {
  id;
  submission_id;
  client_id;
  service_key;
  service_name: string;
  title: string | null;
  status: PortalServiceStatus;
  link_url: string | null;
  features: string | null; // one per line
  note: string | null;
  created_at;
  updated_at: string;
};
// lib/portal/services.ts
type ServiceFacts = {
  name;
  line;
  description: string;
  includes: string[];
  price: string;
  upkeep: string | null;
  href: string;
};
type FactsFor = (key: string) => ServiceFacts | undefined;
type ServiceAction =
  | { kind: 'connect'; address: string; signIn: boolean }
  | { kind: 'open'; href: string; label: 'Open' | 'Visit' }
  | { kind: 'ask' }
  | { kind: 'projects' };
type ServiceCard = {
  id;
  name;
  art: string;
  status: { label: string; tone: 'live' | 'progress' | 'idle' };
  features: string[];
  description: string | null;
  note: string | null;
  action: ServiceAction;
};
type Suggestion = {
  key;
  name;
  art;
  price: string;
  upkeep: string | null;
  href: string;
};
function parseServiceInput(
  raw,
): { ok: true; value } | { ok: false; message: string };
function buildServiceCards(rows, projects, factsFor): ServiceCard[];
function suggestServices(rows, projects, factsFor): Suggestion[];
function serviceArt(key: string, line?: string): string; // asset id
```

- [ ] Write tests, one per rule: card order; Ended hidden; status words; feature
      fallback (typed, `includes`, description); button choice for each kind;
      website card with none, one, several and duplicate sites; suggestion order,
      every skip rule, maximum three; link rules; limits; CRLF and blank feature
      lines; Active MCP needs an address; artwork exists for every assignable
      service and is never `people`.
- [ ] Run `npm run portal:test`; expect the new file to fail (module missing).
- [ ] Implement, then rerun; expect all to pass.

### Task 2: Data and admin writes

**Files:** create the migration and `lib/portal/service-view.ts`; modify
`lib/portal/server.ts`, `app/dashboard/admin/actions.ts`.

**Produces:**

```ts
loadClientServices(clientId): Promise<PortalClientServiceRow[] | null>; // null = unreadable
loadAdminServices(): Promise<PortalClientServiceRow[] | null>;
PortalViewer.clientLookupFailed: boolean;
servicesView(rows: PortalClientServiceRow[] | null, projects: PortalProjectRow[] | null): ServicesView;
assignableGroups: { name: string; options: { key: string; label: string }[] }[]; // MCP servers + 29 items
assignableName(key: string): string | null; // name saved with the row
addClientService(form), updateClientService(form): Promise<ActionResult>;
```

- [ ] Migration: `submission_id` unique, `client_id` references
      `portal_clients (id) on delete cascade`, checks for status, `https://` and
      lengths, index on `(client_id, created_at)`.
- [ ] `servicesView` returns no suggestions when rows or projects are `null`.
- [ ] Add: check admin, ids, client exists, service is assignable, then
      `parseServiceInput`; insert with `on conflict (submission_id) do nothing`.
- [ ] Update: read `service_key` from the row, never the form; no delete action.
- [ ] Apply 0001 to 0006 to a local database; expect success twice in a row.

### Task 3: Client section

**Files:** create `ServicesSection.tsx`, `ConnectPanel.tsx`; modify
`ClientWorkspaceView.tsx` (after `#projects`, before `#messages`) and
`app/dashboard/page.tsx` (after "Project center", before the calendar).

- [ ] Grid: one column, `sm` two, `2xl` three. Section id `services`.
- [ ] Buttons: connect expands (`aria-expanded`), Open and Visit use a new tab,
      Ask goes to `#messages`, View projects goes to `#projects`.
- [ ] Features past five sit behind "and N more".
- [ ] Copy reports success or "Select the address and copy it" politely.
- [ ] Steps, from vendor pages read 2026-12-21. Claude: Customize > Connectors >
      Add > Add custom connector > paste, Continue > "No sign-in" > Add. ChatGPT
      (web; Business, Enterprise, Edu): Plugins > plus > Add custom MCP server >
      paste under Connection > "No authentication" > Create as a plugin. Private
      servers use OAuth in both.

### Task 4: Admin section

**Files:** create `AdminServices.tsx`; modify `app/dashboard/admin/page.tsx`.

- [ ] Add form, then a list per client with an edit form per service.
- [ ] Rows unreadable: show "needs database update 0006" and no form.
- [ ] Forms say never to paste keys or passwords.

### Task 5: Prove it

- [ ] `tsc`, `eslint`, Prettier, `portal:test`, `pricing:test`, production build.
- [ ] Before 0006, in a real browser: dashboard loads with the automatic cards,
      no suggestions for a client; admin asks for the update.
- [ ] After 0006: client with services, client without a project, account with no
      client record, and a second client who sees none of the first's services.
- [ ] Admin add, edit, end, double submit; a non-admin is refused.
- [ ] 1440px and 390px: the section adds no sideways scroll.
- [ ] Independent review of the whole diff; fix what is real; rerun the checks.
