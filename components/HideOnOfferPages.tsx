'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

/**
 * Offer and checkout pages carry their own one-button header, and the client
 * dashboard owns its full-height console shell (docked left sidebar + portal
 * top bar), so the public marketing header steps aside on those routes.
 */
export function HideOnOfferPages({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? '';
  const hideHeader =
    /^\/(services|checkout)\/[^/]+/.test(pathname) || pathname === '/dashboard';
  return hideHeader ? null : children;
}

/**
 * The client dashboard renders a dedicated product console shell, so the
 * public marketing footer steps aside on `/dashboard`.
 */
export function HideOnClientPortal({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? '';
  return pathname === '/dashboard' ? null : children;
}
