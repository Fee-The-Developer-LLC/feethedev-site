/**
 * Rules for the site editor: what a client may change in their website's
 * repository from the dashboard, and how a change is described.
 *
 * A client may change two things only:
 *   1. the value of a color that is already in the first `:root` block of one
 *      stylesheet, and
 *   2. a picture that is already in one folder, replaced by a picture of the
 *      same type.
 * Nothing is added, renamed or removed, and no other file is touched. Anything
 * else is sent to the studio as a message.
 *
 * Pure: text and bytes in, plain objects out. The steps that talk to GitHub
 * and the database are in lib/portal/site-drafts.ts.
 */

export const SITE_EDITOR_LIMITS = {
  /** The stylesheet is refused past this size. */
  cssBytes: 400_000,
  /** Colors shown in the editor. */
  colors: 60,
  /** Pictures listed in the editor. */
  listedImages: 60,
  /** Pictures replaced in one change. */
  images: 4,
  /** 2 MB for one picture. */
  imageBytes: 2 * 1024 * 1024,
  note: 200,
  /** The stored description of one change, as JSON text. */
  summary: 12_000,
} as const;

/** AI apps with steps in components/portal/ConnectPanel.tsx, in its order. */
export const AI_APPS = [
  { id: 'claude', label: 'Claude' },
  { id: 'chatgpt', label: 'ChatGPT' },
  { id: 'gemini', label: 'Gemini' },
  { id: 'grok', label: 'Grok' },
  { id: 'muse', label: 'Muse' },
] as const;
export type AiAppId = (typeof AI_APPS)[number]['id'];

export const isAiApp = (value: string): value is AiAppId =>
  AI_APPS.some((app) => app.id === value);

export type PublishMode = 'client' | 'studio';

// --- Colors -----------------------------------------------------------------

export type SiteColor = {
  /** The custom property without its dashes: "navy-deep" for --navy-deep. */
  name: string;
  /** As written in the file: #RGB or #RRGGBB, either case. */
  value: string;
};

const HEX6 = /^#[0-9a-f]{6}$/i;

/** #abc to #AABBCC, and any six-digit color to upper case. */
export function fullHex(value: string): string {
  const hex = value.trim();
  if (/^#[0-9a-f]{3}$/i.test(hex)) {
    return `#${[...hex.slice(1)].map((c) => c + c).join('')}`.toUpperCase();
  }
  return hex.toUpperCase();
}

/** "navy-deep" to "Navy deep", for people who never see the stylesheet. */
export function colorLabel(name: string): string {
  const words = name.replace(/[-_]+/g, ' ').trim();
  return words ? words[0].toUpperCase() + words.slice(1) : name;
}

/**
 * Comments and quoted strings blanked out, with every offset kept. A comment
 * or a string that never closes runs to the end of the file or of its line, as
 * a browser reads it; matching it in one go also keeps this linear on a
 * stylesheet made of nothing but quote marks.
 */
function blanked(css: string): string {
  return css.replace(
    /\/\*[\s\S]*?(?:\*\/|$)|"(?:[^"\\\n]|\\[\s\S])*"?|'(?:[^'\\\n]|\\[\s\S])*'?/g,
    (match) => ' '.repeat(match.length),
  );
}

type ColorSpot = { name: string; start: number; end: number };

/**
 * Where the site's own `:root` block opens: the first rule at the top level
 * whose whole selector is `:root`, or -1. A `:root` inside a media query, or
 * sharing its rule with another selector (`html, :root`, `.dark :root`), is
 * some other set of colors and is passed over.
 */
