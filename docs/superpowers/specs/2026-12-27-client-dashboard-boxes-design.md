# Boxes that differ per client on the dashboard

Status, 2026-12-27:

- Part 1 (payment meter) is live: pull request #80 merged and deployed,
  migration 0008 applied.
- Links, connections and assigned tasks (the first build of parts 2 to 5) were
  asked for by King Fee on 2026-12-27. Live since that day: pull request #81
  merged and deployed, migration 0009 applied.
- The site editor (the first build of part 6) was asked for by King Fee on
  2026-12-27. Its code is live from the same pull request, migration 0010
  applied. The GitHub credential was added the same day. No real draft or
  publish has been tested yet.
- The assistant (the first build of part 7) was asked for by King Fee on
  2026-12-27. Live since that day: pull request #83 merged and deployed. It
  needs no migration.

## Why

King Fee: "All dashboards are different." The first client to need more than
the standard dashboard pays off a fixed balance in scheduled payments and has a
lifetime plan, and the dashboard has no way to show either. This repository is
public, so the client is not named here. Today every client sees the same boxes, the plan badge only knows the
monthly plans, and nothing records a payment made outside Stripe.

## Decided by King Fee

- Dashboards differ per client. The first client gets boxes other clients do
  not.
- Her plan is Lifetime.
- A payment meter with a bar: $500 total, $125 paid, the rest left.
- Scheduled payments every 30 days. The first is January 28, 2027 (year
  confirmed on 2026-12-27). Her minimum payment is $50.
- 2026-12-27: "now build the site and social links. Also need to create section
  where connectors and app can be conneted. Required connections for google
  workspace need to tasked to the client".
