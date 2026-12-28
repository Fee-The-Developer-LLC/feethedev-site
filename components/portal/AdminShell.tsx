'use client';

import { UserButton } from '@clerk/nextjs';
import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';

import {
  ADMIN_HOME,
  ADMIN_TABS,
  tabItems,
  type PortalNavGroup,
} from '@/lib/portal/nav';

import { ExternalLinkIcon, OverviewIcon } from './PortalIcons';
import { PortalExitLink, PortalMobileNav, PortalNavList } from './PortalNav';
import { useActiveSection } from './useActiveSection';

/**
 * The frame around both studio admin pages: a sidebar on desktop, a bottom bar
 * and a menu on phones. The page checks for a studio admin before it renders
 * this, so nobody else is ever sent these links.
 */
export function AdminShell({
  page,
  nav,
  children,
}: {
  page: 'home' | 'inbox';
  nav: PortalNavGroup[];
  children: ReactNode;
}) {
  const sections = nav
    .flatMap((group) => group.items)
    .filter((item) => item.href.startsWith('#'))
    .map((item) => item.id);
  const [section, pick] = useActiveSection(sections, '', page === 'home');
  const activeId = page === 'inbox' ? 'inbox' : section;
  const select = (id: string) => {
    if (sections.includes(id)) pick(id);
  };

  const exits = (
    <>
      <PortalExitLink href="/dashboard" icon={OverviewIcon}>
        Client dashboard
      </PortalExitLink>
      <PortalExitLink href="/" icon={ExternalLinkIcon}>
        Main site
      </PortalExitLink>
    </>
  );

  return (
    <div className="flex min-h-screen bg-void text-silver">
      <aside
        aria-label="Studio admin navigation"
        className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col justify-between border-r border-white/[0.08] bg-card/90 px-4 py-6 backdrop-blur-md lg:flex"
      >
        <div className="-mx-2 space-y-6 overflow-y-auto px-2">
          <Link
            href={ADMIN_HOME}
            className="flex items-center gap-3 rounded-lg px-2 py-1 transition hover:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma"
          >
            <Emblem />
            <span className="min-w-0">
              <span className="block truncate font-display text-sm font-semibold text-silver">
                Fee The Developer
              </span>
              <span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-coral">
                Studio admin
              </span>
            </span>
          </Link>
          <PortalNavList
            groups={nav}
            activeId={activeId}
            onSelect={select}
            label="Studio admin sections"
          />
        </div>
        <div className="mt-4 border-t border-white/[0.08] pt-3">{exits}</div>
      </aside>

      <div className="flex min-h-screen min-w-0 flex-1 flex-col pb-24 lg:pb-0 lg:pl-60">
        <header className="sticky top-0 z-20 border-b border-white/[0.06] bg-card/85 backdrop-blur-md">
          <div className="flex h-16 items-center justify-between gap-4 px-4 sm:px-8 lg:justify-end">
            <Link
              href={ADMIN_HOME}
              className="flex min-w-0 items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma lg:hidden"
            >
              <Emblem />
              <span className="truncate font-display text-sm font-bold text-silver">
                Studio admin
              </span>
            </Link>
            <UserButton />
          </div>
        </header>
        {children}
      </div>

      <PortalMobileNav
        groups={nav}
        tabs={tabItems(nav, ADMIN_TABS)}
        activeId={activeId}
        onSelect={select}
        label="Studio admin shortcuts"
        footer={exits}
      />
    </div>
  );
}

function Emblem() {
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/15 bg-void">
      <Image
        src="/brand/ftd-icon-192.png"
        alt=""
        width={36}
        height={36}
        className="h-full w-full object-cover"
      />
    </span>
  );
}