function rootOpens(plain: string): number {
  let depth = 0;
  let scanned = 0;
  for (const match of plain.matchAll(/:root\s*\{/g)) {
    const at = match.index ?? 0;
    for (; scanned < at; scanned += 1) {
      if (plain[scanned] === '{') depth += 1;
      else if (plain[scanned] === '}') depth = Math.max(0, depth - 1);
    }
    if (depth !== 0) continue;
    let before = at - 1;
    while (before >= 0 && /\s/.test(plain[before])) before -= 1;
    if (before < 0 || plain[before] === '}' || plain[before] === ';') {
      return at + match[0].length;
    }
  }
  return -1;
}

/** Where each color value sits in the site's `:root` block. */
function colorSpots(css: string): ColorSpot[] {
  const plain = blanked(css);
  const open = rootOpens(plain);
  if (open < 0) return [];
  // The block's own declarations only. What sits inside a nested rule (a
  // media query, a `&.dark` rule) is blanked, braces kept, so a color in there
  // is never offered and never rewritten along with the top-level one.
  const own: string[] = [];
  let depth = 1;
  for (let at = open; at < plain.length; at += 1) {
    const char = plain[at];
    if (char === '}') {
      depth -= 1;
      if (depth === 0) break;
      own.push(char);
    } else if (char === '{') {
      depth += 1;
      own.push(char);
    } else {
      own.push(depth > 1 ? ' ' : char);
    }
  }
  const block = own.join('');

  const spots: ColorSpot[] = [];
  const declaration =
    /(?:^|[^\w-])--([A-Za-z0-9_-]+)\s*:\s*(#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3})(?=\s*(?:;|$))/g;
  for (const match of block.matchAll(declaration)) {
    const end = open + (match.index ?? 0) + match[0].length;
    spots.push({ name: match[1], start: end - match[2].length, end });
  }
  return spots;
}

/**
 * The colors a client may change: custom properties in the site's `:root`
 * block (the first one at the top level) whose whole value is one hex color.
 * Fonts, sizes and colors written any other way are left out, so they cannot
 * be changed here.
 */
export function readColors(css: string): SiteColor[] {
  const seen = new Map<string, string>();
  for (const spot of colorSpots(css)) {
    // A name written twice keeps the later value, as a browser would.
    seen.set(spot.name, css.slice(spot.start, spot.end));
  }
  return [...seen]
    .slice(0, SITE_EDITOR_LIMITS.colors)
    .map(([name, value]) => ({ name, value }));
}

export type ColorChange = { name: string; from: string; to: string };

export type Parsed<T> = { ok: true; value: T } | { ok: false; message: string };

const bad = (message: string): { ok: false; message: string } => ({
  ok: false,
  message,
});

/**
 * The stylesheet with the given colors changed and every other byte as it was.
 * Each change names the value the client saw (`from`); a color that is no
 * longer that value was changed by someone else, and the change is refused
 * instead of overwriting it.
 */
export function applyColors(
  css: string,
  changes: readonly ColorChange[],
): Parsed<{ css: string; changed: ColorChange[] }> {
  const spots = colorSpots(css);
  const current = new Map(readColors(css).map((c) => [c.name, c.value]));
  const changed: ColorChange[] = [];
  const edits: { start: number; end: number; text: string }[] = [];
  const names = new Set<string>();

  for (const change of changes) {
    if (names.has(change.name)) return bad('A color was listed twice.');
    names.add(change.name);
    const now = current.get(change.name);
    if (now === undefined) {
      return bad('That color is not one of your site colors.');
    }
    if (!HEX6.test(change.to)) {
      return bad(
        `${colorLabel(change.name)} needs a color like #1A4262: a # and six letters or numbers.`,
      );
    }
    if (fullHex(now) !== fullHex(change.from)) {
      return bad(
        'Your site colors changed since you opened the editor. Open it again.',
      );
    }
    const to = fullHex(change.to);
    if (to === fullHex(now)) continue;
    changed.push({ name: change.name, from: fullHex(now), to });
    for (const spot of spots) {
      if (spot.name === change.name) {
        edits.push({ start: spot.start, end: spot.end, text: to });
      }
    }
  }

  let next = css;
  for (const edit of edits.sort((a, b) => b.start - a.start)) {
    next = next.slice(0, edit.start) + edit.text + next.slice(edit.end);
  }
  if (!onlyColorsChanged(css, next)) {
    return bad('That change could not be made safely. Send a message instead.');
  }
  return { ok: true, value: { css: next, changed } };
}

/** True when two stylesheets differ in nothing but their `:root` colors. */
export function onlyColorsChanged(before: string, after: string): boolean {
  const mask = (css: string) => {
    let masked = css;
    for (const spot of colorSpots(css).sort((a, b) => b.start - a.start)) {
      masked = `${masked.slice(0, spot.start)}#${masked.slice(spot.end)}`;
    }
    return masked;
  };
  return (
    mask(before) === mask(after) &&
    colorSpots(before).length === colorSpots(after).length
  );
}

/** The colors a browser form sent: [{ name, from, to }], as JSON text. */
export function parseColorChanges(raw: unknown): Parsed<ColorChange[]> {
  if (raw === null || raw === '') return { ok: true, value: [] };
  if (typeof raw !== 'string' || raw.length > 20_000) {
    return bad('Refresh the page and try again.');
  }
  let list: unknown;
  try {
    list = JSON.parse(raw);
  } catch {
    return bad('Refresh the page and try again.');
  }
  if (!Array.isArray(list) || list.length > SITE_EDITOR_LIMITS.colors) {
    return bad('Refresh the page and try again.');
  }
  const changes: ColorChange[] = [];
  for (const item of list) {
    const { name, from, to } = (item ?? {}) as Record<string, unknown>;
    if (
      typeof name !== 'string' ||
      typeof from !== 'string' ||
      typeof to !== 'string' ||
      !/^[A-Za-z0-9_-]{1,60}$/.test(name)
    ) {
      return bad('Refresh the page and try again.');
    }
    changes.push({ name, from: from.trim(), to: to.trim() });
  }
  return { ok: true, value: changes };
}

// --- Pictures ---------------------------------------------------------------

export type ImageKind = 'png' | 'jpeg' | 'webp';

const IMAGE_EXTENSIONS: Record<string, ImageKind> = {
  png: 'png',
  jpg: 'jpeg',
  jpeg: 'jpeg',
  webp: 'webp',
};

export const IMAGE_KIND_LABELS: Record<ImageKind, string> = {
  png: 'PNG',
  jpeg: 'JPEG',
  webp: 'WebP',
};

/** What a file input may offer for a picture of this kind. */
export const IMAGE_ACCEPT: Record<ImageKind, string> = {
  png: 'image/png,.png',
  jpeg: 'image/jpeg,.jpg,.jpeg',
  webp: 'image/webp,.webp',
};

/**
 * The kind of a picture a client may replace, from its file name, or null.
 * SVG and every other type are left out: an SVG can carry script, so a logo
 * in SVG is changed by the studio.
 */
export function imageKindOf(name: string): ImageKind | null {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(name) || name.includes('..')) {
    return null;
  }
  const extension = name.split('.').pop()?.toLowerCase() ?? '';
  return Object.hasOwn(IMAGE_EXTENSIONS, extension) && name.includes('.')
    ? IMAGE_EXTENSIONS[extension]
    : null;
}

/** The kind of picture these bytes are, read from their first bytes. */
export function sniffImage(bytes: Uint8Array): ImageKind | null {
  const starts = (signature: number[], at = 0) =>
    signature.every((byte, index) => bytes[at + index] === byte);
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  if (starts([0xff, 0xd8, 0xff])) return 'jpeg';
  if (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)) {
    return 'webp';
  }
  return null;
}