- 2026-12-27: wire the client's site repository into her dashboard. She changes
  design colors and site pictures there, and each change goes through a pull
  request, a merge and a deploy. Backend work, a major rebuild or a new secret
  goes to King Fee. ChatGPT and Muse are the AI apps she uses most, so their
  steps come first. She publishes on her own, without waiting for him ("she
  publishes on her own, switch that on").
- 2026-12-27: the assistant gives instructions for each task, with a box where
  she can ask anything and get instructions or a guide.

## The parts

Each part gets its own design and approval. Part 1 is described first. The
first build of parts 2 to 5 has its own section, "Links, connections and tasks",
further down, and the first build of part 6 follows it as "Site editor".

| Part                                                                                                        | Status                                                                                                          |
| ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| 1. Per-client switches, payment meter, Lifetime label                                                       | Live since 2026-12-27.                                                                                          |
| 2. Notices box (to do, update, learn) and site links                                                        | Site links built (Links box). To-dos built as tasks in the Connections box. Update and learn notices not built. |
| 3. Social media business profiles                                                                           | Built (Links box).                                                                                              |
| 4. Connector for Claude, ChatGPT, Muse, Grok and Gemini                                                     | Built (Connections box). Muse steps added 2026-12-27 from three guides that agree; not tried in the Muse app.   |
| 5. Google Workspace portal (sync, notices, scheduling, drives, courses, to-dos)                             | Only tasks that send the client to each Google app are built. Nothing syncs with Google yet.                    |
| 6. Site editor tied to her repository (change, pull request, publish)                                       | Colors and pictures built (Site editor box). It needs a GitHub credential.                                      |
| 7. Assistant in the dashboard (finding things, updates, to-dos, recommendations from site health and tasks) | First build live (Assistant box).                                                                               |

### Part 4: what each app's own help page says (read 2026-12-27)

These pages change, so read them again before changing a step. The steps
clients see are in `lib/portal/ai-app-steps.ts`, with each source and
the date it was read. Two gaps: ChatGPT's help page does not name the
authentication choices (that wording comes from OpenAI's developer guide, read
2026-12-21), and Meta's page could not be read by a tool on 2026-12-27. The
Muse steps the dashboard shows are what three independent guides agree on: ask
Muse in a chat to add a custom connector and give it the name, the address and
the sign-in method. They have not been tried in the Muse app.

The studio can mark which apps a client uses ("AI apps they use" in admin).
Those apps come first in the list, tagged "You use this".

| App     | Can a client add her own connector by its address?                                                                                                               | Source                                                                                              |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Claude  | Yes, on every plan. Free accounts get one.                                                                                                                       | https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp |
| ChatGPT | Only Business, Enterprise and Edu, on the web. On Business, only admins and owners. Personal plans: not found.                                                   | https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt               |
| Gemini  | Only a personal Google account, 18 or over, in the US, in English. Not a work or school account, so not the clients' Google Workspace sign-ins.                  | https://support.google.com/gemini/answer/17209137                                                   |
| Grok    | Yes, all users, at grok.com/connectors. Sign-in for a custom server is not described.                                                                            | https://docs.grok.com/grok/connectors                                                               |
| Muse    | Meta's Muse. It can build a "Custom Connector" in conversation; pasting a connector address is not described for the app, only for the developer tool Muse Code. | https://www.meta.com/help/artificial-intelligence/1687253048996149/                                 |

The sections from "Goals" to "Going live" describe part 1.

## Goals

- King Fee can turn a box on for one client without changing any other client's
  dashboard.
- The client sees what she has paid, what is left, when the next payment is
  scheduled and the least she can pay.
- King Fee records each payment in admin in under a minute.
- The plan badge can say "Lifetime".

## Non-goals

- Taking a payment. Nothing here charges a card or talks to Stripe.
- Late fees, reminders or emails.
- Changing the monthly plans (design of 2026-12-21).

## What would make this a failure

- Another client sees a box they were not given.
- The meter shows a number King Fee did not enter.
- The page reads as if a card will be charged.
- A payment recorded twice by a double click.

## What the client sees

A "Payments" box above "Your services", only when King Fee has turned it on:

```
PAYMENTS                                              Lifetime
Your balance
$125 paid of $500                                          25%
[##########..............................]
$375 left

Next payment     Jan 28, 2027, $50 minimum
Schedule         Every 30 days. At the minimum: 8 payments, done by Aug 26, 2027.

Payments so far
Dec 20, 2026     $125     Deposit

Fee The Developer records each payment. Nothing is charged from this page.
```

When nothing is left it says "Paid in full", the bar is full and the schedule
lines are gone. The badge beside her name reads "Lifetime".

## What King Fee sees in admin

A "Client boxes" section in `/dashboard/admin`:

- **Set up a balance:** client, plan name (optional, such as Lifetime), total,
  minimum payment, first payment date, days between payments, and a tick box
  "Show the payment meter on this client's dashboard".
- Per client with a balance: the same fields to change, a short **Record a
  payment** form (amount, date paid, optional note) and the list of payments,
  each with **Remove**.

## Rules

- A box is off until its switch is on for that client.
- Paid is the sum of recorded payments that were not removed. Left is the total
  minus paid, never below zero.
- The next payment date is the first scheduled date on or after today
  (America/Chicago). Scheduled dates are the first date plus whole intervals.
- The next amount is the minimum, or what is left if that is less.
- "Done by" assumes the minimum each time: the next date plus one interval for
  each further payment.
- A payment cannot be more than what is left, cannot be dated in the future, and
  the total cannot be set below what is already paid.
- Remove hides a payment and keeps the record. Nothing is deleted.
- The plan name shows on the badge whenever it is set, with or without the
  meter. It wins over the monthly plan name.
- Limits: plan name 40 characters, note 200, total up to $1,000,000, interval 1
  to 366 days, at most 600 payments at the minimum, dates from 2000 to 2100.
  Over the limit is refused, not cut.
- The client id comes from the sign-in. Every write requires a studio admin.

## Data

Migration `0008_client_boxes.sql`, three new tables, nothing in 0001-0007
changed:

- `portal_client_boxes (client_id, box)`: a row means the box is on.
- `portal_client_balances (client_id, plan_label, total_cents, minimum_cents,
first_due, interval_days)`: one per client.
- `portal_client_payments (id, submission_id, client_id, amount_cents, paid_on,
note, voided_at)`.

The dashboard works before the migration is applied: the boxes stay hidden.

## Approaches considered

1. **Per-client switches plus a studio-kept ledger (chosen).** Small, matches
   how services are assigned today, and needs no payment provider.
2. **Stripe payment plan.** Stripe would hold the schedule and charge her card.
   Rejected for now: King Fee asked for a meter, not automatic charges, and the
   live Stripe account switch is still gated.
3. **One fixed "tier" of dashboard per plan.** Rejected: King Fee said dashboards
   differ per client, not per plan.

## Calls made by the builder (not decided by King Fee)

- The meter shows the schedule, not lateness. A missed date is not flagged; the
  next scheduled date is shown instead.
- An early payment lowers what is left but does not move the next date: paid on
  Jan 20, the box still says "Next payment Jan 28" until that day passes. King
  Fee may want the date to move on; that needs a rule for which payments count
  toward which date.
- Remove takes two clicks, so a stray click cannot take a payment off a balance.
- "Done by" at the minimum pace is shown.
- The box sits above "Your services".
- Payments are removed (hidden), never deleted.

## Open before monthly plans are switched on

Plans are off today (`PORTAL_PLANS`). Once they are on, a Lifetime client would
see the monthly plan panel, with its "Start" buttons, right under her meter.
Decide then whether a studio-set plan name hides that panel.

## How it is checked

- `scripts/portal-balance.test.mjs`: the rules above, including her numbers
  ($500, $125, $50, every 30 days from 2027-01-28 gives 8 payments ending
  2027-08-26 with a last payment of $25).
- `npm run lint`, `npx tsc --noEmit`, `npm run portal:test`, `npm run build`.

## Going live (each needs King Fee's yes)

1. Commit, push and open a pull request.
2. Apply migration 0008 to production.
3. Merge (this deploys the site).
4. In admin: set up her balance, record the $125 payment with its real date,
   tick the box.

All four were done on 2026-12-27, each with King Fee's yes.

## Links, connections and tasks (first build of parts 2 to 5)

### Why

King Fee wants each client to reach their own site and social media from one
place, to connect their AI apps, and to be told which Google Workspace
connections they still have to make. His clients are users in the studio's
Google Workspace.

### What the client sees

Two boxes, each only when King Fee has turned it on for that client.

**Connections**, first in the left column:

```
CONNECTIONS                                              2 of 5 done
Connectors and apps

To do
Google Workspace
  Sign in to your Google Workspace account        [Open] [Mark done]
  Use the business address Fee The Developer set up for you, not a
  personal Gmail address.
  Open your business email in Gmail               [Open] [Mark done]

Done (2)
  Add your connector to Claude    Done Dec 28, 2026, marked by Fee The Developer
  Open your shared drive          Done Dec 28, 2026          [Not done yet]

AI apps
  Fee The Developer MCP
  Server address   https://mcp.feethedeveloper.com/mcp    [Copy address]
  Pick your AI app: Claude, ChatGPT, Gemini, Grok, Muse (each opens its steps)

Stuck on a step? Send a message
```

**Links**, under it:

```
LINKS
Your website and profiles

Website                         Website                   example.com
Social and business profiles    Instagram                 instagram.com/example
                                Google Business Profile   business.google.com
More links                      Booking page              book.example.com

Each link opens in a new tab. You sign in on that site, not here.
Ask to add or change a link
```

The side menu gains "Connections", with the number still to do, and "Links".

### What King Fee sees in admin

A "Client links and connections" section in `/dashboard/admin`, one fold per
client:

- **Boxes:** "Show the Links box" and "Show the Connections box".
- **Links:** the list, each with Remove, and "Add a link" (kind, optional name,
  link).
- **Tasks:** the list, each with Mark done or Put back on their list, and
  Remove; "Assign Google Workspace tasks" (tick the ones this client has to do);
  and "Add a task" (what it is about, what to do, optional details, optional
  link).

### Rules

- Both boxes are off until switched on for that client.
- A link must start with `https://`, name a real site and carry no user name or
  password, in at most 500 characters. Anything else is refused, not fixed up.
- The site link comes from the client's project and shows by itself, once per
  site however many projects were done on it. A site address that breaks the
  link rules is left out. An added website link to the same page is not shown
  twice; a link to another page of the site is.
- Remove hides a link or a task and keeps the record. Nothing is deleted.
- A client can mark their own task done and can take back only their own mark,
  and only while their Connections box is on. A task the studio marked done is
  reopened by the studio.
- When a client marks a task done the studio's Chat space is told once; a double
  click sends nothing. If Chat cannot be reached the mark is still saved.
- A Google Workspace task is not added twice while it is on a client's list.
  After Remove it can be assigned again.
- Limits: 30 links and 40 tasks per client, link name 60 characters, task title
  3 to 120, details 500. Over the limit is refused, not cut. The count is
  checked inside the save, so two saves at the same moment cannot pass it.
- The client id comes from the sign-in. Every admin write requires a studio
  admin.
- The steps for each AI app come from that app's own help page (table above).
  Where a page does not describe the steps, the dashboard says so.

### The Google Workspace tasks

| Task                                     | Opens                                |
| ---------------------------------------- | ------------------------------------ |
| Sign in to your Google Workspace account | accounts.google.com                  |
| Open your business email in Gmail        | mail.google.com                      |
| Open Google Calendar                     | calendar.google.com                  |
| Open your shared drive                   | drive.google.com/drive/shared-drives |
| Open Google Chat                         | chat.google.com                      |
| Open Google Tasks                        | tasks.google.com                     |

This list is the builder's reading of "notifications scheduling shared drives
... to dos". King Fee has not confirmed which connections are required. None is
assigned until he ticks it for a client, and he can add any other task by hand.
Courses is left out until he says which product he means.

### Data

Migration `0009_client_links_tasks.sql`, two new tables, nothing in 0001-0008
changed:

- `portal_client_links (id, submission_id, client_id, kind, label, url,
removed_at, created_at)`.
- `portal_client_tasks (id, submission_id, client_id, topic, preset, title,
details, link_url, done_at, done_by, removed_at, created_at)`; `done_by` is
  `client` or `studio`.

The switches reuse `portal_client_boxes` with the ids `links` and `connections`.
The dashboard works before the migration is applied: the boxes stay hidden and
the admin section says the update is needed.

### Approaches considered

1. **Studio-entered links and studio-assigned tasks that the client ticks off
   (chosen).** Works today with no Google credential and matches how boxes and
   payments are already managed.
2. **Read the client's Google Workspace state and tick tasks automatically.**
   That is part 5 proper. It needs a Google credential with admin rights and a
   decision on what the studio may read. Not built.
3. **Let the client add their own links.** Not now: a link a client types would
   show on their dashboard with no review.

### Calls made by the builder (not decided by King Fee)

- Tasks live inside the Connections box, not in a box of their own.
- The client marks a task done. Nothing checks Google to confirm it.
- Connections sits first in the left column, then Links, then Payments.
- The connector steps list five apps wherever a connector is shown. That
  includes the "How to connect" panel every client with a connector already had,
  which listed Claude and ChatGPT only.
- One link per row. King Fee chooses whether it is the public profile or the
  page where the client manages it.
- The kind of a link is not checked against its address.
- A project that is not live yet still shows its site link if it has one.
- After Remove in admin the row leaves the list; that is the confirmation. No
  "removed" line is shown.
- Gemini's steps carry Google's own limit: personal Google accounts only, so not
  a client's Google Workspace address.

### Not in this build

- Update and learn notices (part 2).
- Any sync with Google Workspace (part 5). Gmail, Calendar, Drive, Chat and
  Tasks are opened, not read.
- A message to the client when a task is assigned. They see it the next time
  they open the dashboard.
- The site editor (part 6) and the assistant (part 7).

### How it is checked

- `scripts/portal-connections.test.mjs`: the link and task rules.
- Migration 0009 and the real action code were run against an in-memory SQLite
  database on 2026-12-27: signed out, a client calling admin actions, another
  client's task, double clicks, saves at the same moment, undo, remove, assign
  twice, the limits, and the state before 0009. Those scripts are not kept in
  the repository.
- An independent review of the change on 2026-12-27 found no way for one client
  to reach another's rows. The defects it found are fixed, apart from the missing
  "removed" line noted above.
- `npm run lint`, `npx tsc --noEmit`, `npm run portal:test`, `npm run build`,
  `npx opennextjs-cloudflare build`.
- Not checked: the signed-in pages in a browser.

### Going live (each needs King Fee's yes)

1. Commit, push and open a pull request.
2. Apply migration 0009 to production.
3. Merge (this deploys the site).
4. In admin: turn the boxes on for the client, add their links, assign their
   tasks.

## Site editor (first build of part 6)

### Why

King Fee wants a client to change her own site's design colors and pictures
from her dashboard, with each change going through a pull request, a merge and
a deploy, and without her learning GitHub. Everything else on her site stays
with him: the backend, a major rebuild, a new secret.

### What the client sees

A "Site editor" box, only when King Fee has turned it on for that client and
saved her site's settings. It sits first in the left column, above Connections.

```
SITE EDITOR
Change your site                                          [Open my site]
Change your site's colors and replace its pictures here. Save a draft,
then publish it yourself.

[Open the editor]

Colors
  Brand        [#] #1A2B3C         On your site now: #1A2B3C
  Accent       [#] #F0A030         On your site now: #F0A030
Pictures
  share.png    PNG, 362 KB    See it now     [Choose File]
  A new picture takes the place of the old one everywhere it shows.
  Keep the same type and about the same shape. Up to 2 MB each.
Note (optional)   [ Why you are changing it ]
[Save draft]   [Close without saving]            2 changes to save.
```

After "Save draft" the editor closes and the draft shows:

```
Draft saved Dec 28, 2026
  Brand: #1A2B3C to #0B1F33
  share.png replaced (120 KB)
[Publish to my site]   [Discard draft]
One draft at a time. Publish or discard this one to make another change.
```

"Publish to my site" asks once, with "Yes, publish" and "Not yet". Where the
site deploys by itself the question is "This changes your live site. Publish
it?"; where it does not, "This saves the change to your site, and Fee The
Developer then puts it live. Publish it?". "Discard draft" asks too ("Yes,
discard" or "Keep it"). Where King Fee approves each change, the button is
"Send to Fee The Developer" instead, and a draft that was sent shows only
"Discard draft", which asks "Discard this draft? Fee The Developer will not
publish it, and the changes in it are not kept."

A refusal shows next to what caused it: under the picture that was refused, or
right above "Save draft". Keyboard focus follows the work: into the editor when
it opens, to the question when one is asked, and back to the box's heading when
a draft is saved, published or discarded.

Below the box: "Earlier changes" (the last five) and "Need something else
changed, such as words, a new page or a new feature? That goes to Fee The
Developer. Send a message".

Until the GitHub credential is set the box says "Fee The Developer is
connecting your site. You will be able to change colors and pictures here
soon."

The side menu gains "Site editor", with a "Draft" badge while a draft is open.

### What King Fee sees in admin

A "Client site editor and AI apps" section in `/dashboard/admin`, one fold per
client:

- **Site settings:** repository (`owner/name`), branch, stylesheet path,
  pictures folder, the site's address, the web path of the pictures, "Who
  publishes" (You, or The client), "The site deploys by itself when the branch
  changes", and "Show the Site editor box".
- **Test connection:** reads the repository, the stylesheet and the pictures
  folder and says how many colors and pictures the client would see and how
  many files in the pictures folder are not offered. It also says when the
  repository was renamed, is archived, or has squash merging switched off, any
  of which would stop a publish. It writes nothing.
- **AI apps they use:** Claude, ChatGPT, Gemini, Grok, Muse.
- **Drafts:** each with the client's note, a link to its pull request, and
  "Publish it" and "Decline".
- A line saying whether the GitHub credential is set.

### Rules

- The box is off until switched on for that client, and shows nothing without
  saved site settings.
- **Colors.** Only custom properties that already exist in the site's `:root`
  block of the one stylesheet in the settings, and only those whose value is a
  hex color. The site's `:root` block is the first rule at the top level of the
  stylesheet whose whole selector is `:root`. A color inside a nested rule in
  that block (a media query, a dark-mode rule), in a `:root` that sits inside a
  media query, or in a rule that `:root` shares with another selector is not
  offered and is never rewritten. The new value must be `#` and six hex digits.
  No new property, no other value, no other part of the file: the saved
  stylesheet must equal the old one byte for byte apart from those values, and
  that is checked after the change is made.
- **Pictures.** Only a picture that is already in the one pictures folder, by
  its own name, replaced with a file of the same type. PNG, JPEG and WebP only,
  and the type is read from the file's first bytes, not its name. SVG is left
  out because an SVG can carry script; it goes to the studio. No new file, no
  subfolder, no rename, no delete.
- Limits: 2 MB a picture, 4 pictures a change, 60 colors and 60 pictures
  listed, note 200 characters. Over the limit is refused, not cut.
- The client sends only what she changed, each color with the value she saw.
  If the site's value is no longer that one, the change is refused and she is
  asked to open the editor again, so nobody else's change is overwritten.
- **Draft.** One commit on a new branch named `portal/<id>` and one pull
  request against the site's branch. One draft per client at a time; a second
  save at the same moment is refused by the database, and its branch and pull
  request are removed. If any step fails, what was made is taken back, and a
  clean-up that itself fails is written to the log with the pull request and
  branch to remove by hand. The same save sent twice makes one draft.
- **Publish.** Before merging, the pull request is read again and refused
  unless it is still open, comes from that same branch at the commit the
  portal made, targets the site's branch, and touches only the stylesheet and
  pictures in the folder, each as a change to an existing file. It is then
  squash merged with a guard on that commit, so a commit added to the draft
  branch by someone else cannot ride along. The draft branch is deleted.
- **Discard and decline** close the pull request and delete the draft branch.
  Neither can touch any branch whose name does not start with `portal/`. If
  the pull request or the repository is gone, the draft is still closed in the
  dashboard, so nobody is left with a draft that cannot be removed. A discard
  that finds the change was published a moment earlier records it as published
  and says so.
- If GitHub refuses the merge, the pull request is read again. Already merged
  at the portal's commit: recorded as published. A conflict: "Your site changed
  since this draft was saved" and the draft stays. Anything else: "This draft
  could not be published. Send Fee The Developer a message so it can be looked
  at."
- A double click publishes once. If a merge worked but its answer or the record
  of it was lost, the next click records it without merging again.
- **Who publishes** is set per client and starts as "You": the client's button
  sends the draft to King Fee and nothing is merged until he clicks "Publish
  it". Set to "The client", her button merges it.
- The studio's Chat space is told when a draft is published or sent for
  approval, with the changes, the client's note and, where the site does not
  deploy by itself, that a deploy is needed. The call that records the publish
  is the one that tells the studio, so it is told at least once; after two
  failures in a row it can be told twice. If Chat cannot be reached the publish
  still counts.
- The client never sees the repository name, a commit id or the credential, and
  the browser never talks to GitHub. The client id comes from the sign-in.
  Every admin write requires a studio admin.
- The settings refuse a path that starts with a dot (so not `.github`), a
  stylesheet inside the pictures folder, a branch named `portal` or under it,
  and a site address that is not `https://`. The repository is saved as
  `owner/name` whether it was typed that way, as a github.com address, or with
  `.git` on the end.
- The pull request text names no person and carries nothing the client typed.
  Her note stays in the dashboard, admin and the Chat alert. Color values and
  picture names are written as code, so they cannot be read as formatting or
  notify anyone on GitHub.
- Each client can open the editor 60 times and save 30 times in ten minutes.
  The count is kept by each running copy of the Worker, so it slows a runaway
  page and is not a hard limit. When GitHub itself says too many calls were
  made, the client is told the site's code is busy, not that access was lost.
- Nothing GitHub answers is copied into the log or a message: an error carries
  the step and the status only.

### Data

Migration `0010_client_site_editor.sql`, three new tables, nothing in 0001-0009
changed:

- `portal_client_apps (client_id, app, created_at)`: the AI apps a client uses.
- `portal_client_sites (client_id, repo, branch, colors_path, images_path,
site_url, images_web_path, publish_mode, auto_deploy, created_at,
updated_at)`; `publish_mode` is `client` or `studio` and starts as `studio`.
- `portal_site_changes (id, submission_id, client_id, repo, branch, head_ref,
base_sha, head_sha, pr_number, summary, status, merged_sha, decided_by,
decided_at, created_at)`; `status` is `open`, `waiting`, `published`,
  `discarded` or `declined`. A unique index allows one `open` or `waiting` row
  per client. `summary` holds up to 12,000 characters, and a change that would
  not fit is refused before anything is written to GitHub.

The switch reuses `portal_client_boxes` with the id `site-editor`. The
credential is a Worker secret, `PORTAL_SITE_EDITOR_GITHUB_TOKEN`: a fine-grained
GitHub token limited to the client site repositories, with Contents and Pull
requests set to read and write and nothing else. It is never stored in the
database. The dashboard works before the migration is applied and before the
secret is set: the box stays hidden or says it is being connected, and admin
says what is missing.

### Approaches considered

1. **A fixed list of safe changes made by the portal's own server through
   GitHub's API (chosen).** The client never holds a GitHub permission, so the
   limit is enforced in one place: a change that is not a color value or a
   picture cannot be made at all, whatever her browser sends.
2. **Give the client a GitHub account on the repository and protect paths with
   branch rules.** Refused: the repository's plan has no branch protection, and
   a collaborator could change the backend.
3. **A free-form file editor in the dashboard.** Refused: King Fee limited her
   to colors and pictures, and a text box over a stylesheet or a page is how a
   site gets broken.
4. **Let her AI app (ChatGPT, Muse) write to the repository through a
   connector.** Not now. It would need the same limits rebuilt as connector
   tools, and what an AI app sends is harder to hold to them.

### Calls made by the builder (not decided by King Fee)

- "Who publishes" starts as "You". King Fee's message can be read either way,
  and a merge to a client's live site is the kind of step the studio's rules
  put behind his approval.
- Colors are the hex custom properties at the top level of the site's `:root`
  block. A color written any other way (a name, `rgb()`, a gradient) is not
  offered.
- The studio can publish or decline any draft, whether or not the client has
  sent it, and whether or not the client's box is still on.
- The client's note is not put in the pull request.
- A draft that was sent to the studio can be discarded by the client but not
  taken back to edit; she discards it and saves a new one.
- A color's label is its property name in plain words (`--navy-deep` shows as
  "Navy deep").
