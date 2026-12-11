# Client hub channels plan: Google Chat, Google Meet, WhatsApp Business

Date: 2026-12-11. Owner: Claude (Fee The Developer engineering). Decisions:
King Fee. Status: Google Chat alerts and a WhatsApp click-to-chat link built on
`feat/portal-chat-alerts`; Meet and the WhatsApp API planned, not built.

The portal Messages hub (PR 57, live Dec 11) stays the record of every client
conversation. Each channel below either alerts the studio or adds a way to
talk, and writes back into `portal_messages` where it carries client words.

## 1. Google Chat: studio alerts (built, off until configured)

- What it does: each new client message posts to one Chat space with the
  client, project, message text and a link to the studio inbox.
- What it needs from King Fee: a Chat space for alerts, an incoming webhook in
  that space, and the webhook link saved as the Worker secret
  `PORTAL_GCHAT_WEBHOOK_URL`.
- Cost: none beyond the Workspace plan.
- Limit: one-way. Replying from Chat back to the client would need a full
  Chat app (Google Cloud project, Chat API, an HTTP endpoint on the Worker),
  which is a later phase if wanted.

## 2. Google Meet: client calls (planned)

- What it would do: a "Start a call" button in the client hub and in the
  studio inbox creates a Meet link through the Meet REST API
  (`POST https://meet.googleapis.com/v2/spaces`, scope
  `meetings.space.created`) and posts it into that client's message thread.
  The response carries `meetingUri`. Access type `TRUSTED` so King Fee's
  organization and invited guests join without knocking.
- What it needs from King Fee: a Google Cloud project in the
  feethedeveloper.com Workspace with the Meet API on, an OAuth client, and a
  one-time sign-in by the account that should host calls. The refresh token
  is stored as a Worker secret.
- Cost: none beyond the Workspace plan.
- Lighter option: link the existing booking page (`NEXT_PUBLIC_BOOKING_URL`)
  from the client hub, if that booking page already adds Meet links.

## 3. WhatsApp Business: client messaging

Built now: a click-to-chat link to the Fee The Developer LLC WhatsApp
Business account (`siteConfig.whatsappUrl`, the wa.me link King Fee shared on
Dec 11) in the client hub's Messages panel and the "Talk to Fee The
Developer" card. It opens WhatsApp with the business chat; no API, no cost.
Those chats stay in the WhatsApp Business app and do not land in the portal.

Planned, later phase (API):

- What it would do: clients who opt in can get replies and portal updates on
  WhatsApp, and their WhatsApp replies land in the portal thread through a
  webhook on the Worker.
- What it needs from King Fee: a Meta Business account (business
  verification), a WhatsApp Business Account on the Cloud API with a phone
  number, a permanent system-user access token and the phone number ID (both
  Worker secrets), approved message templates, and a webhook verify token.
- Number choice: keeping the number he uses in the WhatsApp Business app and
  adding the API (Meta's "coexistence") is offered through Meta Solution
  Partners or Tech Providers, so it would mean going through one of them. A
  separate number registered straight on the Cloud API avoids that.
- Rules: only clients who opted in can be messaged. Free-form replies are
  allowed for 24 hours after the client's last message; outside that window
  only approved templates can be sent. Meta bills Cloud API template messages.
- Data: each client needs a verified WhatsApp number on `portal_clients`
  (new column, new migration).

## Order

1. Google Chat alerts (ready to switch on).
2. Meet links in the hub.
3. WhatsApp Business, once the Meta account, number and templates exist.

Nothing here changes production until King Fee says yes to the secret, the
merge or the migration it needs.
