import 'server-only';

import type { DriveConfig } from '@/lib/db';

/**
 * Minimal Google Drive v3 client for the records sync: refresh-token auth,
 * find-or-create a subfolder, and create a file. No SDK, no new dependency.
 *
 * The refresh token belongs to the Google account that owns the client's
 * folder, so new files use that account's storage. Which folders it can see
 * depends on the scope granted when the token was created (documented in
 * docs/handoffs/FTD_ADMIN_INBOX_DRIVE_SYNC_2026-12-20.md).
 */

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';

export class DriveError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export type DriveSession = { token: string };

export async function openDriveSession(
  config: DriveConfig,
): Promise<DriveSession> {
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      refresh_token: config.refreshToken,
      grant_type: 'refresh_token',
    }),
  });
  if (!response.ok) {
    throw new DriveError(
      'Google rejected the stored Drive sign-in.',
      response.status,
    );
  }
  const body = (await response.json()) as { access_token?: string };
  if (!body.access_token) throw new DriveError('No Drive access token.', 502);
  return { token: body.access_token };
}

async function call(
  session: DriveSession,
  url: string,
  init: RequestInit = {},
): Promise<Response> {
  const response = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${session.token}`, ...init.headers },
  });
  if (!response.ok) {
    // Status only: Google error bodies can echo folder names and ids.
    throw new DriveError(
      `Drive request failed (${response.status}).`,
      response.status,
    );
  }
  return response;
}

function escapeQuery(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

/** Finds a direct subfolder by name, or creates it. Returns its id. */
export async function ensureSubfolder(
  session: DriveSession,
  parentId: string,
  name: string,
): Promise<string> {
  const q = `'${escapeQuery(parentId)}' in parents and name = '${escapeQuery(name)}' and mimeType = '${FOLDER_MIME}' and trashed = false`;
  const found = await call(
    session,
    `${API}/files?${new URLSearchParams({
      q,
      fields: 'files(id)',
      pageSize: '1',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
    })}`,
  );
  const existing = ((await found.json()) as { files?: { id: string }[] })
    .files?.[0];
  if (existing) return existing.id;

  const created = await call(
    session,
    `${API}/files?supportsAllDrives=true&fields=id`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        mimeType: FOLDER_MIME,
        parents: [parentId],
      }),
    },
  );
  return ((await created.json()) as { id: string }).id;
}

/** Creates a file in a folder with a multipart upload. Returns its id. */
export async function createDriveFile(
  session: DriveSession,
  parentId: string,
  name: string,
  contentType: string,
  content: ArrayBuffer | string,
): Promise<string> {
  const boundary = `ftd-${crypto.randomUUID()}`;
  const encoder = new TextEncoder();
  const meta = encoder.encode(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: [parentId] })}\r\n--${boundary}\r\nContent-Type: ${contentType}\r\n\r\n`,
  );
  const data =
    typeof content === 'string'
      ? encoder.encode(content)
      : new Uint8Array(content);
  const tail = encoder.encode(`\r\n--${boundary}--`);
  const body = new Uint8Array(meta.length + data.length + tail.length);
  body.set(meta, 0);
  body.set(data, meta.length);
  body.set(tail, meta.length + data.length);

  const response = await call(
    session,
    `${UPLOAD}/files?uploadType=multipart&supportsAllDrives=true&fields=id`,
    {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    },
  );
  return ((await response.json()) as { id: string }).id;
}