- Draft, then publish, as two steps. A client can look at what she is about to
  change, and discard it, before anything reaches her site.
- A squash merge, so one change is one commit on the site's branch.
- One GitHub credential for the portal, not one per client.
- The dashboard does not show a preview of the site with the new colors.
- Muse and ChatGPT come first for a client because the studio marked them, not
  because of anything read from her account.

### Open

- **Who publishes.** Settled on 2026-12-27: this client publishes on her own.
- **Deploy.** Publishing merges into the site's branch. Whether that puts the
  change on the live site depends on that site's own deploy setup. Where a
  merge does not deploy, "The site deploys by itself" stays off, the studio is
  told a deploy is needed, and the client is told "Published. It shows on your
  site once Fee The Developer puts it live."
- **Muse.** The steps are not confirmed in the Muse app.
- **ChatGPT.** OpenAI lists custom connectors for Business, Enterprise and Edu
  only. Which plan the client has is not known.

### Not in this build

- Undo for a published change. The studio reverts it in the repository.
- Words, pages, fonts, layout, SVG pictures, new pictures, anything in the
  backend, and secrets. Those go to King Fee as a message or a change request.
- A preview of the change before it is published.
- Starting a deploy from the dashboard.
- Pictures kept in Git LFS.
- A request limit shared by every running copy of the Worker.
- Update and learn notices (part 2), Google Workspace sync (part 5) and the
  assistant (part 7).

