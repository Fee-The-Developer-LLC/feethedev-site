/**
 * Live sites in the showroom.
 *
 * Source of truth: Cloudflare Workers custom domains on the Fee The Developer
 * account (62738e2bb751720449f1cd904f6d175f). Verified 2026-11-04 — every
 * entry below is a deployed Worker bound to its production domain and
 * returned HTTP 200. Screenshots in /public/work were captured the same day.
 *
 * When a Worker is added or retired, update this list and recapture its
 * screenshot so the showroom only ever shows what is actually live.
 *
 * 2026-11-15: Runner Gang Lifestyle (runnergangls.com) pulled from the
 * showroom for now. Honey Bee Online Solutions and Aaron Draper added; their
 * screenshots were captured from local production builds of
 * honebeeonline_os and aaron_draper-site, and their live domains still need
 * an HTTP 200 check before showroomVerifiedOn is moved forward.
 *
 * 2026-11-22 (issue #43): Marcus Jones (itsjones.com) added as a preview.
 * The domain returns 200 but the site is still noindex and prelaunch:
 * client launch sign-off, media rights (videographer credit), Turnstile and
 * email routing, and Stripe lesson/session payments are pending. Keep it
 * `status: 'preview'` with no screenshot until those are approved.
 *
 * 2026-12-11: every domain re-checked through the studio's site audit.
 * Freckles Chicken (frecklesfriedchicken.com, live and indexed) added with a
 * capture taken that day. Dave Watson (davewatsonmusic.com) added as a
 * preview with no screenshot: the domain answers but the site is still
 * noindex and his launch sign-off is not recorded. Deploy Property
 * (deploypropertysg.com) pulled because the domain returned a Cloudflare 530
 * (origin down); its capture stays in /public/work for when it is back.
 *
 * 2026-12-12: the Hairline Matters card shows a photo of the owner, Que,
 * supplied by King Fee, in place of the home-page capture. The old capture
 * stays in /public/work.
 *
 * 2026-12-14: Runner Gang Lifestyle (runnergangls.com) back in the showroom,
 * on King Fee's ask. The domain is bound to the rglifestyle-sit Worker. The
 * cover is the brand's own hero photo (RGL-W01) from that repo, cropped to
 * 16:10. Copy follows Runner Gang's standing rules: checkout is gated, so no
 * prices, ordering or buy-now claims.
 */
export type ShowroomSite = {
  /** Stable id used in analytics events; never personal data. */
  id: string;
  name: string;
  domain: string;
  worker: string;
  industry: string;
  summary: string;
  /**
   * Approved capture in /public/work, or null while the client's screenshot
   * and showcase approval are pending (the card shows a text panel instead).
   */
  image: string | null;
  /**
   * Alt text when the image is a photo the client supplied rather than a
   * home-page capture. Defaults to "Home page of {name}".
   */
  imageAlt?: string;
  highlights: string[];
  /**
   * live: launched and approved by the client.
   * preview: domain responds but the client launch sign-off is pending, so
   * the card says "Preview · In progress" and claims nothing not yet live.
   */
  status: 'live' | 'preview';
};

export const showroomVerifiedOn = '2026-12-11';

