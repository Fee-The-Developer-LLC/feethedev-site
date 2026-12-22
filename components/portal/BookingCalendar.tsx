import { siteConfig } from '@/lib/site-config';

/** The Google appointment schedule, open on the dashboard page itself. */
export function BookingCalendar() {
  return (
    <section
      id="book-time"
      aria-labelledby="book-time-heading"
      className="scroll-mt-20 rounded-xl border border-white/[0.08] bg-card/85 p-6 backdrop-blur-md"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2
          id="book-time-heading"
          className="font-display text-base font-semibold text-silver"
        >
          Book time with Fee The Developer
        </h2>
        <a
          href={siteConfig.clientBookingUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs font-semibold text-plasma hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma"
        >
          Open in Google Calendar
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </div>
      <div className="overflow-hidden rounded-lg border border-white/10 bg-white">
        <iframe
          src={siteConfig.clientCalendarEmbedUrl}
          title="Pick a time with Fee The Developer"
          loading="lazy"
          className="block h-[600px] w-full border-0"
        />
      </div>
    </section>
  );
}
