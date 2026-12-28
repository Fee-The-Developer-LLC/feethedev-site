import type { LinksView } from '@/lib/portal/connections';

import { ExternalLinkIcon } from './PortalIcons';

const labelClass =
  'font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-muted';

/**
 * The client's website and their social media and business profiles, each a
 * button that opens that site in a new tab. The studio adds the links in
 * admin; this box only shows them. Nothing here signs in to another site.
 */
export function LinksBox({ view }: { view: LinksView }) {
  return (
    <section
      id="links"
      aria-labelledby="links-heading"
      className="scroll-mt-20 rounded-xl border border-white/[0.08] bg-card/85 p-6 backdrop-blur-md"
    >
      <p className={labelClass}>Links</p>
      <h2
        id="links-heading"
        className="mt-1 font-display text-lg font-semibold text-silver"
      >
        Your website and profiles
      </h2>

      {view.count === 0 ? (
        <p className="mt-3 text-sm leading-6 text-muted">
          No links yet. Fee The Developer adds them here.
        </p>
      ) : (
        view.groups.map((group) => (
          <div key={group.id} className="mt-5">
            <h3 className={labelClass}>{group.label}</h3>
            <ul className="mt-2 grid gap-2.5 sm:grid-cols-2">
              {group.items.map((item) => (
                <li key={item.id} className="min-w-0">
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex min-h-14 items-center justify-between gap-3 rounded-lg border border-white/10 bg-void/70 px-3.5 py-2.5 transition hover:border-plasma/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-silver">
                        {item.name}
                      </span>
                      <span className="block truncate font-mono text-xs text-muted">
                        {item.shown}
                      </span>
                    </span>
                    <ExternalLinkIcon className="h-4 w-4 shrink-0 text-plasma" />
                    <span className="sr-only">(opens in a new tab)</span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))
      )}

      <p className="mt-4 text-xs leading-5 text-muted">
        Each link opens in a new tab. You sign in on that site, not here.{' '}
        <a
          href="#messages"
          className="font-semibold text-plasma hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma"
        >
          Ask to add or change a link
        </a>
      </p>
    </section>
  );
}
