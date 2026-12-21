# Client portal messages (2026-12-11)

The client portal at `/dashboard` is now a hub where each client can talk to
the studio. Branch `feat/portfolio-and-client-messages`.

## What the client gets

- A **Messages** panel at the top of their workspace, plus a "Message the
  studio" button in the header and a "New messages" count.
- One conversation with Fee The Developer. A message can be tagged to one of
  their projects or left as General.
- Studio replies show as "New" on their next visit, then count as read.
- If the messages table is not there yet, the panel says messaging is being
  switched on and points to email and booking. Nothing else breaks.

## What the studio gets (`/dashboard/admin`)

- A **Messages** inbox: one conversation per client, clients with unread
  messages first and opened, then the most recent.
- Reply to a client (optionally tagged to a project). Replying marks that
  client's messages as read. A "Mark read" button does the same without a
  reply.
- The header counts unread messages.

## Data

`migrations/0003_portal_messages.sql` adds `portal_messages`:

| column                 | notes                                                                              |
| ---------------------- | ---------------------------------------------------------------------------------- |
| `client_id`            | the conversation; client queries always use the id resolved from the Clerk session |
| `project_id`           | optional tag; must belong to the same client                                       |
| `author`               | `client` or `studio`                                                               |
| `author_clerk_user_id` | who sent it, for the audit trail                                                   |
| `body`                 | 1 to 4,000 characters, shown as plain text                                         |
| `submission_id`        | unique, so a double submit stores one message                                      |
| `read_at`              | set when the other side has seen it                                                |

Guards: a client can send at most 20 messages in any 10 minutes. A project
tag from the form is checked against the client's own projects. Studio actions
need a verified email in `PORTAL_ADMIN_EMAILS`.

## Email alerts to the studio (optional, off until configured)

When a client sends a message, `lib/portal/notify.ts` can email the studio
through a Cloudflare Email Service `send_email` binding. Until all three of
these exist it does nothing and the message still lands in the inbox:

1. Binding `PORTAL_EMAIL` in `wrangler.jsonc`, for example
   `"send_email": [{ "name": "PORTAL_EMAIL" }]` (or restrict it with
   `destination_address`).
2. `PORTAL_NOTIFY_FROM`: a sender address on a domain onboarded to Cloudflare
   Email Service (a Worker variable).
3. `PORTAL_NOTIFY_TO`: the inbox that gets the alerts (a Worker secret).
   Without an onboarded sending domain, Cloudflare only delivers to verified
   destination addresses in the account.

The alert has the client's name and company, the project tag, the message
text (first 2,000 characters) and a link to the inbox. Header values are
stripped of control characters.

## Google Chat alerts (optional, off until configured)

Update 2026-12-20: new change requests and client file uploads post to the same
space. A request is one alert that says how many files are being attached. Files
uploaded on their own each post, in one thread per project per day.

`lib/portal/notify.ts` also posts the same alert to a Google Chat space when
the Worker secret `PORTAL_GCHAT_WEBHOOK_URL` holds that space's incoming
webhook URL. Only `https://chat.googleapis.com/v1/spaces/...` URLs are used;
anything else is ignored. The URL is never logged. Email and Chat are sent in
parallel, and either one failing leaves the other and the stored message
alone. Google allows about one webhook post per second per space.

To set it up (needs a Workspace Business or Enterprise account whose admin
allows incoming webhooks): open Google Chat in a browser, open or create the
space, then space name > Apps & integrations > Add webhooks, name it, save,
and copy its link. Save that link as the Worker secret; never paste it in code
or chat.

## Activation (each step needs King Fee's yes)

Status Dec 11: King Fee merged PR 57 at 11:11 AM CT, and `0003_portal_messages`
was applied to the production D1 database at his go-ahead at about 11:25 AM CT
(through the D1 API, recorded in `d1_migrations`). The **D1 migrations**
workflow failed that day because the repository's Production environment has
no `CLOUDFLARE_API_TOKEN` secret.

1. Run the **D1 migrations** workflow from this branch (or
   `npm run db:migrate:remote`) to create `portal_messages`. Do this before
   merging, because the merge deploys at once. If the merge goes first, the
   portal still works and the Messages panels say messaging is off.
2. Merge the PR (Workers Builds deploys it).
3. Optional alerts: add the binding, the sender variable and the recipient
   secret above, then deploy.

## Not included yet

- Email to the client when the studio replies (needs an onboarded sending
  domain so mail can go to any client address).
- Attachments inside a message (clients still use **Upload files**).
