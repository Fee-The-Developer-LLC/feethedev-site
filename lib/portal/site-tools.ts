/**
 * Rules for the tools King Fee turns on for a client's own website.
 *
 * The studio dashboard keeps the list. Each save signs it and sends it to the
 * site, and the site answers with every tool it has and where each stands. The
 * site says what tools exist, so nothing about one client's site is written
 * here: a site built with other tools shows other boxes to tick.
 *
 * Pure: rows and text in, plain objects out. Keep this file free of runtime
 * imports: scripts/portal-site-tools.test.mjs loads it in Node.
 */

/** The version of the format both ends read. A site refuses any other. */
export const SITE_SYNC_CONTRACT = 1;

/** Where a site takes the signed list. */
export const SITE_SYNC_PATH = '/api/ftd/sync';

export const SITE_TOOL_LIMITS = {
  origin: 200,
  planLabel: 40,
  /** The most tools one site may report. */
  tools: 100,
  name: 80,
  group: 60,
  about: 300,
  needs: 200,
  error: 300,
  /** Seconds before a site may ask for its list again. */
  resendAfter: 60,
} as const;

const TOOL_KEY = /^[a-z0-9-]{1,40}$/;

export type PortalClientSiteRow = {
  client_id: string;
  /** https://the-site, no path. The signed list is only ever sent here. */
  origin: string;
  /** JSON array of the tool keys the studio turned on. */
  tools_on: string;
  /** The list's number. Goes up on every send, so a site can refuse an older one. */
  seq: number;
  /** JSON: what the site last answered (see SiteReport). */
  report: string | null;
  reported_at: string | null;
  /** When a list was last sent, delivered or not. */
  sent_at: string | null;
  /** Why the last send failed. Null after one that was delivered. */
  send_error: string | null;
  created_at: string;
  updated_at: string;
};

type Parsed<T> = { ok: true; value: T } | { ok: false; message: string };
const refuse = (message: string): Parsed<never> => ({ ok: false, message });

/**
 * A client site's address: https, a real host, and nothing after it. Returns
 * the origin, such as https://example.com.
 */
export function parseSiteOrigin(raw: string): Parsed<string> {
  const value = raw.trim();
  if (!value) return refuse('Add the site address.');
  if (value.length > SITE_TOOL_LIMITS.origin) {
    return refuse('That address is too long.');
  }
  if (!/^https:\/\//i.test(value)) {
    return refuse('The address has to start with https://.');
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return refuse('That is not a web address.');
  }
  if (url.protocol !== 'https:' || !url.hostname.includes('.')) {
    return refuse('That is not a web address.');
  }
  if (url.username || url.password) {
    return refuse('Take the sign-in name and password out of the address.');
  }
  if (url.port) return refuse('Leave the port out of the address.');
  if (url.pathname !== '/' || url.search || url.hash) {
    return refuse(
      'Use the site address alone, such as https://example.com, with no page after it.',
    );
  }
  return { ok: true, value: url.origin };
}

export type SiteTool = {
  key: string;
  name: string;
  group: string;
  about: string;
  /** Always on, whatever the studio sends. Google Workspace is one. */
  baseline: boolean;
  /** On at the site when it answered. */
  on: boolean;
  /** The site has every setting the tool needs. */
  ready: boolean;
  /** The settings it still needs, by name. Never a value. */
  needs: string | null;
};

export type SiteReport = {
  site: string;
  template: string | null;
  version: string | null;
  /** The number of the list the site holds. 0 before it has taken one. */
  seq: number;
  tools: SiteTool[];
  /** Keys the studio sent that the site does not have. */
  unknown: string[];
};

const str = (value: unknown, max: number): string | null =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null;

/**
 * What a site answered, checked before any of it is stored or shown. A tool
 * with a missing or badly shaped key is dropped; text is cut to its limit.
 */
export function parseSiteReport(
  raw: unknown,
  origin: string,
): Parsed<SiteReport> {
  if (!raw || typeof raw !== 'object') {
    return refuse('The site answered with something that is not a report.');
  }
  const body = raw as Record<string, unknown>;
  if (body.contract !== SITE_SYNC_CONTRACT) {
    return refuse('The site reads a different version of the list.');
  }
  if (body.site !== origin) {
    return refuse('The answer came from a different site.');
  }
  if (!Array.isArray(body.tools)) {
    return refuse('The site did not say what tools it has.');
  }
  const seen = new Set<string>();
  const tools: SiteTool[] = [];
  for (const item of body.tools.slice(0, SITE_TOOL_LIMITS.tools)) {
    if (!item || typeof item !== 'object') continue;
    const tool = item as Record<string, unknown>;
    const key = typeof tool.key === 'string' ? tool.key : '';
    if (!TOOL_KEY.test(key) || seen.has(key)) continue;
    seen.add(key);
    tools.push({
      key,
      name: str(tool.name, SITE_TOOL_LIMITS.name) ?? key,
      group: str(tool.group, SITE_TOOL_LIMITS.group) ?? 'Other',
      about: str(tool.about, SITE_TOOL_LIMITS.about) ?? '',
      baseline: tool.baseline === true,
      on: tool.on === true,
      ready: tool.ready === true,
      needs: str(tool.needs, SITE_TOOL_LIMITS.needs),
    });
  }
  return {
    ok: true,
    value: {
      site: origin,
      template: str(body.template, 60),
      version: str(body.version, 40),
      seq: Number.isSafeInteger(body.seq) ? (body.seq as number) : 0,
      tools,
      unknown: Array.isArray(body.unknown)
        ? body.unknown
            .filter((k): k is string => typeof k === 'string')
            .filter((k) => TOOL_KEY.test(k))
            .slice(0, SITE_TOOL_LIMITS.tools)
        : [],
    },
  };
}

