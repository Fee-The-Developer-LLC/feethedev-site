'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

/** Pages with their own full-height shell: a docked sidebar and a top bar. */
const PORTAL_PAGES = new Set([
  '/dashboard',
  '/dashboard/admin',
  '/dashboard/admin/inbox',
]);

/**
 * Offer and checkout pages carry their own one-button header, and the client
 * dashboard and studio admin own their shells, so the public marketing header
 * steps aside on those routes.
 */
export function HideOnOfferPages({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? '';
  const hideHeader =
    /^\/(services|checkout)\/[^/]+/.test(pathname) ||
    PORTAL_PAGES.has(pathname);
  return hideHeader ? null : children;
}

/** The public marketing footer steps aside on the same portal pages. */
export function HideOnClientPortal({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? '';
  return PORTAL_PAGES.has(pathname) ? null : children;
}
