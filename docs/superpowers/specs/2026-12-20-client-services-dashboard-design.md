# "Your services" on the client dashboard (stage 1 of 3)

Status: approved by King Fee on 2026-12-21. Built and tested locally; not live.

## Why

Fee The Developer sells plugins, MCP servers, websites and care plans to client
companies, mostly as one-time work. King Fee wants monthly plans. Before a
client will pay monthly, their dashboard has to show what they already have and
what they could add. Today it shows projects, files, requests and messages, but
no services.

## The three stages

Each stage gets its own design and approval. This document covers stage 1 only.

1. **Your services** (this document): illustrated cards for what a client has,
   and a short "Available to add" list.
2. **Plans and payment:** Free, Plus, Premium, Elite, Enterprise, plus add-ons,
   through the existing Stripe checkout.
3. **MCP access follows the plan:** the Fee The Developer MCP server checks what
   the client pays for.

### Decided by King Fee, for stages 2 and 3

- The public Fee The Developer MCP is the minimum level. Free and Plus have it.
- Custom plugins start at Premium, with business add-ons.
- The client buys the plugin once at its published price, then pays Premium
  monthly.
- Add-ons will be created on top of the MCP and the plugins.

### Proposed and accepted with the plan, details still to settle in stage 2

- Plus can buy add-ons for the MCP. Elite adds a private MCP server and some
  included add-ons. Enterprise is by quote.
- Premium replaces the separate $25 (Claude) and $20 (ChatGPT) upkeep plans.
- A client who cancels keeps the plugin they bought.
- Client add-ons get their own access level on the MCP server. Clients are never
  put on the staff level, which can read internal knowledge and company
  Cloudflare and GitHub data.
- Prices for Plus, Premium, Elite and every add-on come from King Fee.

## Goals

- A client sees every service they have, with an illustration, what it includes,
  its status and one useful button.
- A client can connect the Fee The Developer MCP from the dashboard without help.
- King Fee can add, edit and end a client's services in the admin page, without
  code changes.

## Non-goals for stage 1

- No plan names, plan changes, payments, or add-on sales. The current
  Standard/Premium setting and "Premium" badge stay as they are.
- No changes to any MCP server.
- No automatic check that a client has connected an MCP server or plugin.

## What would make this a failure

- A card claims something untrue, such as "Connected" when the site cannot know.
- One client sees another client's services.
- Something is offered that has no published price or cannot be bought yet.
- The dashboard breaks when the new table is missing or empty.

## What the client sees

A "Your services" section in the main column, directly after the project
section. It is about the whole company, so the project switcher does not change
it.

```
YOUR SERVICES
[illustration]          [illustration]          [illustration]
Claude Plugin Package   Fee The Developer MCP   Website
Being set up            Included                Live
- Quote skill           - Services and prices   yourcompany.com
- Brand voice           - Guides and standards
[Ask about this]        [How to connect]        [Visit]

AVAILABLE TO ADD
[illustration]          [illustration]          [illustration]
ChatGPT Plugin Package  Website Maintenance     Google Business Profile
$100, then $20/month    Starting at $120/month  Starting at $365
[See details]           [See details]           [See details]
```

One card per row on phones, two on tablets, three on wide desktops if the column
fits them. The section must not make the page scroll sideways at 390px.

### Three kinds of card

1. **Services King Fee assigns.** One card per assigned service.
2. **Fee The Developer MCP.** Every signed-in account gets this card
   automatically, with the status "Included". Nothing is stored for it.
3. **Website.** Made automatically from the client's projects that have a site
   link. One website: its address and a "Visit" button. Several: one card saying
   how many, with a button that jumps to the project section. "Live" shows when
   the project stage is Live or Ongoing care; otherwise "In progress". With
   several, the status is "N live" out of the total. No project with a site link
   means no card.

Order: assigned services (oldest first), MCP, Website.

### Card contents

- **Illustration:** existing artwork from the site's library, decorative, so
  empty alt text. No new artwork and none of the library's people images, which
  are AI personas.
- **Name:** the custom title if King Fee entered one, otherwise the published
  service name.
- **Status in words:** Being set up, Active, or Paused. Ended services are
  hidden from the client.
- **What it includes:** the features King Fee typed for this client, otherwise
  the published "includes" list, otherwise the published description (most care
  plans and setup services have no list). Show up to 5 features, then "and N
  more" that expands.
- **Note:** an optional short line from King Fee.
- **One button:**
  - MCP server with an address: "How to connect".
  - Any other service with a link: "Open", in a new tab.
  - No link: "Ask about this", which jumps to the messages section on the same
    page.

### "How to connect"

