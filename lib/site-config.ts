const defaultSiteUrl = 'https://feethedeveloper.com';
// Fee's Google Calendar appointment schedule for new-client consultations.
// Consultations are paid: payment is taken by the Google booking page itself
// (Require payment, through the Stripe account linked in Google Calendar).
const defaultBookingUrl =
  'https://calendar.google.com/calendar/appointments/schedules/AcZssZ3j5xPUcPZITM0HXDa0cEvL41bbj3_5AJCueMaXj3417B2iDtE53m6il3tSNrhHW9NmfSdWv0nN';
const approvedBookingHosts = new Set([
  'book.feethedeveloper.com',
  'calendar.app.google',
  'calendar.google.com',
]);

function getSiteUrl(value: string | undefined): string {
  if (!value?.trim()) return defaultSiteUrl;

  try {
    const url = new URL(value.trim());
    if (url.protocol === 'https:' || url.protocol === 'http:') {
      return url.origin;
    }
  } catch {
    // Fall back to the canonical URL when the environment value is malformed.
  }

  return defaultSiteUrl;
}

function getBookingUrl(value: string | undefined): string {
  const raw = value?.trim();
  if (!raw) return defaultBookingUrl;

  try {
    // Accept a bare host such as "book.feethedeveloper.com".
    const url = new URL(
      /^[a-z][a-z\d+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`,
    );
    // Never publish a calendar feed (.ics / /api/feed/ links carry a secret
    // key that exposes every booking).
    const isPrivateFeed =
      url.pathname.includes('/api/feed/') || url.pathname.endsWith('.ics');
    if (
      url.protocol === 'https:' &&
      approvedBookingHosts.has(url.hostname) &&
      !isPrivateFeed
    ) {
      return url.toString();
    }
  } catch {
    // Fall back to the Google appointment schedule.
  }

  return defaultBookingUrl;
}

/**
 * Embeddable view of the booking page for the booking popup. Google
 * appointment schedules render inside an iframe when `gv=true` is set; any
 * other booking host falls back to the default appointment schedule so the
 * popup never shows a private calendar or a Google sign-in wall.
 */
function getBookingEmbedUrl(bookingUrl: string): string {
  const url = new URL(bookingUrl);
  const isAppointmentSchedule =
    url.hostname === 'calendar.google.com' &&
    url.pathname.startsWith('/calendar/appointments/schedules/');
  const embed = isAppointmentSchedule ? url : new URL(defaultBookingUrl);
  embed.searchParams.set('gv', 'true');
  return embed.toString();
}

/** Short optional text, such as a price ("$49") or an availability note. */
function getShortText(value: string | undefined, max: number): string | null {
  const text = value?.trim().replace(/\s+/g, ' ');
  if (!text) return null;
  return text.length > max ? null : text;
}

function getCommunityUrl(
  value: string | undefined,
  approvedHosts: ReadonlySet<string>,
): string | null {
  if (!value?.trim()) return null;

  try {
    const url = new URL(value.trim());
    if (url.protocol === 'https:' && approvedHosts.has(url.hostname)) {
      return url.toString();
    }
  } catch {
    // Keep invalid or unapproved destinations unavailable.
  }

  return null;
}

/** Default social preview: a 1200x630 JPG (platforms skip SVG previews). */
export const defaultOgImage = {
  url: '/og/ftd-default.jpg',
  width: 1200,
  height: 630,
  alt: 'Fee The Developer: build, automate, create, scale',
};

export const siteConfig = {
  name: 'Fee The Developer',
  legalName: 'Fee The Developer LLC',
  description:
    'Veteran-owned web design, software, automation, and digital business presence company helping businesses launch strong across the web, Google, Apple, Yelp, and connected business systems.',
  siteUrl: getSiteUrl(process.env.NEXT_PUBLIC_SITE_URL),
  email: 'contact@feethedeveloper.com',
  phone: '+12144400022',
  phoneDisplay: '(214) 440-0022',
  /** Click-to-chat link for the Fee The Developer LLC WhatsApp Business account. */
  whatsappUrl: 'https://wa.me/message/JVVJUSZAZO7CD1',
  bookingUrl: getBookingUrl(process.env.NEXT_PUBLIC_BOOKING_URL),
  /** Bookable Google appointment schedule shown inside the booking popup. */
  calendarEmbedUrl: getBookingEmbedUrl(
    getBookingUrl(process.env.NEXT_PUBLIC_BOOKING_URL),
  ),
  /**
   * Booking for signed-in clients on the dashboard. Set
   * NEXT_PUBLIC_CLIENT_BOOKING_URL to a separate (unpaid) appointment schedule
   * so current clients are not charged the new-client consultation fee.
   * Falls back to the public booking page.
   */
  clientBookingUrl: getBookingUrl(
    process.env.NEXT_PUBLIC_CLIENT_BOOKING_URL ||
      process.env.NEXT_PUBLIC_BOOKING_URL,
  ),
  clientCalendarEmbedUrl: getBookingEmbedUrl(
    getBookingUrl(
      process.env.NEXT_PUBLIC_CLIENT_BOOKING_URL ||
        process.env.NEXT_PUBLIC_BOOKING_URL,
    ),
  ),
  /**
   * New-client consultation price shown next to "Paid consultation". King Fee
   * set $49 on 2026-12-22. The Google booking page charges the real amount, so
   * keep both the same. NEXT_PUBLIC_CONSULT_PRICE overrides the default.
   */
  consultationPrice:
    getShortText(process.env.NEXT_PUBLIC_CONSULT_PRICE, 24) ?? '$49',
  /** Optional note shown on the client dashboard, e.g. limited availability. */
  studioNotice: getShortText(process.env.NEXT_PUBLIC_STUDIO_NOTICE, 240),
  location: 'Texas, United States',
  services: [
    'Website design and development',
    'Google Business Profile setup and verification support',
    'Apple Business Connect setup',
    'Yelp business profile setup',
    'AI workflow automation',
    'Custom software development',
    'Business presence systems',
    'API integrations',
    'Payments and back-end integration',
  ],
  stack: ['Next.js', 'TypeScript', 'React', 'Tailwind CSS', 'AI integrations'],
  googleProducts: [
    {
      name: 'Workspace',
      detail: 'Calendar, Docs, Sheets, Drive, Meet, and shared team workflows.',
      url: '#',
    },
    {
      name: 'Gemini + AI',
      detail: 'Practical assistance for research, creation, and automation.',
      url: '#',
    },
    {
      name: 'Search + Maps',
      detail: 'Discovery and local presence connected to your business.',
      url: '#',
    },
  ],
  communities: [
    {
      name: 'YouTube',
      description:
        'Build breakdowns, product walkthroughs, and practical lessons.',
      action: 'Subscribe on YouTube',
      url: getCommunityUrl(
        process.env.NEXT_PUBLIC_YOUTUBE_URL,
        new Set(['youtube.com', 'www.youtube.com', 'youtu.be']),
      ),
    },
    {
      name: 'Instagram',
      description: 'Studio updates, works in progress, and launch moments.',
      action: 'Follow on Instagram',
      url: getCommunityUrl(
        process.env.NEXT_PUBLIC_INSTAGRAM_URL,
        new Set(['instagram.com', 'www.instagram.com']),
      ),
    },
    {
      name: 'LinkedIn',
      description:
        'Company updates, business systems, and professional insights.',
      action: 'Follow on LinkedIn',
      url: getCommunityUrl(
        process.env.NEXT_PUBLIC_LINKEDIN_URL,
        new Set(['linkedin.com', 'www.linkedin.com']),
      ),
    },
    {
      name: 'Community',
      description:
        'A direct space for announcements, collaboration, and support.',
      action: 'Join the community',
      url: getCommunityUrl(
        process.env.NEXT_PUBLIC_COMMUNITY_URL,
        new Set([
          'discord.com',
          'www.discord.com',
          'discord.gg',
          'circle.so',
          'www.circle.so',
        ]),
      ),
    },
  ],
} as const;
