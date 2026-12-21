import { NextResponse } from 'next/server';

import { getDb, getUploadsBucket, nowIso, type R2UploadedPart } from '@/lib/db';
import { notifyStudioOfClientFile } from '@/lib/portal/notify';
import { getPortalViewer } from '@/lib/portal/server';
import {
  ALLOWED_UPLOADS,
  PORTAL_LIMITS,
  formatBytes,
} from '@/lib/portal/shared';
import { UPLOAD_PART_BYTES } from '@/lib/portal/upload-client';
import { isSameOrigin } from '@/lib/same-origin';

/**
 * Client-portal uploads: one file, in three steps chosen by `?step=`.
 *
 *   start     checks the file and opens an R2 multipart upload.
 *   part      stores one part of up to 5 MB.
 *   complete  joins the parts, checks the size and records the file in D1.
 *
 * Every step checks the Clerk session and project ownership again. The object
 * key is always rebuilt from the project's own client id, so a browser can
 * only ever write under a project it may use. `[id]` is a UUID made by the
 * browser and becomes portal_files.id, which makes retries safe.
 */

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAX_PARTS = Math.ceil(PORTAL_LIMITS.fileBytes / UPLOAD_PART_BYTES);
const UNFINISHED = 'The upload did not finish. Try again.';

const reply = (body: Record<string, unknown>, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
const refuse = (status: number, message: string) => reply({ message }, status);

function safeName(name: string): string {
  const cleaned = name
    .normalize('NFKD')
    .replace(/[^\w.\- ]+/g, '')
    .replace(/\s+/g, '-')
    .slice(-120);
  return cleaned || 'file';
}

function readParts(value: unknown): R2UploadedPart[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > MAX_PARTS) {
    return null;
  }
  const parts: R2UploadedPart[] = [];
  for (const [index, part] of value.entries()) {
    if (part?.partNumber !== index + 1 || typeof part.etag !== 'string') {
      return null;
    }
    parts.push({ partNumber: index + 1, etag: part.etag });
  }
  return parts;
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!isSameOrigin(request)) return refuse(403, 'Request not allowed.');
  const { id } = await params;
  const query = new URL(request.url).searchParams;
  const projectId = query.get('projectId') ?? '';
  if (!UUID.test(id) || !UUID.test(projectId)) {
    return refuse(400, 'Refresh the page and try again.');
  }

  const viewer = await getPortalViewer();
  if (!viewer) return refuse(401, 'Your session expired. Sign in again.');
  const db = getDb();
  const bucket = getUploadsBucket();
  if (!db || !bucket) {
    return refuse(503, 'File storage is not available right now.');
  }

  const uploadedBy = query.get('as') === 'studio' ? 'studio' : 'client';
  const project = await db
    .prepare('select client_id, name from portal_projects where id = ?')
    .bind(projectId)
    .first<{ client_id: string; name: string }>();
  const allowed =
    uploadedBy === 'studio'
      ? viewer.isAdmin
      : viewer.client !== null && viewer.client.id === project?.client_id;
  if (!project || !allowed) {
    return refuse(403, 'You cannot add files to that project.');
  }
  const clientId = project.client_id;

  // The end of a long name is kept, so the extension survives.
  const fileName = (query.get('name') ?? '').trim().slice(-200);
  const extension = fileName.split('.').pop()?.toLowerCase() ?? '';
  const contentType = Object.hasOwn(ALLOWED_UPLOADS, extension)
    ? ALLOWED_UPLOADS[extension]
    : null;
  if (!contentType) {
    return refuse(415, `${fileName || 'That file'} is not a supported type.`);
  }
  const key = `${clientId}/${projectId}/${id}-${safeName(fileName)}`;

  const isStored = async () =>
    (await db
      .prepare('select id from portal_files where id = ? and storage_path = ?')
      .bind(id, key)
      .first()) !== null;

  try {
    const step = query.get('step');

    if (step === 'start') {
      const size = Number(query.get('size'));
      if (!Number.isInteger(size) || size < 1) {
        return refuse(400, `${fileName} is empty or unreadable.`);
      }
      if (size > PORTAL_LIMITS.fileBytes) {
        return refuse(
          413,
          `${fileName} is over the ${formatBytes(PORTAL_LIMITS.fileBytes)} limit.`,
        );
      }
      if (await isStored()) return reply({ stored: true });
      const upload = await bucket.createMultipartUpload(key, {
        httpMetadata: { contentType },
      });
      return reply({ uploadId: upload.uploadId });
    }

    const uploadId = query.get('uploadId') ?? '';
    if (!uploadId) return refuse(400, UNFINISHED);

    if (step === 'part') {
      const partNumber = Number(query.get('part'));
      if (
        !Number.isInteger(partNumber) ||
        partNumber < 1 ||
        partNumber > MAX_PARTS
      ) {
        return refuse(400, UNFINISHED);
      }
      if (Number(request.headers.get('content-length')) > UPLOAD_PART_BYTES) {
        return refuse(413, UNFINISHED);
      }
      const bytes = await request.arrayBuffer();
      if (bytes.byteLength < 1 || bytes.byteLength > UPLOAD_PART_BYTES) {
        return refuse(413, UNFINISHED);
      }
      const part = await bucket
        .resumeMultipartUpload(key, uploadId)
        .uploadPart(partNumber, bytes);
      return reply({ partNumber: part.partNumber, etag: part.etag });
    }

    if (step === 'complete') {
      if (await isStored()) return reply({ stored: true });
      const body = (await request.json().catch(() => null)) as Record<
        string,
        unknown
      > | null;
      const parts = readParts(body?.parts);
      if (!body || !parts) return refuse(400, UNFINISHED);

      const changeRequestId =
        typeof body.changeRequestId === 'string' ? body.changeRequestId : null;
      if (changeRequestId) {
        const owned = await db
          .prepare(
            'select id from portal_change_requests where id = ? and client_id = ?',
          )
          .bind(changeRequestId, clientId)
          .first();
        if (!owned) return refuse(403, 'That request is not on this account.');
      }

      let size: number;
      try {
        const object = await bucket
          .resumeMultipartUpload(key, uploadId)
          .complete(parts);
        size = object.size;
      } catch (error) {
        // A retry after a lost reply: the parts are already joined.
        const object = await bucket.head(key);
        if (!object) throw error;
        size = object.size;
      }
      if (size !== body.size || size > PORTAL_LIMITS.fileBytes) {
        await bucket.delete(key);
        return refuse(400, `${fileName} did not arrive whole. Try again.`);
      }

      const note =
        typeof body.note === 'string'
          ? body.note.trim().slice(0, PORTAL_LIMITS.noteChars)
          : '';
      let isNew = false;
      try {
        const result = await db
          .prepare(
            `insert into portal_files
              (id, project_id, client_id, change_request_id, storage_path,
               file_name, content_type, size_bytes, note, uploaded_by, created_at)
             values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             on conflict (storage_path) do nothing`,
          )
          .bind(
            id,
            projectId,
            clientId,
            changeRequestId,
            key,
            fileName,
            contentType,
            size,
            note || null,
            uploadedBy,
            nowIso(),
          )
          .run();
        isNew = (result.meta.changes ?? 0) > 0;
      } catch (error) {
        // Never keep an object no record points to.
        await bucket.delete(key);
        throw error;
      }
      if (
        isNew &&
        uploadedBy === 'client' &&
        !changeRequestId &&
        viewer.client
      ) {
        await notifyStudioOfClientFile({
          clientName: viewer.client.display_name,
          company: viewer.client.company,
          projectId,
          projectName: project.name,
          fileName,
          sizeBytes: size,
          note: note || null,
        });
      }
      return reply({ stored: true });
    }

    return refuse(400, UNFINISHED);
  } catch (error) {
    console.error('[portal] upload failed', error);
    return refuse(502, UNFINISHED);
  }
}
