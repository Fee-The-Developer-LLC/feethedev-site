# Dashboard-first client contact, paid consultations, brand voice and avatar map

- Date: 2026-12-22
- Company: Fee The Developer LLC (other brands only mapped, not touched)
- Owner / approver: King Fee
- Repo / branch: Fee-The-Developer-LLC/feethedev-site, `feat/paid-consults-dashboard-first`
- Status: REVIEW (draft PR, nothing live)

## Ask (King Fee, 2026-12-22, his words)

> As I go into a space where I am not as easily accessible my clients and possible clients will have to engage with me in there dashboard and new consultation are not free anymore my avatars and voices and messages for all my brands needs to be in full motion. Fee The Developer elite plugin to oraganoze approach using the established flows

## 1. How clients reach him today (verified 2026-12-22)

| Channel                                    | State                                                                                                                                                                                                   | Source                                          |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Client dashboard (/dashboard)              | Live: Messages, requests, uploads, Drive link, site analytics, Your services, monthly plans and payment (PRs 57, 58, 61, 69-74 merged)                                                                  | repo main 6ff037e                               |
| Booking                                    | One Google appointment schedule, shown in the site popup and on the dashboard. Site copy says "free 15-minute consultation, no cost, no deposit" on home, services, stack, start, intake form and popup | lib/site-config.ts, components/BookingModal.tsx |
| WhatsApp Business                          | Click-to-chat link inside the dashboard                                                                                                                                                                 | lib/site-config.ts                              |
| ElevenLabs "FTD WhatsApp Front Desk" agent | Published. Prompt still sells a free 15-minute consult at book.feethedeveloper.com (old link). 0 calls in 7 days. Uses a stock voice, not the Fee The Developer clone                                   | ElevenLabs                                      |
| Phone, email                               | Public on the site                                                                                                                                                                                      | lib/site-config.ts                              |
| Upcoming consults                          | None booked on the ceo@ calendar Dec 22 - Jan 7                                                                                                                                                         | Google Calendar                                 |
| CI                                         | Every GitHub Actions check fails without starting: org account locked for billing. Cloudflare Workers Builds on main passes                                                                             | GitHub                                          |

## 2. Paid consultations: the plan

Recommended flow (the same one already used for Hairline Matters):

1. Google Calendar: turn on **Require payment** on the public consultation booking page (Stripe account linked in Google Calendar). Google takes payment when someone books, so nobody books without paying. King Fee sets the price there.
2. Make a second, unpaid appointment schedule for current clients and set its link as `NEXT_PUBLIC_CLIENT_BOOKING_URL`. The dashboard booking calendar uses it, so clients are not charged the new-client fee.
3. Site copy (this branch): every "free consultation" line now says paid consultation; the popup adds "Already a client? Use your client dashboard". Optional `NEXT_PUBLIC_CONSULT_PRICE` shows the price in the popup.
4. Optional `NEXT_PUBLIC_STUDIO_NOTICE` shows a short note at the top of client Messages (for example limited availability). Default off.
5. WhatsApp front desk: updated on ElevenLabs branch `paid-consult-49` (draft, not published): $49 paid consultation booked at feethedeveloper.com, current clients sent to /dashboard, old book.feethedeveloper.com link removed. Publish on his yes.

**Price set by King Fee on 2026-12-22: $49 per new-client consultation.** The site shows $49 by default; the Google booking page must charge the same.

Options he chose from: Reference points from the published catalog (feethedeveloper.com/pricing, retrieved 2026-11-22) and the pricing catalog:

| Option                               | Basis                                                                           |
| ------------------------------------ | ------------------------------------------------------------------------------- |
| $49                                  | Same tier as the published Extra Page add-on                                    |
| $99                                  | Same tier as the published Get Found on Google setup                            |
| $61.25 per 30 min / $122.50 per hour | The studio's internal estimating rate (lib/pricing-catalog.json, not published) |

Still open: length (15, 30 or 60 minutes), whether the fee is credited toward a build, and whether the 30% veteran discount applies (Google booking pages take one price; a discount would need a second page or a promo code at Stripe).

## 3. Brand avatars, voices and messages: what exists (Drive, ElevenLabs, Fish Audio)

| Brand                      | Avatar                                                                                                                | Voice                                                                                                     | Message flow                                                             | Gap                                                                                                                  |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| Fee The Developer          | FTD-C00 face-lock pack (Flow, 40-still plan, QA not checked); 4-voice ad cast (Signal, Closer, Fixer, Builder), Nov 6 | ElevenLabs cloned voice "Fee The Developer"; Fish Audio FTD Voice Library (30 voices) + 2 designed voices | WhatsApp front desk agent; dashboard Messages; Nov 6 ad set and captions | Front desk and Nov 6 captions and end cards say "free 15-minute consultation"; front desk does not use his own voice |
| Hutchrok Solutions Group   | HSG storyboards and avatar messaging system v2 (DRAFT, Nov 14)                                                        | Not found                                                                                                 | Not found                                                                | Voice, approved avatar, live message flow                                                                            |
| Runner Gang Lifestyle      | Fee The Bul character (Flow); RGL 25 men's catalog 100-stills sheet (Dec 17)                                          | Not found                                                                                                 | Social led by Runner Muse (Meta, LinkedIn)                               | Voice; checkout gated, so no price or buy copy                                                                       |
| Fee The Producer           | Not found                                                                                                             | Philly Rapper Voice Set v1 (DRAFT, Dec 22); voice-dialogue folder                                         | Not found                                                                | Approval of voice set; music only from his own catalog                                                               |
| Digital Cook Up            | Plugin skill folders only                                                                                             | Plugin skill folders only                                                                                 | None                                                                     | All three                                                                                                            |
| Plays Ranch                | None found                                                                                                            | None found                                                                                                | None found                                                               | All three                                                                                                            |
| Honey Bee Online Solutions | Plugin skill folders only                                                                                             | None found                                                                                                | None                                                                     | All three                                                                                                            |

Not checked: Flow project contents (they need his signed-in Flow session).

Build order proposed: FTD first (front desk prompt and voice, refreshed end card and captions without "free"), then Hutchrok (finish v2), then Runner Gang (voice for Fee The Bul). Every voice or video generation spends credits and needs a credit ceiling from King Fee first. Every AI asset is labeled AI-generated. Likeness only with his consent on file.

## 4. Gates (nothing below has run)

- Merge the draft PR (merging deploys).
- Set Workers Builds variables `NEXT_PUBLIC_CLIENT_BOOKING_URL`, optionally `NEXT_PUBLIC_CONSULT_PRICE` and `NEXT_PUBLIC_STUDIO_NOTICE`.
- Turn on Require payment in Google Calendar and set the price (his account).
- Publish the WhatsApp front desk branch `paid-consult-49`.
- Any voice, avatar or video generation (credits).
- Any post or client message.
- Clear the GitHub org billing lock so CI runs again.

## 5. Checks

- Local typecheck, lint, format and build: NOT RUN (dependencies not installed; installs listed by the project need King Fee's yes).
- GitHub Actions: will not start until the org billing lock is cleared.