Expands inside the card. It shows the server address with a Copy button and
short steps for adding it in Claude and in ChatGPT. The builder must confirm the
steps against each vendor's current documentation, and leave out a platform
whose steps cannot be confirmed.

The Fee The Developer address is `https://mcp.feethedeveloper.com/mcp`. It needs
no sign-in and offers 14 read-only tools (checked December 20, 2026). The card
describes them in plain words: services and prices, quote estimates, project
planning, guides and standards.

### "Available to add"

Up to 3 published services the client does not have, each with its published
price and a link to its existing service page. The Claude and ChatGPT plugins
also show the monthly upkeep they require, as their service pages do. Picked in
this order:

1. Claude Plugin Package
2. ChatGPT Plugin Package
3. Website Maintenance & Support
4. Google Business Profile Setup
5. Business Analytics Dashboard

Rules:

- Skip a service the client has in any status except Ended.
- A client with the All-Platform AI Package already has every platform, so skip
  the Claude and ChatGPT plugins.
- Skip Website Maintenance for a client with any care plan, or with a project at
  the Ongoing care stage.
- Skip a service that is retired or has no public service page.
- If the client's services could not be read, hide the whole list. The site
  cannot offer something without knowing what they have.
- Hide the heading when nothing is left.

Plans, add-ons and private MCP servers are not listed until stage 2 gives them
prices.

### Accounts without a project or client record

- **Client without a project:** same section, same rules, no Website card.
- **Signed-in account not attached to a client:** the section shows the MCP card
  and "Available to add", with no assigned services. This is the start of the
  Free plan. Sign-up is public, so anyone with an account sees this as soon as it
  is live.

## What King Fee does in admin

A "Client services" section on the existing admin page.

**Add a service:** client, service, title (optional), status, link (optional),
features (optional, one per line, up to 12), note (optional).

The service list contains every active published service in these groups: AI
Skills & Plugins, Software and Automation, Presence and Setup Add-ons, and Care
Plans. Starter Sites and Business Websites are left out because the automatic
Website card already covers them, and one site should not get two cards. The list
also has two entries that are not in the price list:

- **Company MCP server (public)**
- **Company MCP server (private, sign-in)**

For those two the link is the server address and is required once the status is
Active.

**Edit a service:** each client's services are listed, with everything except
the client and the service type editable. "Ended" hides it from the client and
keeps the record. There is no delete.

**Same service twice:** allowed, because a second use case is a second plugin.
The title tells them apart. Sending the same form twice must not create two.

## Rules for the data

- Services belong to a client record, not to a project. Today a client record is
  one sign-in email, and projects, files and messages already work that way. A
  second person at the same company would need their own record and would not see
  these services. Several logins per company is separate work, best settled
  before stage 2 charges companies monthly.
- A new database table holds them, in a new migration (0006). Existing tables do
  not change.
- Links must start with `https://`. Links that contain a username or password,
  or a query string on an MCP address, are refused, because those can carry
  keys. The form says never to paste keys or passwords.
- Reads use the client id from the signed-in session, never one sent by the
  browser. Writes require a studio admin, like every other admin action.
- If the table is missing or a read fails, the dashboard still loads with the
  automatic cards, and the error is logged. Admin says the database update is
  needed.
- If a saved service is later removed from the price list, its card still shows,
  using the custom title or a name saved when it was added.

Limits: title 120 characters, link 500, each feature 120, note 300.

## Approaches considered

1. **King Fee assigns services in admin (chosen).** It works today, covers
   services sold by quote or outside the site, and says only what he confirmed.
   The cost is a manual step per client.
2. **Read services from Stripe purchases.** No manual step, but the site does not
   record purchases yet, one-time builds have no status, and work sold by quote
   would be missing. Stage 2 can fill in rows from payments using the same table.
3. **Keep the list in code.** Quickest to build, but every client change would
   need a deploy.

Billing in stage 2 stays on Stripe, where the prices and checkout already are.
Clerk's billing would be a second record of who pays.

## How it is checked

- Automated tests for the rules: which cards show, button choice, "Available to
  add" picks and skips, link checks, feature list limits, and the missing-table fallback.
- In a local browser with test accounts: a client with services, a client
  without a project, an account with no client record, and a second client who
  must not see the first client's services. Desktop and 390px.
- Admin add, edit, end and double-submit. A non-admin is refused.
- Existing portal and pricing tests, type check and lint still pass.

## Going live

Each step needs King Fee's yes: apply migration 0006, then merge, which deploys.
The code also works if it goes live before the migration.

His own company was the only client in the live database on December 20, 2026.
Other companies see their assigned services only after he adds them in admin.

## Left to the builder

File and component names, exact column names, which library image goes with which
service, exact spacing, and how the expand and copy controls are built, all
following the existing dashboard style and `DESIGN.md`.
