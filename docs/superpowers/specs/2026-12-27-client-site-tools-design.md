# Tools on a client's own website, turned on from the dashboard

Status, 2026-12-27: asked for by King Fee. Merged in pull request #82, but that
merge did not build, so it is not live. Migration 0011 is not applied and the
signing key does not exist yet.

## Why

King Fee: a client's own website dashboard is her main workspace, so all her
tools need to be there, easy to add and ready to use. Every client is in the
studio's Google Workspace, so every client gets that; the rest differs per
client. "Once the features are activated on the dashboard they need to reflect
and activate."

Today this dashboard can show boxes on its own client page, but it cannot change
anything on a client's site. This repository is public, so no client and no
client's tools are named here.

## Decided by King Fee

- The client's own site dashboard is where she works. Her tools show there.
- All clients have Google Workspace. Clients are otherwise not the same.
- The first client has every tool.
- Turning a tool on in this dashboard turns it on at the site.

## What King Fee sees in admin

A "Client site tools" section in `/dashboard/admin`:

- **Connect a site:** client and site address. The dashboard asks the site what
  tools it has.
- Per connected client, one fold: the address, how many add-ons are on, and
  whether the site has the list. Inside:
  - **Tools:** a tick box for each tool the site reported, under the site's own
    group names, each with where it stands at the site: off, on and ready, or on
    and still needing a named setting. Tools the site marks always on are
    ticked and cannot be changed. "Save and send".
  - "Turn on every tool and send".
  - "Send again" and "Ask the site what it has".
  - "Change the address".
- If a send fails, the reason and the time of the last try.

## What the client sees

Nothing on this site. On her own site, the tools that are on appear in her
dashboard, a tool that is off is not there, and a tool that is on but missing a
setting says it is being set up. That page belongs to the site's repository.

## How a change reaches the site

1. King Fee ticks tools and saves. The list is stored and its number goes up by
   one.
2. The dashboard signs `<time>.<body>` with its private key (Ed25519) and posts
   the body to `<site>/api/ftd/sync` with the signature in `x-ftd-signature`.
   The body: format version, the site's address, the number, the plan name if
   one is set, and the tool keys that are on.
3. The site checks the signature with the dashboard's public key, that the body
   names that site, that it is under five minutes old and that its number is
   higher than the one it holds. It stores the list and answers with every tool
   it has: name, group, always on or not, on or off, ready or not, and the names
   of settings still missing.
4. The dashboard stores the answer and shows it.

A site that missed a change asks for its list again at
`POST /api/client-sites/resync` with its address. Anyone can call that, so it
answers the same way to everyone and returns no list: a known site is sent its
signed list at its saved address, at most once a minute.

## Rules

- A site says which tools exist. Only a tool the site reported can be turned on,
  and never one it marks always on.
- A list goes to the saved address and nowhere else. A redirect counts as a
  failure and is not followed.
- The address is https, a real host, with no port, page, sign-in name or
  password. One site belongs to one client.
- If the site cannot be reached, the change is kept here and marked as not
  delivered. Nothing is retried by itself; "Send again" or the site's own
  request sends it.
- A new address starts with no add-ons on. The old site keeps the last list it
  was sent.
- A site's answer is checked before it is stored: it must name the site that was
  asked, in this format; a tool with a bad key is dropped and long text is cut.
  It carries the names of settings, never their values.
- Every write requires a studio admin.
- The private key is a Worker secret, `PORTAL_SITE_SYNC_PRIVATE_KEY`, made and
  stored by `scripts/site-sync-key.mjs`. It is never printed or written to disk.
  The public key is not a secret and goes in each client site's settings.

## Data

Migration `0011_client_site_tools.sql`, one new table, nothing in 0001-0010
changed:

- `portal_client_site_tools (client_id, origin, tools_on, seq, report, reported_at,
sent_at, send_error, created_at, updated_at)`.

It was first written as 0010 with a table named `portal_client_sites`. The site
editor (pull request #81) already uses that name, with other columns, so this
one was renamed. The two do not depend on each other. The dashboard works before
the migration is applied: the section says the update is needed.

## Approaches considered

1. **The dashboard signs a list and sends it to the site (chosen).** A change
   shows at once, the site keeps working when this dashboard is down, and a
   client site holds no secret. Adding a client is an address, not a credential.
2. **The site reads its list from here on each visit.** Every page on the site
   would wait on this dashboard, and this site would need a public address that
   says what each client has.
3. **A shared password on both ends.** One more secret to set on every client
   site, and a leak at one site would let it sign for itself.
4. **Tools switched in each site's own settings.** Every change would need a
   deploy of that site, and this dashboard would not know what is on.
5. **Reuse the box switches (`portal_client_boxes`).** Those switch boxes on
   this dashboard, with ids kept in this repository. Site tools differ per site
   and are named by the site.

## Calls made by the builder (not decided by King Fee)

- The site names its tools, so this public repository holds no client's tool
  list and a new tool on a site needs no change here.
- "Always on" is the site's call. Google Workspace is marked that way on the
  first site, with its two core dashboards.
- One site per client.
- The plan name set under "Client boxes" is sent with the list, so the site can
  show it. No price, balance or payment is sent.
- A failed send is not retried by itself.
- A site that has never been sent a list is not sent one because it asked. The
  first send is King Fee's.
- There is no "disconnect". Changing the address is the way to stop sending to a
  site.

## Not in this build

- Showing this dashboard's own boxes (payment meter, links, connections and
  tasks) on the client's site.
- Anything read from Google Workspace. On the site it is a set of links.
- Turning a tool on because a plan was bought. Plans are still off
  (`PORTAL_PLANS`).
- A message to the client when a tool is turned on.

## How it is checked

- `scripts/portal-site-tools.test.mjs`: the address, what a site may report,
  which tools can be turned on, the signed text and signature, what admin shows,
  and the once-a-minute rule.
- On 2026-12-27 the real admin actions, sender and resync route were run in Node
  against the first client site's real Worker, each on an in-memory SQLite
  database with its migrations, joined by a stand-in for the network: a caller
  who is not a studio admin, connect, tick, turn on everything, the site
  offline, the site asking again, an unknown site, an old list sent again, a
  list for another site and a list signed by another key. That script is not
  kept in the repository.
- `npm run lint`, `npx tsc --noEmit`, `npm run portal:test`, `npm run build`.
- Not checked: the admin section in a browser, `npx opennextjs-cloudflare
build`, and a send between the two live sites.

## Going live (each needs King Fee's yes)

1. Commit, push and open a pull request. `package.json` and
   `app/dashboard/admin/page.tsx` are also changed by the links and tasks
   branch, so whichever merges second has a small conflict to settle there.
2. Apply migration 0011 to production.
3. Run `node scripts/site-sync-key.mjs --apply` once. It stores the private key
   on the Worker and prints the public key.
4. Merge (this deploys the site).
5. On the client's site: apply its migration, add the public key to its
   settings and deploy it.
6. In admin: connect the site and tick its tools.
