import type { ComponentType, SVGProps } from 'react';

import { cn } from '@/lib/utils';

import {
  FilesIcon,
  MessagesIcon,
  OverviewIcon,
  ProjectsIcon,
  SupportIcon,
} from './PortalIcons';

export type PortalTabId =
  | 'overview'
  | 'projects'
  | 'messages'
  | 'files'
  | 'support';

const tabs: {
  id: PortalTabId;
  href: string;
  label: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  badge?: true;
}[] = [
  { id: 'overview', href: '#overview', label: 'Overview', icon: OverviewIcon },
  { id: 'projects', href: '#projects', label: 'Projects', icon: ProjectsIcon },
  {
    id: 'messages',
    href: '#messages',
    label: 'Messages',
    icon: MessagesIcon,
    badge: true,
  },
  { id: 'files', href: '#files', label: 'Files', icon: FilesIcon },
  { id: 'support', href: '#support', label: 'Support', icon: SupportIcon },
];

/**
 * Mobile-only bottom navigation for the client dashboard. These are in-page
 * links to the sections below, so it is a navigation landmark, not a tablist.
 * Hidden from the desktop layout, where the sidebar and two-column grid are
 * already in view.
 */
export function PortalTabBar({
  newMessages,
  activeTab = 'overview',
  onSelectTab,
}: {
  newMessages: number;
  activeTab?: PortalTabId;
  onSelectTab?: (id: PortalTabId) => void;
}) {
  return (
    <nav
      aria-label="Dashboard sections"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.08] bg-card/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_rgba(0,0,0,0.45)] backdrop-blur-xl lg:hidden"
    >
      <ul className="mx-auto flex max-w-xl items-stretch justify-around gap-1 px-2 py-1.5">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <li key={tab.href} className="flex-1">
              <a
                href={tab.href}
                aria-current={active ? 'location' : undefined}
                onClick={() => onSelectTab?.(tab.id)}
                className={cn(
                  'relative flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl px-1.5 py-1.5 font-mono text-[10px] font-medium uppercase tracking-[0.06em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-plasma',
                  active
                    ? 'bg-plasma font-semibold text-void'
                    : 'text-muted hover:bg-white/[0.06] hover:text-silver',
                )}
              >
                <Icon className="h-[18px] w-[18px]" />
                <span>{tab.label}</span>
                {tab.badge && newMessages > 0 && (
                  <span
                    className={cn(
                      'absolute right-2 top-1.5 min-w-4 rounded-full px-1 text-center font-mono text-[10px] font-bold leading-4',
                      active ? 'bg-void text-plasma' : 'bg-coral text-void',
                    )}
                  >
                    {newMessages}
                    <span className="sr-only"> new</span>
                  </span>
                )}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
