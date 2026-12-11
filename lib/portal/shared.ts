/**
 * Client portal constants shared by server code and client components.
 * No secrets or server imports here.
 */

import type {
  PortalPriority,
  PortalProjectStatus,
  PortalRequestStatus,
  PortalUpdateKind,
} from '@/lib/db/types';

export const PORTAL_LIMITS = {
  fileBytes: 25 * 1024 * 1024,
  filesPerSubmission: 5,
  submissionBytes: 25 * 1024 * 1024,
  titleChars: 200,
  detailsChars: 5000,
  noteChars: 500,
  messageChars: 4000,
  /** Client messages allowed in any rolling 10 minutes (spam guard). */
  messagesPer10Min: 20,
} as const;

/** MIME types the R2 uploads bucket accepts, keyed to the extensions we allow. */
export const ALLOWED_UPLOADS: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  heic: 'image/heic',
  heif: 'image/heif',
  svg: 'image/svg+xml',
  pdf: 'application/pdf',
  txt: 'text/plain',
  csv: 'text/csv',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  zip: 'application/zip',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
};

export const UPLOAD_ACCEPT = Object.keys(ALLOWED_UPLOADS)
  .map((ext) => `.${ext}`)
  .join(',');

export const PROJECT_STAGES: { id: PortalProjectStatus; label: string }[] = [
  { id: 'discovery', label: 'Discovery' },
  { id: 'design', label: 'Design' },
  { id: 'build', label: 'Build' },
  { id: 'review', label: 'Review' },
  { id: 'live', label: 'Live' },
  { id: 'care', label: 'Ongoing care' },
];

/**
 * Plain-language description of each project stage, shown for the current
 * stage only. This is process guidance, not project data: it makes no claim
 * about dates, progress or deliverables.
 */
export const STAGE_GUIDE: Record<
  PortalProjectStatus,
  { fee: string; you: string }
> = {
  discovery: {
    fee: 'We learn your business and confirm what the site needs to do.',
    you: 'Answer our questions, and share logos, photos and wording when we ask.',
  },
  design: {
    fee: 'We shape the layout, look and page structure for your approval.',
    you: 'Review the direction and tell us what to change.',
  },
  build: {
    fee: 'We build your pages, connect booking and payments, and test on phone and desktop.',
    you: 'Send any missing files. Use Request a change for anything new.',
  },
  review: {
    fee: 'We apply your feedback and run the launch checklist.',
    you: 'Check each page and send every change you want in one pass.',
  },
  live: {
    fee: 'We watch the launch and fix anything that slips through.',
    you: 'Tell us right away if something looks wrong.',
  },
  care: {
    fee: 'We handle the updates and fixes your care plan covers.',
    you: 'Send changes through Request a change whenever you need them.',
  },
};

export const REQUEST_STATUS_LABELS: Record<PortalRequestStatus, string> = {
  submitted: 'Received',
  in_review: 'In review',
  scheduled: 'Scheduled',
  in_progress: 'In progress',
  done: 'Done',
  declined: 'Not planned',
};

export const PRIORITY_LABELS: Record<PortalPriority, string> = {
  low: 'Low',
  normal: 'Normal',
  high: 'High',
  urgent: 'Urgent',
};

export const UPDATE_KIND_LABELS: Record<PortalUpdateKind, string> = {
  update: 'Update',
  milestone: 'Milestone',
  launch: 'Launch',
  note: 'Note',
};

/** A Cloudflare Web Analytics site tag: 32 hex characters. */
export const SITE_TAG_PATTERN = /^[0-9a-f]{32}$/;

/**
 * Normalizes a Google Drive folder link to
 * `https://drive.google.com/drive/folders/<id>`, or returns null when the
 * input is not a Drive folder link. Accepts the `/drive/u/<n>/folders/` form
 * and drops any query string, so no sharing key travels with it.
 */
export function normalizeDriveFolderUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.hostname !== 'drive.google.com') {
    return null;
  }
  const match = url.pathname.match(
    /^\/drive\/(?:u\/\d+\/)?folders\/([A-Za-z0-9_-]{10,100})\/?$/,
  );
  return match ? `https://drive.google.com/drive/folders/${match[1]}` : null;
}

/** Last-30-days numbers for a client site, from Cloudflare Web Analytics. */
export type SiteAnalytics = {
  days: number;
  visits: number;
  pageViews: number;
  daily: { date: string; views: number }[];
  topPages: { path: string; views: number }[];
  topReferrers: { host: string; visits: number }[];
};

/** Whether the client's site answered when the dashboard loaded. */
export type SiteHealth = {
  state: 'up' | 'down';
  status: number | null;
  ms: number | null;
};

export type ProjectInsight = {
  health: SiteHealth | null;
  analytics: SiteAnalytics | null;
  /** not_connected: no site tag or no token yet; unavailable: the API failed. */
  analyticsState: 'ok' | 'not_connected' | 'unavailable';
};

export type ActionResult =
  | { ok: true; message: string }
  | { ok: false; message: string; fields?: string[] };

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