const megabytes = (bytes: number) => `${Math.round(bytes / (1024 * 1024))} MB`;

/** Why a new picture cannot replace `name`, or null when it can. */
export function imageProblem(name: string, bytes: Uint8Array): string | null {
  const kind = imageKindOf(name);
  if (!kind) return `${name} cannot be replaced here.`;
  if (bytes.length < 1) return `The new picture for ${name} is empty.`;
  if (bytes.length > SITE_EDITOR_LIMITS.imageBytes) {
    return `The new picture for ${name} is over ${megabytes(SITE_EDITOR_LIMITS.imageBytes)}.`;
  }
  if (sniffImage(bytes) !== kind) {
    return `${name} is a ${IMAGE_KIND_LABELS[kind]} picture, so the new one has to be ${IMAGE_KIND_LABELS[kind]} too.`;
  }
  return null;
}

// --- Where a site lives -----------------------------------------------------

const SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

function repoPath(text: string, max: number): string | null {
  const path = text.trim();
  if (!path || path.length > max) return null;
  const segments = path.split('/');
  return segments.every((part) => SEGMENT.test(part) && !part.includes('..'))
    ? path
    : null;
}

export type SiteSettings = {
  repo: string;
  branch: string;
  colorsPath: string;
  imagesPath: string;
  siteUrl: string;
  imagesWebPath: string;
  publishMode: PublishMode;
  autoDeploy: boolean;
};

