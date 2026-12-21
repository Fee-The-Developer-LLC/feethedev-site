/**
 * Browser side of portal uploads. Sends one file in small parts to
 * /api/portal/uploads/[id], so the Worker never holds a whole file in its
 * 128 MB of memory and a dropped connection resends one part, not the file.
 *
 * Keep this file free of runtime imports: scripts/portal-upload.test.mjs loads
 * it directly in Node.
 */

/** R2 needs every part except the last to be the same size, 5 MiB or more. */
export const UPLOAD_PART_BYTES = 5 * 1024 * 1024;

const ATTEMPTS = 4;
const REQUEST_TIMEOUT_MS = 180_000;
const OFFLINE = 'The connection dropped. Check it and try again.';

export type UploadTarget = {
  projectId: string;
  uploadedBy: 'client' | 'studio';
  changeRequestId?: string;
  note?: string;
};

type UploadOptions = {
  fetcher?: typeof fetch;
  wait?: (ms: number) => Promise<void>;
  onProgress?: (sentBytes: number) => void;
};

type Reply = {
  stored?: boolean;
  uploadId?: string;
  partNumber?: number;
  etag?: string;
  message?: string;
};

export type UploadResult = { ok: true } | { ok: false; message: string };

const pause = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/** 401 is retried because Clerk renews its one-minute session in the page. */
const canRetry = (status: number) =>
  status === 401 || status === 408 || status === 429 || status >= 500;

/**
 * Uploads one file. `id` becomes the stored file's id, so calling this again
 * with the same id after a failure never stores the file twice.
 */
export async function uploadPortalFile(
  file: File,
  id: string,
  target: UploadTarget,
  { fetcher = fetch, wait = pause, onProgress }: UploadOptions = {},
): Promise<UploadResult> {
  async function call(
    step: 'start' | 'part' | 'complete',
    params: Record<string, string>,
    body: Blob | string | undefined,
  ): Promise<Reply> {
    const query = new URLSearchParams({
      step,
      projectId: target.projectId,
      name: file.name,
      as: target.uploadedBy,
      ...params,
    });
    let message = OFFLINE;
    for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
      if (attempt > 1) await wait(1000 * 2 ** (attempt - 2));
      let response: Response;
      try {
        response = await fetcher(`/api/portal/uploads/${id}?${query}`, {
          method: 'POST',
          body,
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
      } catch {
        message = OFFLINE;
        continue;
      }
      const reply = (await response.json().catch(() => ({}))) as Reply;
      if (response.ok) return reply;
      message = reply.message ?? 'The upload did not finish. Try again.';
      if (!canRetry(response.status)) break;
    }
    throw new Error(message);
  }

  try {
    const started = await call('start', { size: String(file.size) }, undefined);
    if (started.stored) {
      onProgress?.(file.size);
      return { ok: true };
    }
    const uploadId = started.uploadId ?? '';
    const parts: { partNumber: number; etag: string }[] = [];
    for (let offset = 0; offset < file.size; offset += UPLOAD_PART_BYTES) {
      const chunk = file.slice(offset, offset + UPLOAD_PART_BYTES);
      const partNumber = parts.length + 1;
      const sent = await call(
        'part',
        { uploadId, part: String(partNumber) },
        chunk,
      );
      parts.push({ partNumber, etag: sent.etag ?? '' });
      onProgress?.(offset + chunk.size);
    }
    await call(
      'complete',
      { uploadId },
      JSON.stringify({
        size: file.size,
        parts,
        note: target.note,
        changeRequestId: target.changeRequestId,
      }),
    );
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : OFFLINE,
    };
  }
}
