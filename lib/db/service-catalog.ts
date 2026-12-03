import 'server-only';

import { getDb } from './index';
import type { ServiceCatalogRow } from './types';

/**
 * Reads the published service catalog.
 *
 * `service_catalog` lives in Cloudflare D1 (migrations/) and is only reachable
 * from the Worker through the DB binding.
 */

export type ServiceCatalogEntry = {
  slug: string;
  name: string;
  category: ServiceCatalogRow['category'];
  billingInterval: ServiceCatalogRow['billing_interval'];
  /** Formatted for display, e.g. `$200`, `$60/year` or `Starting at $5,500`. */
  priceLabel: string;
  amountCents: number;
  scopeNote: string;
  sortOrder: number;
};

const usd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});

function toEntry(row: ServiceCatalogRow): ServiceCatalogEntry {
  const amount = usd.format(row.amount_cents / 100);
  const suffix =
    row.billing_interval === 'month'
      ? '/month'
      : row.billing_interval === 'year'
        ? '/year'
        : '';
  const prefix =
    row.price_qualifier === 'Flat' ? '' : `${row.price_qualifier} `;

  return {
    slug: row.slug,
    name: row.name,
    category: row.category,
    billingInterval: row.billing_interval,
    priceLabel: `${prefix}${amount}${suffix}`,
    amountCents: row.amount_cents,
    scopeNote: row.scope_note,
    sortOrder: row.sort_order,
  };
}

/**
 * Returns the active catalog in display order, or an empty array when D1 is
 * unbound or the query fails. Callers keep their static fallback so a
 * database outage never takes a page down.
 */
export async function getServiceCatalog(): Promise<ServiceCatalogEntry[]> {
  const db = getDb();
  if (!db) return [];

  try {
    const { results } = await db
      .prepare(
        'select * from service_catalog where active = 1 order by sort_order asc',
      )
      .all<Omit<ServiceCatalogRow, 'active'> & { active: number }>();
    return results.map((row) => toEntry({ ...row, active: row.active === 1 }));
  } catch (error) {
    console.error('[d1] service_catalog read failed:', error);
    return [];
  }
}
