import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  UPLOAD_PART_BYTES,
  uploadPortalFile,
} from '../lib/portal/upload-client.ts';

const target = { projectId: 'p1', uploadedBy: 'client' };
const noWait = { wait: async () => {} };

function server(overrides = {}) {
  const calls = [];
  const fetcher = async (url, init) => {
    const { searchParams, pathname } = new URL(url, 'https://site.test');
    const step = searchParams.get('step');
    calls.push({ step, part: searchParams.get('part'), pathname, init });
    const custom = overrides[step]?.(calls.filter((c) => c.step === step));
    if (custom instanceof Error) throw custom;
    if (custom) return custom;
    if (step === 'start') return Response.json({ uploadId: 'u1' });
    if (step === 'part') {
      return Response.json({
        partNumber: Number(searchParams.get('part')),
        etag: `e${searchParams.get('part')}`,
      });
    }
    return Response.json({ stored: true });
  };
  return { calls, fetcher };
}

const file = (bytes) => new File([new Uint8Array(bytes)], 'clip.mp4');

test('sends a large file in ordered parts and then completes it', async () => {
  const { calls, fetcher } = server();
  const size = UPLOAD_PART_BYTES * 2 + 7;
  const sent = [];
  const result = await uploadPortalFile(file(size), 'id1', target, {
    fetcher,
    ...noWait,
    onProgress: (bytes) => sent.push(bytes),
  });
  assert.deepEqual(result, { ok: true });
  assert.deepEqual(
    calls.map((c) => c.step),
    ['start', 'part', 'part', 'part', 'complete'],
  );
  assert.deepEqual(
    calls.slice(1, 4).map((c) => c.init.body.size),
    [UPLOAD_PART_BYTES, UPLOAD_PART_BYTES, 7],
  );
  const done = JSON.parse(calls[4].init.body);
  assert.equal(done.size, size);
  assert.deepEqual(
    done.parts.map((p) => p.partNumber),
    [1, 2, 3],
  );
  assert.equal(sent.at(-1), size);
});

test('skips a file the server already has', async () => {
  const { calls, fetcher } = server({
    start: () => Response.json({ stored: true }),
  });
  const result = await uploadPortalFile(file(10), 'id1', target, { fetcher });
  assert.deepEqual(result, { ok: true });
  assert.equal(calls.length, 1);
});

test('retries a dropped or failed part, then succeeds', async () => {
  const { calls, fetcher } = server({
    part: (seen) =>
      seen.length === 1
        ? new TypeError('network')
        : seen.length === 2
          ? Response.json({ message: 'busy' }, { status: 503 })
          : null,
  });
  const result = await uploadPortalFile(file(10), 'id1', target, {
    fetcher,
    ...noWait,
  });
  assert.deepEqual(result, { ok: true });
  assert.equal(calls.filter((c) => c.step === 'part').length, 3);
});

test('reports a refusal once, with the server message', async () => {
  const { calls, fetcher } = server({
    start: () => Response.json({ message: 'Not yours.' }, { status: 403 }),
  });
  const result = await uploadPortalFile(file(10), 'id1', target, {
    fetcher,
    ...noWait,
  });
  assert.deepEqual(result, { ok: false, message: 'Not yours.' });
  assert.equal(calls.length, 1);
});
