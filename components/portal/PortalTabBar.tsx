const tabs = [
  { href: '#main-content', label: 'Overview' },
  { href: '#projects', label: 'Projects' },
  { href: '#messages', label: 'Messages', badge: true },
  { href: '#files', label: 'Files' },
  { href: '#support', label: 'Support' },
] as const;

/**
 * Mobile-only bottom navigation for the client dashboard. These are in-page
 * links to the sections below, so it is a navigation landmark, not a tablist.
 * Hidden from the desktop layout, where the two-column grid is already in view.
 */
export function PortalTabBar({ newMessages }: { newMessages: number }) {
  return (
    <nav
      aria-label="Dashboard sections"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#05070e]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
    >
      <ul className="mx-auto flex max-w-xl items-stretch justify-between px-1">
        {tabs.map((tab) => (
          <li key={tab.href} className="flex-1">
            <a
              href={tab.href}
              className="relative flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-semibold text-slate-300 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-greenglow/60"
            >
              {tab.label}
              {'badge' in tab && newMessages > 0 && (
                <span className="absolute right-1/4 top-2 min-w-4 rounded-full bg-coral px-1 text-center text-[10px] font-bold leading-4 text-black">
                  {newMessages}
                  <span className="sr-only"> new</span>
                </span>
              )}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
