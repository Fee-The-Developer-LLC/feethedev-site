/**
 * Client-safe helpers for the dashboard Media center: classify a file as a
 * still, a video or a document, and check a batch against the same limits the
 * server enforces (the server remains the authority). No server imports.
 */

import { ALLOWED_UPLOADS, PORTAL_LIMITS, formatBytes } from './shared';

export type MediaKind = 'still' | 'video' | 'document';

const STILL_TYPES = new Set([
  'png',
  'jpg',
  'jpeg',
  'webp',
  'gif',
  'heic',
  'heif',
  'svg',
]);
const VIDEO_TYPES = new Set(['mp4', 'mov']);

export function fileExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase();
}

export function mediaKind(name: string): MediaKind {
  const ext = fileExtension(name);
  if (STILL_TYPES.has(ext)) return 'still';
  if (VIDEO_TYPES.has(ext)) return 'video';
  return 'document';
}

export const MEDIA_KIND_LABELS: Record<MediaKind, string> = {
  still: 'Still',
  video: 'Video',
  document: 'File',
};

export type StagedProblem = { name: string; message: string };

/**
 * Splits a newly chosen batch into files that can be staged and plain-language
 * problems. `alreadyStaged` counts toward the per-submission limits.
 */
export function stageFiles(
  incoming: File[],
  alreadyStaged: File[],
): { accepted: File[]; problems: StagedProblem[] } {
  const accepted: File[] = [];
  const problems: StagedProblem[] = [];
  let count = alreadyStaged.length;
  let bytes = alreadyStaged.reduce((sum, file) => sum + file.size, 0);

  for (const file of incoming) {
    const ext = fileExtension(file.name);
    if (!ALLOWED_UPLOADS[ext]) {
      problems.push({
        name: file.name,
        message: `"${file.name}" is not a supported format. Use a photo (PNG, JPG, WEBP, HEIC), a video (MP4, MOV), or a document.`,
      });
      continue;
    }
    if (file.size === 0) {
      problems.push({
        name: file.name,
        message: `"${file.name}" is empty or unreadable. Choose another file.`,
      });
      continue;
    }
    if (file.size > PORTAL_LIMITS.fileBytes) {
      problems.push({
        name: file.name,
        message: `"${file.name}" is ${formatBytes(file.size)}, over the ${formatBytes(PORTAL_LIMITS.fileBytes)} limit. Compress or trim it and try again.`,
      });
      continue;
    }
    if (count >= PORTAL_LIMITS.filesPerSubmission) {
      problems.push({
        name: file.name,
        message: `"${file.name}" was not added. You can send up to ${PORTAL_LIMITS.filesPerSubmission} files at a time.`,
      });
      continue;
    }
    if (bytes + file.size > PORTAL_LIMITS.submissionBytes) {
      problems.push({
        name: file.name,
        message: `"${file.name}" was not added. One upload can total ${formatBytes(PORTAL_LIMITS.submissionBytes)}; send the rest in a second upload.`,
      });
      continue;
    }
    accepted.push(file);
    count += 1;
    bytes += file.size;
  }
  return { accepted, problems };
}