/** The admin form for one client's site, checked. */
export function parseSiteSettings(input: {
  repo: string;
  branch: string;
  colorsPath: string;
  imagesPath: string;
  siteUrl: string;
  imagesWebPath: string;
  publishMode: string;
  autoDeploy: boolean;
}): Parsed<SiteSettings> {
  const repo = input.repo
    .trim()
    .replace(/^https:\/\/github\.com\//i, '')
    .replace(/\/+$/, '')
    .replace(/\.git$/i, '')
    .replace(/\/+$/, '');
  if (
    !/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/.test(repo) ||
    repo.includes('..') ||
    /\/\.*$/.test(repo)
  ) {
    return bad('Enter the repository as owner/name.');
  }

  const branch = repoPath(input.branch, 100);
  if (!branch || branch.endsWith('.lock')) {
    return bad('Enter the branch the site is published from, such as main.');
  }
  if (branch === 'portal' || branch.startsWith('portal/')) {
    return bad('Branches under portal/ are drafts. Pick the published branch.');
  }

  const colorsPath = repoPath(input.colorsPath, 200);
  if (!colorsPath || !colorsPath.toLowerCase().endsWith('.css')) {
    return bad(
      'Enter the stylesheet that holds the colors, such as public/styles.css.',
    );
  }
  const imagesPath = repoPath(input.imagesPath, 200);
  if (!imagesPath) {
    return bad(
      'Enter the folder that holds the pictures, such as public/images.',
    );
  }
  if (`${colorsPath}/`.startsWith(`${imagesPath}/`)) {
    return bad('The stylesheet cannot be inside the pictures folder.');
  }

  let siteUrl: string;
  try {
    const url = new URL(input.siteUrl.trim());
    if (url.protocol !== 'https:' || url.username || url.password) {
      throw new Error('not https');
    }
    siteUrl = url.origin;
  } catch {
    return bad('Enter the site address, starting with https://');
  }

  const web = input.imagesWebPath.trim().replace(/\/+$/, '');
  if (!web.startsWith('/') || !repoPath(web.slice(1), 199)) {
    return bad('Enter where the pictures show on the site, such as /images.');
  }

  if (input.publishMode !== 'client' && input.publishMode !== 'studio') {
    return bad('Pick who publishes.');
  }

  return {
    ok: true,
    value: {
      repo,
      branch,
      colorsPath,
      imagesPath,
      siteUrl,
      imagesWebPath: web,
      publishMode: input.publishMode,
      autoDeploy: input.autoDeploy,
    },
  };
}

// --- A change, described ----------------------------------------------------

export type ChangeSummary = {
  colors: ColorChange[];
  images: { name: string; bytes: number }[];
  note: string | null;
};

const kilobytes = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** One plain line per color and picture changed. */
export function summaryLines(summary: ChangeSummary): string[] {
  return [
    ...summary.colors.map(
      (color) => `${colorLabel(color.name)}: ${color.from} to ${color.to}`,
    ),
    ...summary.images.map(
      (image) => `New picture: ${image.name} (${kilobytes(image.bytes)})`,
    ),
  ];
}

/** "2 colors and 1 picture", for a title. */
export function summaryCount(summary: ChangeSummary): string {
  const count = (total: number, one: string) =>
    total ? `${total} ${one}${total === 1 ? '' : 's'}` : '';
  return [
    count(summary.colors.length, 'color'),
    count(summary.images.length, 'picture'),
  ]
    .filter(Boolean)
    .join(' and ');
}

/** A stored summary, or null when it cannot be read. */
export function parseSummary(json: string): ChangeSummary | null {
  try {
    const value = JSON.parse(json) as Partial<ChangeSummary> | null;
    if (
      !value ||
      !Array.isArray(value.colors) ||
      !Array.isArray(value.images)
    ) {
      return null;
    }
    return {
      colors: value.colors.filter(
        (c) =>
          typeof c?.name === 'string' &&
          typeof c.from === 'string' &&
          typeof c.to === 'string',
      ),
      images: value.images.filter(
        (i) => typeof i?.name === 'string' && typeof i.bytes === 'number',
      ),
      note: typeof value.note === 'string' ? value.note : null,
    };
  } catch {
    return null;
  }
}

/** The draft's branch. The id is made by the server. */
export const draftRef = (changeId: string) => `portal/${changeId}`;

/**
 * The text of the pull request. It names no person and carries nothing a
 * client typed: GitHub reads a pull request as Markdown, where a note saying
 * "fixes #1" would close an issue and an @name would notify someone. The note
 * stays in the dashboard, where the client and the studio read it.
 */
export function pullText(summary: ChangeSummary): {
  title: string;
  body: string;
  commit: string;
} {
  const title = `Site editor: ${summaryCount(summary)}`;
  const body = [
    'Made in the client dashboard site editor.',
    '',
    ...summary.colors.map(
      (color) =>
        `- ${colorLabel(color.name)}: \`${color.from}\` to \`${color.to}\``,
    ),
    ...summary.images.map(
      (image) => `- New picture: \`${image.name}\` (${kilobytes(image.bytes)})`,
    ),
    '',
    'Only color values in the site stylesheet and existing pictures can change here.',
  ].join('\n');
  return { title, body, commit: title };
}

// --- Before a draft is published --------------------------------------------

export type PullState = {
  state: string;
  merged: boolean;
  headRef: string;
  headSha: string;
  /** owner/name of the repository the branch is in. */
  headRepo: string | null;
  baseRef: string;
};

/**
 * Why a pull request must not be merged from the dashboard, or null when it
 * may. It has to be the one commit this server made, still open, into the
 * site's branch, touching nothing but the stylesheet and existing pictures.
 */
export function pullProblem(input: {
  pull: PullState;
  files: { filename: string; status: string }[];
  change: { repo: string; branch: string; head_ref: string; head_sha: string };
  site: {
    repo: string;
    branch: string;
    colors_path: string;
    images_path: string;
  };
}): string | null {
  const { pull, files, change, site } = input;
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  if (!same(site.repo, change.repo) || site.branch !== change.branch) {
    return 'the site settings changed after the draft was saved';
  }
  if (pull.state !== 'open' || pull.merged)
    return 'the pull request is not open';
  if (!pull.headRepo || !same(pull.headRepo, change.repo)) {
    return 'the branch is in another repository';
  }
  if (pull.headRef !== change.head_ref) return 'the branch is not the draft';
  if (pull.headSha !== change.head_sha) {
    return 'the branch has a commit this server did not make';
  }
  if (pull.baseRef !== change.branch)
    return 'the pull request targets another branch';
  if (files.length < 1 || files.length > SITE_EDITOR_LIMITS.images + 1) {
    return 'the number of files changed is out of range';
  }
  for (const file of files) {
    if (file.status !== 'modified') return `${file.filename} is ${file.status}`;
    if (file.filename === site.colors_path) continue;
    const folder = `${site.images_path}/`;
    const name = file.filename.startsWith(folder)
      ? file.filename.slice(folder.length)
      : '';
    if (!name || name.includes('/') || !imageKindOf(name)) {
      return `${file.filename} is outside what the site editor may change`;
    }
  }
  return null;
}

// --- What the dashboard shows -----------------------------------------------

export type SiteEditorView = {
  siteUrl: string;
  publishMode: PublishMode;
  autoDeploy: boolean;
  /** False until the studio has connected the site's code. */
  ready: boolean;
  /** The one change saved and not yet published, if any. */
  draft: {
    id: string;
    status: 'open' | 'waiting';
    lines: string[];
    note: string | null;
    createdAt: string;
  } | null;
  history: {
    id: string;
    status: 'published' | 'discarded' | 'declined';
    lines: string[];
    at: string;
  }[];
};

type ChangeRow = {
  id: string;
  summary: string;
  status: 'open' | 'waiting' | 'published' | 'discarded' | 'declined';
  decided_at: string | null;
  created_at: string;
};

/** A client's Site editor box, from their site row and their changes. */
export function siteEditorView(
  site: {
    site_url: string;
    publish_mode: PublishMode;
    auto_deploy: number;
  },
  changes: readonly ChangeRow[],
  ready: boolean,
): SiteEditorView {
  const lines = (row: ChangeRow) => {
    const summary = parseSummary(row.summary);
    return {
      lines: summary ? summaryLines(summary) : ['A change to your site.'],
      note: summary?.note ?? null,
    };
  };
  const newest = [...changes].sort((a, b) =>
    b.created_at.localeCompare(a.created_at),
  );
  const open = newest.find(
    (row) => row.status === 'open' || row.status === 'waiting',
  );
  return {
    siteUrl: site.site_url,
    publishMode: site.publish_mode,
    autoDeploy: site.auto_deploy === 1,
    ready,
    draft: open
      ? {
          id: open.id,
          status: open.status as 'open' | 'waiting',
          ...lines(open),
          createdAt: open.created_at,
        }
      : null,
    history: newest
      .filter((row) => row.status !== 'open' && row.status !== 'waiting')
      .slice(0, 5)
      .map((row) => ({
        id: row.id,
        status: row.status as 'published' | 'discarded' | 'declined',
        lines: lines(row).lines,
        at: row.decided_at ?? row.created_at,
      })),
  };
}