### How it is checked

- `scripts/portal-site-editor.test.mjs`: the color and picture rules, the
  settings rules, the pull request check, and the GitHub client against a fake
  server, including that neither the credential nor an unreadable answer ever
  appears in an error.
- Migration 0010 and the real route and action code were run on 2026-12-27
  against an in-memory SQLite database and an in-memory stand-in for GitHub,
  114 checks: signed out, another client, another origin, box off, no
  credential; every refused input (a color value carrying CSS, a font
  property, a stale value, a picture not on the site, SVG, a path as a name, a
  wrong type, an oversized file); double clicks and saves at the same moment;
  drafts tampered with on GitHub (an extra commit touching a backend file, a
  retargeted or closed pull request, a fork); a conflict; a publish and a
  discard at the same moment; a repository that is gone, archived or renamed;
  and each failure half way through. Those scripts are not kept in the
  repository.
- The box was driven in a real browser on 2026-12-27 with made-up server
  replies, at desktop width and at 360 px, 38 checks: keyboard use, where focus
  goes, field names, each refusal next to its field, both questions, and no
  sideways scroll.
- A second reviewer who had not built it attacked the same code on 2026-12-27.
  Nothing but a color value or an existing picture reached a branch or a merge,
  no client reached another client's draft, and the credential appeared in no
  answer and no log. It found three medium and twelve low problems (a draft
  that could not be removed once its repository was gone, a color in a nested
  rule treated as top-level, refusals shown far from their field, a slow
  pattern on a hostile stylesheet, and smaller ones). Each is fixed, or listed
  above under the builder's calls or below under "Not in this build", and the
  reviewer's own scripts were run again against the fixes.
