'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type DragEvent,
} from 'react';

import {
  MEDIA_KIND_LABELS,
  fileExtension,
  mediaKind,
  stageFiles,
  type StagedProblem,
} from '@/lib/portal/media';
import { PORTAL_LIMITS, UPLOAD_ACCEPT, formatBytes } from '@/lib/portal/shared';
import { cn } from '@/lib/utils';

import { UploadCloudIcon } from './PortalIcons';

/** Extensions a browser can draw as a thumbnail. HEIC and SVG show a label. */
const PREVIEWABLE = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif']);

function KindIcon({ kind }: { kind: ReturnType<typeof mediaKind> }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {kind === 'video' ? (
        <>
          <rect x="3" y="6" width="13" height="12" rx="2" />
          <path d="m16 10 5-3v10l-5-3" />
        </>
      ) : kind === 'still' ? (
        <>
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <circle cx="9" cy="10" r="1.6" />
          <path d="m21 16-5-5-8 9" />
        </>
      ) : (
        <>
          <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
          <path d="M14 3v5h5" />
        </>
      )}
    </svg>
  );
}

type Staged = { file: File; id: string; previewUrl: string | null };

let counter = 0;
function makeStaged(file: File): Staged {
  counter += 1;
  const previewUrl = PREVIEWABLE.has(fileExtension(file.name))
    ? URL.createObjectURL(file)
    : null;
  return { file, id: `${counter}-${file.name}-${file.size}`, previewUrl };
}

/**
 * Media center file picker for the dashboard upload form. It keeps a visible
 * list of the files that will be sent (stills, videos and documents), checks
 * each one against the portal limits before anything is sent, and writes the
 * list back into one native `files` input so the existing server action and
 * its own validation handle the upload unchanged.
 */