export const showroomSites: ShowroomSite[] = [
  {
    id: 'hutchrok',
    name: 'Hutchrok Solutions Group',
    domain: 'hutchrok.com',
    status: 'live',
    worker: 'hutchrok-solutions-site',
    industry: 'Veteran business services',
    summary:
      'A launch platform that takes Texas veterans from DD-214 to an open, filed LLC, with member accounts and filing tracking.',
    image: '/work/hutchrok.jpg',
    imageAlt: 'Hutchrok Solutions Group logo',
    highlights: [
      'Member accounts',
      'Filing tracker',
      'Government capabilities',
    ],
  },
  {
    id: 'honey-bee-online',
    name: 'Honey Bee Online Solutions',
    domain: 'honeybeeonlinesolutions.com',
    status: 'live',
    worker: 'honeybee-online-site',
    industry: 'Marketing and lead generation',
    summary:
      'Ads, social, local search, and follow-up for small businesses, with every inquiry captured in one pipeline and routed the same day.',
    image: '/work/honey-bee-online.jpg',
    imageAlt: 'Honey Bee Online Solutions logo',
    highlights: ['Lead plan intake', 'Client portal', 'Online booking'],
  },
  {
    id: 'fee-the-producer',
    name: 'Fee The Producer',
    domain: 'feetheproducer.com',
    status: 'live',
    worker: 'feetheproducer-site',
    industry: 'Music production',
    summary:
      'A studio home for original records, videos, and custom production inquiries, built around the artist identity.',
    image: '/work/fee-the-producer.jpg',
    imageAlt: 'Fee The Producer at the drums in the studio',
    highlights: ['Music catalog', 'Merch', 'Project inquiries'],
  },
  {
    id: 'aaron-draper',
    name: 'Aaron "Drape" Draper',
    domain: 'adrape30.com',
    status: 'live',
    worker: 'aaron-draper-site',
    industry: 'Musician and percussionist',
    summary:
      'The official home of a touring percussionist, with a credits wall, career timeline, video library, rig, press, and booking.',
    image: '/work/aaron-draper.jpg',
    imageAlt: 'Portrait of Aaron Draper',
    highlights: ['Credits wall', 'Video library', 'Booking requests'],
  },
  {
    id: 'marcus-jones',
    name: 'Marcus Jones',
    domain: 'itsjones.com',
    status: 'live',
    worker: 'marcus-jones-site',
    industry: 'Drummer and educator',
    summary:
      'A home for a touring drummer, producer and drum instructor, with lessons, studio sessions and live-performance inquiries.',
    image: '/work/marcus-jones.jpg',
    imageAlt: 'Marcus Jones playing drums on stage',
    highlights: ['Lessons', 'Studio sessions', 'Performance inquiries'],
  },
  {
    id: 'dave-watson',
    name: 'Dave Watson',
    domain: 'davewatsonmusic.com',
    status: 'live',
    worker: 'dave-watson-site',
    industry: 'Music',
    summary:
      'An artist site for a drummer, musical director, and producer, with credits, music, live work, and booking.',
    image: '/work/dave-watson.jpg',
    imageAlt: 'Dave Watson performing on stage',
    highlights: ['Credits and music', 'Live work', 'Booking requests'],
  },
  {
    id: 'hairline-matters',
    name: 'Hairline Matters',
    domain: 'hairlinematters.com',
    status: 'live',
    worker: 'hairline-matters-site',
    industry: 'Barbershop',
    summary:
      'A video-led site for a Duncanville barber with services, gallery, shop, and online booking.',
    image: '/work/hairline-matters-que.jpg',
    imageAlt: 'Que, owner of Hairline Matters',
    highlights: ['Online booking', 'Video hero', 'Shop and gallery'],
  },
  {
    id: 'freckles-chicken',
    name: 'Freckles Chicken',
    domain: 'frecklesfriedchicken.com',
    status: 'live',
    worker: 'freckles-fried-site',
    industry: 'Restaurant',
    summary:
      'A Mesquite, Texas fried chicken spot with the menu, live open hours, call and delivery ordering, and a rewards list up front.',
    image: '/work/freckles-chicken-mascot.jpg',
    highlights: [
      'Rewards sign-up',
      'Open-now hours',
      'Call and delivery ordering',
    ],
  },
  {
    id: 'runner-gang-lifestyle',
    name: 'Runner Gang Lifestyle',
    domain: 'runnergangls.com',
    status: 'live',
    worker: 'rglifestyle-sit',
    industry: 'Apparel and lifestyle brand',
    summary:
      'A storefront for a clothing brand: lettermans, bombers, hoodies, sweatshirts, joggers and snapbacks, with a flagship page and the Runner Circle sign-up.',
    image: '/work/runner-gang-lifestyle.jpg',
    imageAlt:
      'A model in a maroon Runner Gang Lifestyle sweatshirt and snapback on a brick row-house street at dusk',
    highlights: ['Full lineup', 'Flagship page', 'Runner Circle sign-up'],
  },
  {
    id: 'dukeel-transport',
    name: 'Dukeel Transportation',
    domain: 'dukeeltransport.com',
    status: 'live',
    worker: 'dukeel-transport-site',
    industry: 'Freight and logistics',
    summary:
      'Commercial freight and government contract support with a clear path to request service.',
    image: '/work/dukeel-transport.jpg',
    highlights: ['Freight requests', 'Government contracting', 'Video hero'],
  },
  {
    id: '54-bravo-auto',
    name: '54 Bravo Auto Repair',
    domain: '54bravoauto.com',
    status: 'live',
    worker: '54bravo-auto-site',
    industry: 'Mobile auto repair',
    summary:
      'Mobile diagnostics, repair, and fleet maintenance, delivered where the vehicle is.',
    image: '/work/54-bravo-auto.jpg',
    highlights: ['Service requests', 'Fleet support', 'Industry pages'],
  },
  {
    id: 'bean-stalk-auto',
    name: 'Bean Stalk Auto Group',
    domain: 'beanstalkauto.com',
    status: 'live',
    worker: 'bean-stalk-auto-site',
    industry: 'Vehicle brokerage',
    summary:
      'Buyer-side vehicle sourcing for consumers, businesses, and fleets, with a guided brief to start.',
    image: '/work/bean-stalk-auto.jpg',
    highlights: [
      'Buyer brief',
      'Fleet and consumer paths',
      'Process walkthrough',
    ],
  },
];
