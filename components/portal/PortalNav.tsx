'use client';

import Link from 'next/link';
import {
  useEffect,
  useId,
  useRef,
  type AnchorHTMLAttributes,
  type ComponentType,
  type MouseEvent,
  type ReactNode,
  type SVGProps,
} from 'react';

import type {
  PortalNavGroup,
  PortalNavIcon,
  PortalNavItem,
} from '@/lib/portal/nav';
import { cn } from '@/lib/utils';

import {
  AddIcon,
  AnalyticsIcon,
  CalendarIcon,
  CardIcon,
  CheckCircleIcon,
  CloseIcon,
  EditNoteIcon,
  ExternalLinkIcon,
  FilesIcon,
  FolderIcon,
  ServicesIcon,
  InboxIcon,
  LinkIcon,
  MenuIcon,
  MessagesIcon,
  OverviewIcon,
  PersonIcon,
  PlugIcon,
  ProjectsIcon,
  RequestsIcon,
  SearchIcon,
  SendIcon,
  SupportIcon,
  TerminalIcon,
  UpdatesIcon,
  UploadCloudIcon,
} from './PortalIcons';

const icons: Record<PortalNavIcon, ComponentType<SVGProps<SVGSVGElement>>> = {
  overview: OverviewIcon,
  messages: MessagesIcon,
  assistant: SearchIcon,
  projects: ProjectsIcon,
  updates: UpdatesIcon,
  requests: RequestsIcon,
  edit: EditNoteIcon,
  files: FilesIcon,
  upload: UploadCloudIcon,
  website: ExternalLinkIcon,
  status: CheckCircleIcon,
  analytics: AnalyticsIcon,
  folder: FolderIcon,
  services: ServicesIcon,
  connections: PlugIcon,
  links: LinkIcon,
  payments: CardIcon,
  plan: CardIcon,
  calendar: CalendarIcon,
  support: SupportIcon,
  inbox: InboxIcon,
  send: SendIcon,
  client: PersonIcon,
  add: AddIcon,
  tools: TerminalIcon,
};

/** Told which entry was chosen. Calling preventDefault keeps the link still. */
export type PortalNavSelect = (
  id: string,
  event: MouseEvent<HTMLAnchorElement>,
) => void;

/**
 * A section of this page is a plain link: the browser scrolls to it and keeps
 * the address, and nothing is fetched. Other pages open through the router.
 */
function NavLink({
  href,
  ...props
}: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  return href.startsWith('#') ? (
    <a href={href} {...props} />
  ) : (
    <Link href={href} prefetch={false} {...props} />
  );
}