export function MediaUploader() {
  const inputRef = useRef<HTMLInputElement>(null);
  const chooseRef = useRef<HTMLButtonElement>(null);
  const removeRefs = useRef(new Map<string, HTMLButtonElement>());
  const [staged, setStaged] = useState<Staged[]>([]);
  const [problems, setProblems] = useState<StagedProblem[]>([]);
  const [dragging, setDragging] = useState(false);
  const [announce, setAnnounce] = useState('');
  const stagedRef = useRef<Staged[]>([]);
  stagedRef.current = staged;

  const syncInput = useCallback((next: Staged[]) => {
    const input = inputRef.current;
    if (!input || typeof DataTransfer === 'undefined') return;
    const transfer = new DataTransfer();
    next.forEach((item) => transfer.items.add(item.file));
    input.files = transfer.files;
  }, []);

  const addFiles = useCallback(
    (incoming: File[]) => {
      if (incoming.length === 0) return;
      const current = stagedRef.current;
      const { accepted, problems: rejected } = stageFiles(
        incoming,
        current.map((item) => item.file),
      );
      const next = [...current, ...accepted.map(makeStaged)];
      setStaged(next);
      setProblems(rejected);
      syncInput(next);
      setAnnounce(
        accepted.length > 0
          ? `${accepted.length} file${accepted.length === 1 ? '' : 's'} ready to upload. ${next.length} of ${PORTAL_LIMITS.filesPerSubmission} selected.`
          : 'No files were added.',
      );
    },
    [syncInput],
  );

  const removeFile = useCallback(
    (id: string) => {
      const current = stagedRef.current;
      const index = current.findIndex((item) => item.id === id);
      if (index < 0) return;
      const removed = current[index];
      if (removed.previewUrl) URL.revokeObjectURL(removed.previewUrl);
      const next = current.filter((item) => item.id !== id);
      setStaged(next);
      setProblems([]);
      syncInput(next);
      setAnnounce(`Removed ${removed.file.name}. ${next.length} selected.`);
      const focusTarget = next[index] ?? next[index - 1];
      requestAnimationFrame(() => {
        (focusTarget
          ? removeRefs.current.get(focusTarget.id)
          : chooseRef.current
        )?.focus();
      });
    },
    [syncInput],
  );

  // The form resets itself after a successful upload; clear the list with it.
  useEffect(() => {
    const form = inputRef.current?.form;
    if (!form) return;
    const onReset = () => {
      stagedRef.current.forEach((item) => {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      });
      setStaged([]);
      setProblems([]);
      setAnnounce('Upload sent. The list is clear for another batch.');
    };
    form.addEventListener('reset', onReset);
    return () => form.removeEventListener('reset', onReset);
  }, []);

  useEffect(
    () => () => {
      stagedRef.current.forEach((item) => {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      });
    },
    [],
  );

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    addFiles(Array.from(event.dataTransfer.files));
  };

  const full = staged.length >= PORTAL_LIMITS.filesPerSubmission;

  return (
    <div>
      <input
        ref={inputRef}
        id="media-files"
        name="files"
        type="file"
        multiple
        accept={UPLOAD_ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const picked = Array.from(event.currentTarget.files ?? []);
          // The browser replaced the input's files with this pick. Rebuild it
          // from the staged list plus the new files.
          syncInput(stagedRef.current);
          addFiles(picked);
        }}
      />
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cn(
          'flex flex-col items-center justify-center rounded-xl border border-dashed p-5 text-center transition-colors',
          dragging
            ? 'border-plasma bg-plasma/10'
            : 'border-white/15 bg-void/70 hover:border-plasma/50',
        )}
      >
        <span className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-lg border border-plasma/25 bg-plasma/10 text-plasma">
          <UploadCloudIcon className="h-5 w-5" />
        </span>
        <p className="text-sm font-medium text-silver">
          Drop videos, stills, or documents here
        </p>
        <p className="mt-1 font-mono text-[11px] uppercase tracking-[0.06em] text-muted">
          MP4, MOV · PNG, JPG, WEBP, HEIC · PDF &amp; DOCS
        </p>
        <p className="mt-1 text-xs text-steel">
          Up to {formatBytes(PORTAL_LIMITS.fileBytes)} per file ·{' '}
          {PORTAL_LIMITS.filesPerSubmission} files per upload
        </p>
        <button
          ref={chooseRef}
          type="button"
          disabled={full}
          onClick={() => inputRef.current?.click()}
          className="mt-4 inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/[0.06] px-4 py-2 text-sm font-semibold text-silver transition hover:border-plasma/50 hover:text-plasma focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma focus-visible:ring-offset-2 focus-visible:ring-offset-void disabled:cursor-not-allowed disabled:opacity-50"
        >
          {staged.length > 0 ? 'Add more files' : 'Choose files'}
        </button>
      </div>

      {problems.length > 0 && (
        <ul
          role="alert"
          className="mt-3 space-y-1.5 rounded-xl border border-coral/35 bg-coral/10 p-3 text-sm text-coral"
        >
          {problems.map((problem, index) => (
            <li key={`${problem.name}-${index}`}>{problem.message}</li>
          ))}
        </ul>
      )}

      {staged.length > 0 ? (
        <div className="mt-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
              Staged queue
            </span>
            <span className="font-mono text-[11px] tabular-nums text-plasma">
              {staged.length} / {PORTAL_LIMITS.filesPerSubmission} READY
            </span>
          </div>
          <ul className="space-y-2" aria-label="Files ready to upload">
            {staged.map((item) => {
              const kind = mediaKind(item.file.name);
              const ext = fileExtension(item.file.name).toUpperCase() || 'FILE';
              return (
                <li
                  key={item.id}
                  className="rounded-xl border border-white/[0.08] bg-void/80 p-3"
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={cn(
                        'flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/10 bg-white/[0.04]',
                        kind === 'video'
                          ? 'text-plasma'
                          : kind === 'still'
                            ? 'text-emerald'
                            : 'text-electric',
                      )}
                      aria-hidden="true"
                    >
                      {item.previewUrl ? (
                        // Local blob preview of the client's own file; next/image
                        // cannot optimize a blob URL.
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.previewUrl}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <KindIcon kind={kind} />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-silver">
                        {item.file.name}
                      </span>
                      <span className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span
                          className={cn(
                            'rounded px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.06em]',
                            kind === 'video'
                              ? 'border border-electric/30 bg-electric/15 text-blue-200'
                              : kind === 'still'
                                ? 'border border-emerald/30 bg-emerald/15 text-emerald'
                                : 'border border-white/15 bg-white/[0.06] text-muted',
                          )}
                        >
                          {MEDIA_KIND_LABELS[kind]} · {ext}
                        </span>
                        <span className="rounded bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-muted">
                          {formatBytes(item.file.size)}
                        </span>
                        <span className="font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-emerald">
                          Ready
                        </span>
                      </span>
                    </span>
                    <button
                      type="button"
                      ref={(node) => {
                        if (node) removeRefs.current.set(item.id, node);
                        else removeRefs.current.delete(item.id);
                      }}
                      onClick={() => removeFile(item.id)}
                      aria-label={`Remove ${item.file.name}`}
                      className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-white/15 px-3 text-xs font-semibold text-slate-200 transition hover:border-coral/50 hover:text-coral focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma"
                    >
                      Remove
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <p className="mt-3 text-xs leading-5 text-steel">
          No files selected yet. Choose up to {PORTAL_LIMITS.filesPerSubmission}{' '}
          videos, photos, or documents to share with the studio.
        </p>
      )}

      <p role="status" aria-live="polite" className="sr-only">
        {announce}
      </p>
    </div>
  );
}