- The portal's reader was run once, read-only, against a real client site
  repository (four reads, no writes): it found that site's colors and pictures
  and computed the same file id GitHub reports for the stylesheet.
- `npm run lint`, `npx tsc --noEmit`, `npm run portal:test`, `npm run build`,
  `npx opennextjs-cloudflare build`.
- Not checked: any write against GitHub itself (no credential exists yet), a
  real pull request read back from GitHub, the signed-in pages in production, a
  real Chat alert, whether a save finishes its clean-up after the browser
  disconnects on Cloudflare, and the Muse steps in the Muse app.

### Going live (each needs King Fee's yes)

1. Commit, push and open a pull request.
2. Apply migration 0010 to production (after 0009).
3. Create the GitHub token and set it as the Worker secret. King Fee does this
   himself.
4. Merge (this deploys the studio site).
5. In admin: save the client's site settings, run "Test connection", mark her
   AI apps, choose who publishes, then turn the box on.
6. Make one real change end to end as the first test against GitHub itself: a
   draft, then a publish, then a look at the site's branch.

## Assistant (first build of part 7)

### What the client sees

- An Assistant box first on the overview, with a side-menu link. It has a field
  to ask anything, a few questions to start from, and "Next for you": a site
  that did not answer, new messages, a draft to finish, then open tasks. Each
  has "Show me how".