/** The grouped menu, the same in the desktop sidebar and the phone sheet. */
export function PortalNavList({
  groups,
  activeId,
  onSelect,
  label,
  roomy = false,
}: {
  groups: PortalNavGroup[];
  activeId: string;
  onSelect: PortalNavSelect;
  label: string;
  /** Taller rows for fingers. */
  roomy?: boolean;
}) {
  const baseId = useId();
  return (
    <nav aria-label={label} className="space-y-5">
      {groups.map((group, index) => {
        const titleId = `${baseId}-${index}`;
        return (
          <div key={group.title ?? 'top'}>
            {group.title && (
              <p
                id={titleId}
                className="mb-1.5 px-3 font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-muted"
              >
                {group.title}
              </p>
            )}
            <ul
              aria-labelledby={group.title ? titleId : undefined}
              className={cn(
                roomy ? 'grid grid-cols-1 gap-1 min-[360px]:grid-cols-2' : '',
              )}
            >
              {group.items.map((item) => (
                <li key={item.id}>
                  <NavRow
                    item={item}
                    active={item.id === activeId}
                    onSelect={onSelect}
                    roomy={roomy}
                  />
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}

function NavRow({
  item,
  active,
  onSelect,
  roomy,
}: {
  item: PortalNavItem;
  active: boolean;
  onSelect: PortalNavSelect;
  roomy: boolean;
}) {
  const Icon = icons[item.icon];
  return (
    <NavLink
      href={item.href}
      aria-current={active ? 'true' : undefined}
      onClick={(event) => onSelect(item.id, event)}
      className={cn(
        'flex items-center justify-between gap-2 rounded-lg border px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma',
        roomy ? 'min-h-12 py-2' : 'min-h-9 py-1.5',
        active
          ? 'border-plasma/25 bg-plasma/10 font-semibold text-plasma'
          : 'border-transparent text-slate-300 hover:bg-white/[0.05] hover:text-silver',
      )}
    >
      <span className="flex min-w-0 items-center gap-3">
        <Icon className="h-[18px] w-[18px] shrink-0" />
        <span className="leading-tight">{item.label}</span>
      </span>
      {item.badge && (
        <span
          className={cn(
            'shrink-0 rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums',
            item.badge.tone === 'new'
              ? 'bg-coral text-void'
              : 'bg-white/[0.08] text-slate-200',
          )}
        >
          {item.badge.text}
          <span className="sr-only"> {item.badge.note}</span>
        </span>
      )}
    </NavLink>
  );
}

/**
 * Phone and tablet navigation: the most used entries in a fixed bottom bar,
 * and Menu, which opens every section. Hidden from `lg` up, where the sidebar
 * is in view.
 */
export function PortalMobileNav({
  groups,
  tabs,
  activeId,
  tabId = activeId,
  onSelect,
  label,
  footer,
}: {
  groups: PortalNavGroup[];
  tabs: PortalNavItem[];
  activeId: string;
  /** The tab to mark, when it is not the section itself. */
  tabId?: string;
  onSelect: PortalNavSelect;
  label: string;
  /** Links out of the page, at the end of the sheet. */
  footer?: ReactNode;
}) {
  const sheet = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  // The page behind stays put while the sheet is open.
  const lock = (on: boolean) => {
    document.documentElement.style.overflow = on ? 'hidden' : '';
  };
  const open = () => {
    lock(true);
    sheet.current?.showModal();
  };
  const close = () => {
    lock(false);
    sheet.current?.close();
  };

  useEffect(() => {
    // Turning a tablet can bring the sidebar in while the sheet is open.
    const wide = window.matchMedia('(min-width: 1024px)');
    const onWide = () => {
      if (wide.matches) sheet.current?.close();
    };
    wide.addEventListener('change', onWide);
    return () => {
      wide.removeEventListener('change', onWide);
      document.documentElement.style.overflow = '';
    };
  }, []);

  const tabClass = (active: boolean) =>
    cn(
      'relative flex min-h-14 w-full flex-col items-center justify-center gap-1 rounded-xl px-0.5 py-1.5 font-mono text-[10px] font-medium uppercase tracking-[0.02em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-plasma',
      active
        ? 'bg-plasma font-semibold text-void'
        : 'text-slate-300 hover:bg-white/[0.06] hover:text-silver',
    );

  return (
    <>
      <nav
        aria-label={label}
        className="fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.08] bg-card/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_rgba(0,0,0,0.45)] backdrop-blur-xl lg:hidden"
      >
        <ul className="mx-auto grid max-w-xl auto-cols-[minmax(0,1fr)] grid-flow-col gap-1 px-2 py-1.5">
          {tabs.map((tab) => {
            const Icon = icons[tab.icon];
            const active = tab.id === tabId;
            return (
              <li key={tab.id}>
                <NavLink
                  href={tab.href}
                  aria-current={active ? 'true' : undefined}
                  onClick={(event) => onSelect(tab.id, event)}
                  className={tabClass(active)}
                >
                  <Icon className="h-[18px] w-[18px]" />
                  <span>{tab.short ?? tab.label}</span>
                  {tab.badge?.tone === 'new' && (
                    <span
                      className={cn(
                        'absolute right-2 top-1 min-w-4 rounded-full px-1 text-center text-[10px] font-bold leading-4',
                        active ? 'bg-void text-plasma' : 'bg-coral text-void',
                      )}
                    >
                      {tab.badge.text}
                      <span className="sr-only"> {tab.badge.note}</span>
                    </span>
                  )}
                </NavLink>
              </li>
            );
          })}
          <li>
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={open}
              className={tabClass(false)}
            >
              <MenuIcon className="h-[18px] w-[18px]" />
              <span>Menu</span>
            </button>
          </li>
        </ul>
      </nav>

      <dialog
        ref={sheet}
        aria-labelledby={titleId}
        onClose={() => lock(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) close();
        }}
        className="mx-auto mb-0 mt-auto max-h-[85dvh] w-full max-w-xl overflow-y-auto overscroll-contain rounded-t-2xl border border-b-0 border-white/15 bg-card p-0 text-silver shadow-[0_-24px_80px_rgba(0,0,0,0.7)] backdrop:bg-black/70"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-white/[0.08] bg-card px-5 py-2.5">
          <h2 id={titleId} className="font-display text-base font-semibold">
            Go to
          </h2>
          <button
            type="button"
            onClick={close}
            aria-label="Close menu"
            className="-mr-2 grid h-11 w-11 place-items-center rounded-lg text-slate-300 transition hover:bg-white/[0.06] hover:text-silver focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma"
          >
            <CloseIcon className="h-5 w-5" />
          </button>
        </div>
        <div className="px-2 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-4">
          <PortalNavList
            groups={groups}
            activeId={activeId}
            onSelect={(id, event) => {
              // First, so the page can scroll to the section.
              close();
              onSelect(id, event);
            }}
            label="All sections"
            roomy
          />
          {footer && (
            <div className="mt-4 grid grid-cols-1 gap-1 border-t border-white/[0.08] pt-3 min-[360px]:grid-cols-2">
              {footer}
            </div>
          )}
        </div>
      </dialog>
    </>
  );
}

/** A link out of the page, under the menu. */
export function PortalExitLink({
  href,
  icon: Icon,
  children,
  admin = false,
}: {
  href: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  children: ReactNode;
  /** Coral marks the way into studio admin. */
  admin?: boolean;
}) {
  return (
    <Link
      href={href}
      className={cn(
        'flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma lg:min-h-9',
        admin
          ? 'text-coral hover:bg-coral/10'
          : 'text-slate-300 hover:bg-white/[0.05] hover:text-silver',
      )}
    >
      <Icon className="h-[18px] w-[18px] shrink-0" />
      <span>{children}</span>
    </Link>
  );
}