/** A stored report, or null when there is none or it no longer reads. */
export function storedReport(
  row: Pick<PortalClientSiteRow, 'origin' | 'report'>,
): SiteReport | null {
  if (!row.report) return null;
  try {
    const parsed = parseSiteReport(
      { contract: SITE_SYNC_CONTRACT, ...JSON.parse(row.report) },
      row.origin,
    );
    return parsed.ok ? parsed.value : null;
  } catch {
    return null;
  }
}

/** The tool keys a row has on. Anything unreadable counts as none. */
export function toolsOn(row: Pick<PortalClientSiteRow, 'tools_on'>): string[] {
  try {
    const list: unknown = JSON.parse(row.tools_on);
    return Array.isArray(list)
      ? list.filter((k): k is string => typeof k === 'string')
      : [];
  } catch {
    return [];
  }
}

/**
 * The list to keep from what was ticked: only tools the site has, and never a
 * baseline one, since those are on already. Sorted, with no repeats.
 */
export function chooseTools(report: SiteReport, ticked: string[]): string[] {
  const addOns = new Set(
    report.tools.filter((tool) => !tool.baseline).map((tool) => tool.key),
  );
  return [...new Set(ticked)].filter((key) => addOns.has(key)).sort();
}

/** Every add-on the site has: the list for a client with all of them. */
export const everyTool = (report: SiteReport): string[] =>
  chooseTools(
    report,
    report.tools.map((tool) => tool.key),
  );

/**
 * The text that is signed and sent. `tools: null` only asks the site what it
 * has and changes nothing there.
 */
export function manifestBody(input: {
  origin: string;
  seq: number;
  plan: string | null;
  tools: string[] | null;
}): string {
  const plan = input.plan?.trim().slice(0, SITE_TOOL_LIMITS.planLabel) || null;
  return JSON.stringify({
    contract: SITE_SYNC_CONTRACT,
    site: input.origin,
    seq: input.seq,
    plan,
    tools: input.tools,
  });
}

const fromBase64 = (text: string): ArrayBuffer => {
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/').trim());
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return buffer;
};

const toBase64Url = (data: ArrayBuffer): string => {
  let binary = '';
  for (const byte of new Uint8Array(data)) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
};

/**
 * The `x-ftd-signature` header for a body: the time it was signed and an
 * Ed25519 signature over "<time>.<body>". `privateKey` is the PKCS #8 key in
 * base64. A site checks it with the matching public key, so a site holds no
 * secret, and a list signed for one site is refused by every other because the
 * body names the site.
 */
export async function signatureHeader(
  body: string,
  privateKey: string,
  now: number,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    'pkcs8',
    fromBase64(privateKey),
    { name: 'Ed25519' },
    false,
    ['sign'],
  );
  const t = Math.floor(now / 1000);
  const signature = await crypto.subtle.sign(
    'Ed25519',
    key,
    new TextEncoder().encode(`${t}.${body}`),
  );
  return `t=${t},v1=${toBase64Url(signature)}`;
}

export type SiteToolLine = SiteTool & {
  /** Ticked in the studio's list. Baseline tools always count as ticked. */
  ticked: boolean;
  /** What the studio's list says and what the site says agree. */
  inStep: boolean;
};

export type SiteToolsView = {
  groups: { label: string; items: SiteToolLine[] }[];
  /** Add-ons the studio has on, of all the add-ons the site has. */
  onCount: number;
  addOnCount: number;
  /** On at the site but still missing a setting there. */
  waiting: number;
  /** The site holds the list the studio last sent. */
  delivered: boolean;
};

/** One site's tools for the admin page, under the site's own group names. */
export function siteToolsView(
  row: PortalClientSiteRow,
  report: SiteReport,
): SiteToolsView {
  const on = new Set(toolsOn(row));
  const lines: SiteToolLine[] = report.tools.map((tool) => {
    const ticked = tool.baseline || on.has(tool.key);
    return { ...tool, ticked, inStep: ticked === tool.on };
  });
  const groups: SiteToolsView['groups'] = [];
  for (const line of lines) {
    const group = groups.find((item) => item.label === line.group);
    if (group) group.items.push(line);
    else groups.push({ label: line.group, items: [line] });
  }
  const addOns = lines.filter((line) => !line.baseline);
  return {
    groups,
    onCount: addOns.filter((line) => line.ticked).length,
    addOnCount: addOns.length,
    waiting: lines.filter((line) => line.on && !line.ready).length,
    delivered:
      !row.send_error &&
      row.seq > 0 &&
      report.seq === row.seq &&
      lines.every((line) => line.inStep),
  };
}

/** Whether enough time has passed for a site to be sent its list again. */
export function maySendAgain(sentAt: string | null, now: number): boolean {
  if (!sentAt) return true;
  const last = Date.parse(sentAt);
  return (
    Number.isNaN(last) || now - last >= SITE_TOOL_LIMITS.resendAfter * 1000
  );
}
