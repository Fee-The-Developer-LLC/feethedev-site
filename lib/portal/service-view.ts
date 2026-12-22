import 'server-only';

import { getAsset } from '@/lib/asset-library';
import type { PortalClientServiceRow, PortalProjectRow } from '@/lib/db/types';
import {
  ASSIGNABLE_LINES,
  MCP_SERVICES,
  MCP_SERVICE_NAME,
  buildServiceCards,
  suggestServices,
  type FactsFor,
  type ServiceCard,
  type Suggestion,
} from '@/lib/portal/services';
import type { DashboardPlan } from '@/lib/portal/billing-deps';
import { ELITE_KEY, type UpkeepView } from '@/lib/portal/plans';
import { getService, services, serviceCategories } from '@/lib/services';

/** Published facts from the service pages, which only list active items. */
const factsFor: FactsFor = (key) => {
  const service = getService(key);
  return (
    service && {
      name: service.name,
      line: service.category,
      description: service.summary,
      includes: service.includes,
      price: service.price,
      upkeep: service.requiredNote,
      href: service.href,
    }
  );
};

export type ServicesView = {
  cards: ServiceCard[];
  suggestions: Suggestion[];
  /** The Premium line for a plugin's card, by card id. */
  upkeep: Record<string, UpkeepView>;
};

const withImage = <T extends { art: string }>(item: T): T => ({
  ...item,
  art: getAsset(item.art).src,
});

/**
 * Pass null for anything that could not be read; see lib/portal/services.ts.
 * `paid` comes from loadDashboardPlan, and is null while plans are not shown.
 */
export function servicesView(
  rows: PortalClientServiceRow[] | null,
  projects: PortalProjectRow[] | null,
  paid: {
    plan: Pick<DashboardPlan, 'view' | 'upkeep'>;
    paidRows: PortalClientServiceRow[];
  } | null = null,
): ServicesView {
  const all = rows && [...rows, ...(paid?.paidRows ?? [])];
  // While plans show, Elite is bought from the plan panel, which knows the
  // account and what it has. With no offer there, it is not suggested either.
  const eliteOffered = paid?.plan.view?.offers.some(
    (offer) => offer.plan === 'Elite',
  );
  return {
    cards: buildServiceCards(all, projects, factsFor).map(withImage),
    suggestions: suggestServices(all, projects, factsFor)
      .filter((item) => !paid || item.key !== ELITE_KEY || eliteOffered)
      .map((item) =>
        withImage(
          paid && item.key === ELITE_KEY ? { ...item, href: '#plan' } : item,
        ),
      ),
    upkeep: paid?.plan.upkeep ?? {},
  };
}

/** The admin "Service" menu. */
export const assignableGroups: {
  name: string;
  options: { key: string; label: string }[];
}[] = [
  {
    name: 'Company MCP servers',
    options: MCP_SERVICES.map(({ key, label }) => ({ key, label })),
  },
  ...ASSIGNABLE_LINES.map((line) => ({
    name: serviceCategories.find((entry) => entry.id === line)?.name ?? line,
    options: services
      .filter((service) => service.category === line)
      .map((service) => ({ key: service.slug, label: service.name })),
  })),
];

/** The name saved with a new service, or null when it cannot be assigned. */
export function assignableName(key: string): string | null {
  if (MCP_SERVICES.some((service) => service.key === key)) {
    return MCP_SERVICE_NAME;
  }
  const service = getService(key);
  return service && ASSIGNABLE_LINES.includes(service.category)
    ? service.name
    : null;
}