- An answer is a title, numbered steps, and a link to that part of the
  dashboard. Up to two other guides are offered under "Or did you mean".
- A question with no guide says so and can be sent to Fee The Developer as a
  message, with the question filled in. Every answer offers this too. Prices,
  refunds, cancelling and agreements always go to a person.
- Each task in Connections has "How to do this". This shows for every client
  with the Connections box, with or without the assistant.

### Rules

- It is not an AI model. It matches words to written guides in
  `lib/portal/assistant.ts`, so it cannot make up a step, costs nothing to run
  and sends the question nowhere unless the client sends it.
- Guides only cover what that client's dashboard has.
- A task the studio typed shows the studio's own words, never a guessed guide.
- The Google steps come from Google's help pages, listed in that file. Google's
  pages did not give steps for a first sign-in to a new business account, so
  that step says to follow what Google shows.
- The box is per client and off until switched on in admin, under "Client links
  and connections".

### Open (King Fee's decision)

Whether an AI model should answer what the guides do not cover. It needs a
provider, a key, a spending limit, and a decision on sending clients' questions
to that provider.

### Not in this build

Site speed or search advice, notices, and anything done on the client's behalf:
it explains, the client does.

### How it is checked

`npm run portal:test` (`scripts/portal-assistant.test.mjs`) and a browser check
of the two boxes at desktop and 360 px. Not checked: the signed-in page in
production, and each Google and AI app step in the app itself.
