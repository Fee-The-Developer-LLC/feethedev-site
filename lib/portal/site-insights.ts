import 'server-only';

import { getPortalAnalyticsConfig } from '@/lib/db';
import type { PortalProjectRow } from '@/lib/db/types';

import {
  SITE_TAG_PATTERN,
  type ProjectInsight,
  type SiteAnalytics,
  type SiteHealth,
} from './shared';

/**
 * Live facts about each client's website for the client dashboard:
 *
 * - health: one GET of the project's site_url (set by the studio, https only)
 *   with a short timeout. It says whether the site answered, nothing more.
 * - analytics: the last 30 days from Cloudflare Web Analytics, read through
 *   the GraphQL Analytics API with the PORTAL_ANALYTICS_API_TOKEN secret, for
 *   the project's analytics_site_tag.
 *
 * Every lookup fails soft: a slow site or an API error shows as "could not
 * load", never as an error page, and no number is ever estimated.
 */

const HEALTH_TIMEOUT_MS = 5000;
const ANALYTICS_TIMEOUT_MS = 6000;
const ANALYTICS_DAYS = 30;
const GRAPHQL_URL = 'https://api.cloudflare.com/client/v4/graphql';

export async function checkSiteHealth(siteUrl: string): Promise<SiteHealth> {
  const started = Date.now();
  try {
    const url = new URL(siteUrl);
    if (url.protocol !== 'https:')
      return { state: 'down', status: null, ms: null };
    const response = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      cache: 'no-store',
      headers: { 'user-agent': 'FeeTheDeveloper-PortalCheck/1.0' },
      signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS),
    });
    await response.body?.cancel();
    return {
      state: response.status < 400 ? 'up' : 'down',
      status: response.status,
      ms: Date.now() - started,
    };
  } catch {
    return { state: 'down', status: null, ms: null };
  }
}

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

type RumGroup = {
  count?: number;
  sum?: { visits?: number };
  dimensions?: { date?: string; requestPath?: string; refererHost?: string };
};

type RumResponse = {
  data?: {
    viewer?: {
      accounts?: {
        totals?: RumGroup[];
        daily?: RumGroup[];
        pages?: RumGroup[];
        referrers?: RumGroup[];
      }[];
    };
  } | null;
  errors?: { message?: string }[] | null;
};

/**
 * Last 30 days for one Web Analytics site. Returns null when the API answers
 * with an error, so the caller can say "could not load" instead of zero.
 */
export async function loadSiteAnalytics(
  siteTag: string,
  config: { token: string; accountId: string },
): Promise<SiteAnalytics | null> {
  // Both values are validated hex, so they are safe to inline.
  if (!SITE_TAG_PATTERN.test(siteTag)) return null;
  if (!/^[0-9a-f]{32}$/.test(config.accountId)) return null;

  const end = new Date();
  const start = new Date(end.getTime() - (ANALYTICS_DAYS - 1) * 86_400_000);
  const filter = `{ siteTag: "${siteTag}", date_geq: "${isoDay(start)}", date_leq: "${isoDay(end)}" }`;
  const query = `{
  viewer {
    accounts(filter: { accountTag: "${config.accountId}" }) {
      totals: rumPageloadEventsAdaptiveGroups(filter: ${filter}, limit: 1) {
        count
        sum { visits }
      }
      daily: rumPageloadEventsAdaptiveGroups(filter: ${filter}, limit: ${ANALYTICS_DAYS}, orderBy: [date_ASC]) {
        count
        dimensions { date }
      }
      pages: rumPageloadEventsAdaptiveGroups(filter: ${filter}, limit: 5, orderBy: [count_DESC]) {
        count
        dimensions { requestPath }
      }
      referrers: rumPageloadEventsAdaptiveGroups(filter: ${filter}, limit: 6, orderBy: [sum_visits_DESC]) {
        sum { visits }
        dimensions { refererHost }
      }
    }
  }
}`;

  try {
    const response = await fetch(GRAPHQL_URL, {
      method: 'POST',
      cache: 'no-store',
      headers: {
        authorization: `Bearer ${config.token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ query }),
      signal: AbortSignal.timeout(ANALYTICS_TIMEOUT_MS),
    });
    if (!response.ok) {
      console.error('[portal] analytics http', response.status);
      return null;
    }
    const payload = (await response.json()) as RumResponse;
    if (payload.errors && payload.errors.length > 0) {
      console.error(
        '[portal] analytics query',
        payload.errors.map((e) => e.message).join('; '),
      );
      return null;
    }
    const account = payload.data?.viewer?.accounts?.[0];
    if (!account) return null;

    const totals = account.totals?.[0];
    return {
      days: ANALYTICS_DAYS,
      pageViews: totals?.count ?? 0,
      visits: totals?.sum?.visits ?? 0,
      daily: (account.daily ?? [])
        .filter((g) => g.dimensions?.date)
        .map((g) => ({ date: g.dimensions!.date!, views: g.count ?? 0 })),
      topPages: (account.pages ?? [])
        .filter((g) => g.dimensions?.requestPath)
        .map((g) => ({
          path: g.dimensions!.requestPath!,
          views: g.count ?? 0,
        })),
      topReferrers: (account.referrers ?? [])
        .filter((g) => g.dimensions?.refererHost)
        .slice(0, 5)
        .map((g) => ({
          host: g.dimensions!.refererHost!,
          visits: g.sum?.visits ?? 0,
        })),
    };
  } catch (error) {
    console.error('[portal] analytics failed', error);
    return null;
  }
}

/** Health and analytics for each of a client's projects, keyed by project id. */
export async function loadProjectInsights(
  projects: PortalProjectRow[],
): Promise<Record<string, ProjectInsight>> {
  const config = getPortalAnalyticsConfig();

  const entries = await Promise.all(
    projects.map(async (project): Promise<[string, ProjectInsight]> => {
      const siteTag = project.analytics_site_tag ?? null;
      const [health, analytics] = await Promise.all([
        project.site_url ? checkSiteHealth(project.site_url) : null,
        siteTag && config ? loadSiteAnalytics(siteTag, config) : null,
      ]);
      const analyticsState: ProjectInsight['analyticsState'] =
        !siteTag || !config
          ? 'not_connected'
          : analytics
            ? 'ok'
            : 'unavailable';
      return [project.id, { health, analytics, analyticsState }];
    }),
  );

  return Object.fromEntries(entries);
}
