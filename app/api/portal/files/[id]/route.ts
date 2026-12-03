import { getDb, getUploadsBucket } from '@/lib/db';
import { getPortalViewer } from '@/lib/portal/server';

/**
 * Authorized download for client-portal files stored in R2.
 *
 * Replaces Supabase signed URLs: the Clerk session is checked on every
 * request, and only the owning client or a studio admin gets the object.
 */

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const viewer = await getPortalViewer();
  if (!viewer) return new Response('Unauthorized', { status: 401 });
  if (!UUID.test(id)) return new Response('Not found', { status: 404 });

  const db = getDb();
  const bucket = getUploadsBucket();
  if (!db || !bucket) return new Response('Unavailable', { status: 503 });

  const file = await db
    .prepare(
      'select client_id, storage_path, file_name, content_type from portal_files where id = ?',
    )
    .bind(id)
    .first<{
      client_id: string;
      storage_path: string;
      file_name: string;
      content_type: string;
    }>();

  const allowed =
    file && (viewer.isAdmin || viewer.client?.id === file.client_id);
  if (!file || !allowed) return new Response('Not found', { status: 404 });

  const object = await bucket.get(file.storage_path);
  if (!object) return new Response('Not found', { status: 404 });

  const safeName = file.file_name.replace(/[^\w.\- ]+/g, '_');
  return new Response(object.body, {
    headers: {
      'Content-Type': file.content_type,
      'Content-Length': String(object.size),
      'Content-Disposition': `attachment; filename="${safeName}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
