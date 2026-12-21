import 'server-only';

import { getAsset } from '@/lib/asset-library';
import type {
  PortalClientServiceRow,
  PortalProjectRow,
} from '@/lib/db/types';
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

export type ServicesView = { cards: ServiceCard[]; suggestions: Suggestion[] };

const withImage = <T extends { art: string }>(item: T): T => ({
  ...item,
  art: getAsset(item.art).src,
});

/**
 * Pass null for anything that could not be read. The automatic cards still
 * show, but nothing is offered: the client may already have it.
 */
export function servicesView(
  rows: PortalClientServiceRow[] | null,
  projects: PortalProjectRow[] | null,
): ServicesView {
  return {
    cards: buildServiceCards(rows ?? [], projects ?? [], factsFor).map(
      withImage,
    ),
    suggestions:
      rows && projects
        ? suggestServices(rows, projects, factsFor).map(withImage)
        : [],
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
