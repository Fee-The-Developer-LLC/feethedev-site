import { NextResponse } from 'next/server';
import { getDb, getUploadsBucket, nowIso } from '@/lib/db';
import {
  DECISION_HOURS,
  NET30_FILE_TYPES,
  NET30_LIMITS,
  net30Reference,
  sniffFileType,
  validateNet30,
} from '@/lib/net30';
import { siteConfig } from '@/lib/site-config';

// Persists /net-30 applications to Cloudflare D1 `net30_applications` and an
// optional supporting document to the private R2 UPLOADS bucket. The body holds
// a DUNS and/or EIN: never log it and never echo it back in a response.

export const dynamic = 'force-dynamic';

function json(body: Record<string, unknown>, status: number) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try {
    const originHost = new URL(origin).host;
    return (
      originHost === request.headers.get('host') ||
      originHost === new URL(siteConfig.siteUrl).host
    );
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return json({ error: 'forbidden' }, 403);
  if (!request.headers.get('content-type')?.includes('multipart/form-data')) {
    return json({ error: 'unsupported_media_type' }, 415);
  }
  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > NET30_LIMITS.bodyBytes) {
    return json({ error: 'payload_too_large' }, 413);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json({ error: 'invalid_form' }, 400);
  }

  const fields: Record<string, unknown> = {};
  for (const [key, value] of form.entries()) {
    if (typeof value === 'string') fields[key] = value;
  }
  const result = validateNet30(fields);
  if (!result.ok && result.spam) {
    // Look successful to bots; nothing is stored.
    return json({ status: 'received' }, 202);
  }
  if (!result.ok) return json({ error: 'invalid', fields: result.errors }, 400);

  // Optional supporting document, checked by its bytes and not its filename.
  const upload = form.get('document');
  let fileBytes: Uint8Array | null = null;
  let fileType: keyof typeof NET30_FILE_TYPES | null = null;
  let fileName: string | null = null;
  if (upload instanceof File && upload.size > 0) {
    if (upload.size > NET30_LIMITS.fileBytes) {
      return json({ error: 'invalid', fields: ['document'] }, 400);
    }
    fileBytes = new Uint8Array(await upload.arrayBuffer());
    fileType = sniffFileType(fileBytes);
    if (!fileType) return json({ error: 'invalid', fields: ['document'] }, 400);
    fileName = upload.name.replace(/[^\w.\- ]+/g, '_').slice(0, 200) || 'file';
  }

  const db = getDb();
  const bucket = getUploadsBucket();
  if (!db || (fileBytes && !bucket)) {
    return json({ error: 'applications_unavailable' }, 503);
  }

  const { application } = result;
  const now = new Date();
  const reference = net30Reference(application.submissionId, now);
  const dueAt = new Date(
    now.getTime() + DECISION_HOURS * 60 * 60 * 1000,
  ).toISOString();
  const documentKey =
    fileBytes && fileType
      ? `net30/${application.submissionId}/${crypto.randomUUID()}.${NET30_FILE_TYPES[fileType]}`
      : null;

  try {
    // A retry with the same submission id returns the same reference.
    const existing = await db
      .prepare(
        'select reference, decision_due_at from net30_applications where submission_id = ?',
      )
      .bind(application.submissionId)
      .first<{ reference: string; decision_due_at: string }>();
    if (existing) {
      return json(
        {
          status: 'received',
          reference: existing.reference,
          decisionDueAt: existing.decision_due_at,
        },
        200,
      );
    }

    if (documentKey && fileBytes && fileType && bucket) {
      await bucket.put(documentKey, fileBytes.buffer as ArrayBuffer, {
        httpMetadata: { contentType: fileType },
      });
    }
    const stamp = nowIso();
    await db
      .prepare(
        `insert into net30_applications
          (id, reference, submission_id, business_name, trade_name, business_type,
           services, duns, ein, contact_name, contact_role, contact_email,
           contact_phone, document_key, document_name, document_type,
           decision_due_at, user_agent, created_at, updated_at)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        reference,
        application.submissionId,
        application.businessName,
        application.tradeName,
        application.businessType,
        application.services,
        application.duns,
        application.ein,
        application.contactName,
        application.contactRole,
        application.email,
        application.phone,
        documentKey,
        fileName,
        fileType,
        dueAt,
        request.headers.get('user-agent')?.slice(0, 300) ?? null,
        stamp,
        stamp,
      )
      .run();
  } catch {
    // Deliberately no error detail: it could echo the DUNS or EIN.
    console.error('net30_store_failed');
    if (documentKey && bucket) {
      try {
        await bucket.delete(documentKey);
      } catch {
        // Orphaned objects are private and harmless; nothing more to do.
      }
    }
    return json({ error: 'applications_unavailable' }, 502);
  }

  return json({ status: 'received', reference, decisionDueAt: dueAt }, 201);
}
