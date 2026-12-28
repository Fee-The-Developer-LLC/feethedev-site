'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';

import {
  discardSiteDraft,
  publishSiteDraft,
} from '@/app/dashboard/site-actions';
import { dayIn, formatDay } from '@/lib/portal/balance';
import { formatBytes, type ActionResult } from '@/lib/portal/shared';
import {
  IMAGE_ACCEPT,
  IMAGE_KIND_LABELS,
  SITE_EDITOR_LIMITS,
  type ImageKind,
  type SiteEditorView,
} from '@/lib/portal/site-editor';
import { cn } from '@/lib/utils';

import { CheckCircleIcon, ExternalLinkIcon } from './PortalIcons';

const labelClass =
  'font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-muted';
const buttonClass =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma focus-visible:ring-offset-2 focus-visible:ring-offset-void disabled:cursor-not-allowed disabled:opacity-60';
const primaryClass = 'bg-plasma font-display text-void hover:bg-plasma/90';
const quietClass =
  'border border-white/15 text-silver hover:border-plasma/50 hover:text-plasma';
const warnClass = 'border border-coral/50 text-coral hover:border-coral';
const inputClass =
  'min-h-11 w-full rounded-lg border border-white/15 bg-void/80 px-3 font-mono text-sm text-silver focus:border-plasma focus:outline-none focus:ring-2 focus:ring-plasma/40';
const linkClass =
  'font-semibold text-plasma hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma';

const HEX = /^#[0-9a-f]{6}$/i;
const MAX_PICTURE = `${Math.round(SITE_EDITOR_LIMITS.imageBytes / (1024 * 1024))} MB`;

/** What was typed or pasted for a color, tidied: " 1a4262 " to "#1A4262". */
const typedColor = (raw: string) => {
  const text = raw.trim().toUpperCase();
  return (/^[0-9A-F]{6}$/.test(text) ? `#${text}` : text).slice(0, 7);
};
const OFFLINE = 'Something went wrong. Check your connection and retry.';

type EditorColor = { name: string; label: string; value: string };
type EditorImage = {
  name: string;
  kind: ImageKind;
  bytes: number;
  url: string;
};
type Editor = { colors: EditorColor[]; images: EditorImage[] };

const statusText = {
  published: 'Published',
  discarded: 'Discarded',
  declined: 'Not published by Fee The Developer',
} as const;

type DraftStep = 'publish' | 'discard';

/**
 * The buttons under a saved draft: publish it (or send it), or discard it.
 * Publishing and discarding each ask once first, since neither can be undone
 * here.
 */
function DraftButtons({
  draft,
  publishMode,
  autoDeploy,
  onDone,
}: {
  draft: NonNullable<SiteEditorView['draft']>;
  publishMode: SiteEditorView['publishMode'];
  autoDeploy: boolean;
  onDone: (result: ActionResult) => void;
}) {
  const [pending, startTransition] = useTransition();
  const [asking, setAsking] = useState<DraftStep | null>(null);
  const [running, setRunning] = useState<DraftStep | null>(null);
  const question = useRef<HTMLDivElement>(null);
  const publishButton = useRef<HTMLButtonElement>(null);
  const discardButton = useRef<HTMLButtonElement>(null);
  const askedBy = useRef<DraftStep | null>(null);

  // Focus goes to the question when it opens, and back to the button that
  // asked when it closes, so a keyboard or a screen reader is never left
  // nowhere.
  useEffect(() => {
    if (asking) {
      askedBy.current = asking;
      question.current?.focus();
    } else if (askedBy.current) {
      (askedBy.current === 'publish'
        ? publishButton
        : discardButton
      ).current?.focus();
      askedBy.current = null;
    }
  }, [asking]);

  const run = (
    step: DraftStep,
    action: (form: FormData) => Promise<ActionResult>,
  ) => {
    const form = new FormData();
    form.set('changeId', draft.id);
    setRunning(step);
    startTransition(async () => {
      let result: ActionResult;
      try {
        result = await action(form);
      } catch {
        result = { ok: false, message: OFFLINE };
      }
      // When it worked these buttons leave the page, and the box takes the
      // focus; only a refusal sends it back to the button that asked.
      if (result.ok) askedBy.current = null;
      setAsking(null);
      setRunning(null);
      onDone(result);
    });
  };

  if (asking) {
    const publish = asking === 'publish';
    return (
      <div
        ref={question}
        tabIndex={-1}
        role="group"
        aria-labelledby="site-draft-question"
        className="mt-4 rounded-lg border border-plasma/30 bg-plasma/[0.06] p-3.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-plasma"
      >
        <p
          id="site-draft-question"
          className="text-sm font-semibold text-silver"
        >
          {publish
            ? autoDeploy
              ? 'This changes your live site. Publish it?'
              : 'This saves the change to your site, and Fee The Developer then puts it live. Publish it?'
            : draft.status === 'waiting'
              ? 'Discard this draft? Fee The Developer will not publish it, and the changes in it are not kept.'
              : 'Discard this draft? The changes in it are not kept.'}
        </p>
        <div className="mt-3 flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={pending}
            aria-busy={pending}
            onClick={() =>
              run(asking, publish ? publishSiteDraft : discardSiteDraft)
            }
            className={cn(buttonClass, publish ? primaryClass : warnClass)}
          >
            {publish
              ? pending
                ? 'Publishing…'
                : 'Yes, publish'
              : pending
                ? 'Discarding…'
                : 'Yes, discard'}
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => setAsking(null)}
            className={cn(buttonClass, quietClass)}
          >
            {publish ? 'Not yet' : 'Keep it'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mt-4 flex flex-wrap gap-2.5">
      {draft.status === 'open' &&
        (publishMode === 'client' ? (
          <button
            ref={publishButton}
            type="button"
            disabled={pending}
            onClick={() => setAsking('publish')}
            className={cn(buttonClass, primaryClass)}
          >
            Publish to my site
          </button>
        ) : (
          <button
            type="button"
            disabled={pending}
            aria-busy={running === 'publish'}
            onClick={() => run('publish', publishSiteDraft)}
            className={cn(buttonClass, primaryClass)}
          >
            {running === 'publish' ? 'Sending…' : 'Send to Fee The Developer'}
          </button>
        ))}
      <button
        ref={discardButton}
        type="button"
        disabled={pending}
        onClick={() => setAsking('discard')}
        className={cn(buttonClass, quietClass)}
      >
        Discard draft
      </button>
    </div>
  );
}

/**
 * Where a client changes their own site: its colors and its pictures, and
 * nothing else. A change is saved as a draft, then published. Anything bigger
 * goes to the studio as a message.
 */
export function SiteEditorBox({ view }: { view: SiteEditorView }) {
  const router = useRouter();
  const [editor, setEditor] = useState<Editor | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');
  // A picture that was refused, said under its own field.
  const [fileProblem, setFileProblem] = useState<{
    name: string;
    message: string;
  } | null>(null);
  const [notice, setNotice] = useState('');
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [files, setFiles] = useState<Record<string, File>>({});
  const [note, setNote] = useState('');
  // One id per attempt, so a retry of the same save makes one draft.
  const submission = useRef('');
  const heading = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const wasOpen = useRef(false);
  const isOpen = editor !== null;

  // Focus follows the editor: into it when it opens, back to the box's
  // heading when it closes, since the button that was pressed is gone.
  useEffect(() => {
    if (isOpen && !wasOpen.current) form.current?.focus();
    if (!isOpen && wasOpen.current) heading.current?.focus();
    wasOpen.current = isOpen;
  }, [isOpen]);

  const say = (result: ActionResult) => {
    setNotice(result.ok ? result.message : '');
    setProblem(result.ok ? '' : result.message);
    if (result.ok) {
      // The draft and its buttons are about to leave the page.
      heading.current?.focus();
      router.refresh();
    }
  };

  const openEditor = async () => {
    setLoading(true);
    setProblem('');
    setNotice('');
    try {
      const response = await fetch('/api/portal/site-editor', {
        cache: 'no-store',
      });
      const body = (await response.json()) as Partial<Editor> & {
        message?: string;
      };
      if (!response.ok || !body.colors || !body.images) {
        setProblem(body.message ?? OFFLINE);
        return;
      }
      setEditor({ colors: body.colors, images: body.images });
      setTyped(Object.fromEntries(body.colors.map((c) => [c.name, c.value])));
      setFiles({});
      setFileProblem(null);
      setNote('');
      submission.current = crypto.randomUUID();
    } catch {
      setProblem(OFFLINE);
    } finally {
      setLoading(false);
    }
  };

  const changedColors = (editor?.colors ?? []).filter(
    (color) =>
      HEX.test(typed[color.name] ?? '') &&
      typed[color.name].toUpperCase() !== color.value,
  );
  const badColors = (editor?.colors ?? []).filter(
    (color) => !HEX.test(typed[color.name] ?? ''),
  );
  const pickedFiles = Object.entries(files);
  const changes = changedColors.length + pickedFiles.length;

  /** True when the file was taken. */
  const pickFile = (image: EditorImage, file: File | undefined): boolean => {
    setProblem('');
    setFileProblem(null);
    if (!file) return false;
    const refuse = (message: string) => {
      setFileProblem({ name: image.name, message });
      return false;
    };
    if (file.size > SITE_EDITOR_LIMITS.imageBytes) {
      return refuse(
        `${file.name} is ${formatBytes(file.size)}. A picture can be up to ${MAX_PICTURE}.`,
      );
    }
    if (!files[image.name] && pickedFiles.length >= SITE_EDITOR_LIMITS.images) {
      return refuse(
        `Replace up to ${SITE_EDITOR_LIMITS.images} pictures in one change. Save this draft and publish it, then change the rest.`,
      );
    }
    setFiles((current) => ({ ...current, [image.name]: file }));
    return true;
  };

  const saveDraft = async () => {
    if (!editor || changes === 0 || badColors.length > 0) return;
    setSaving(true);
    setProblem('');
    const form = new FormData();
    form.set('submissionId', submission.current);
    form.set(
      'colors',
      JSON.stringify(
        changedColors.map((color) => ({
          name: color.name,
          from: color.value,
          to: typed[color.name].toUpperCase(),
        })),
      ),
    );
    for (const [name, file] of pickedFiles) form.set(`image:${name}`, file);
    form.set('note', note);
    try {
      const response = await fetch('/api/portal/site-editor', {
        method: 'POST',
        body: form,
      });
      const body = (await response.json().catch(() => ({}))) as {
        message?: string;
      };
      if (!response.ok) {
        setProblem(body.message ?? OFFLINE);
        return;
      }
      setEditor(null);
      setNotice(
        view.publishMode === 'client'
          ? 'Draft saved. Publish it when you are ready.'
          : 'Draft saved. Send it to Fee The Developer when you are ready.',
      );
      router.refresh();
    } catch {
      setProblem(OFFLINE);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      id="site-editor"
      aria-labelledby="site-editor-heading"
      className="scroll-mt-20 rounded-xl border border-white/[0.08] bg-card/85 p-6 backdrop-blur-md"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className={labelClass}>Site editor</p>
          <h2
            ref={heading}
            tabIndex={-1}
            id="site-editor-heading"
            className="mt-1 font-display text-lg font-semibold text-silver focus:outline-none focus-visible:ring-2 focus-visible:ring-plasma"
          >
            Change your site
          </h2>
        </div>
        <a
          href={view.siteUrl}
          target="_blank"
          rel="noreferrer"
          className={cn(buttonClass, quietClass)}
        >
          <span>
            Open my site
            <span className="sr-only"> (opens in a new tab)</span>
          </span>
          <ExternalLinkIcon className="h-4 w-4" />
        </a>
      </div>
      <p className="mt-2 text-sm leading-6 text-slate-300">
        Change your site&apos;s colors and replace its pictures here.{' '}
        {view.publishMode === 'client'
          ? 'Save a draft, then publish it yourself.'
          : 'Save a draft, then send it to Fee The Developer to publish.'}
      </p>

      <p role="status" aria-live="polite" className="mt-3 text-sm text-emerald">
        {notice && (
          <span className="flex items-start gap-2">
            <CheckCircleIcon className="mt-0.5 h-4 w-4 shrink-0" />
            {notice}
          </span>
        )}
      </p>
      {/* While the editor is open, what went wrong is said beside Save. */}
      {problem && !editor && (
        <p role="alert" className="mt-1 text-sm text-coral">
          {problem}
        </p>
      )}

      {!view.ready ? (
        <p className="mt-3 rounded-lg border border-white/10 bg-void/70 p-3.5 text-sm leading-6 text-slate-300">
          Fee The Developer is connecting your site. You will be able to change
          colors and pictures here soon.
        </p>
      ) : view.draft ? (
        <div className="mt-3 rounded-lg border border-white/10 bg-void/70 p-4">
          <h3 className="text-sm font-semibold text-silver">
            {view.draft.status === 'waiting'
              ? 'With Fee The Developer to publish'
              : 'Your draft'}
          </h3>
          <p className="mt-0.5 text-xs text-muted">
            Saved {formatDay(dayIn(new Date(view.draft.createdAt)))}
          </p>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm leading-6 text-slate-300">
            {view.draft.lines.map((line) => (
              <li key={line} className="break-words">
                {line}
              </li>
            ))}
          </ul>
          {view.draft.note && (
            <p className="mt-2 break-words text-sm text-muted">
              Note: {view.draft.note}
            </p>
          )}
          <DraftButtons
            draft={view.draft}
            publishMode={view.publishMode}
            autoDeploy={view.autoDeploy}
            onDone={say}
          />
          <p className="mt-3 text-xs leading-5 text-muted">
            One draft at a time. Publish or discard this one to make another
            change.
          </p>
        </div>
      ) : !editor ? (
        <button
          type="button"
          disabled={loading}
          aria-busy={loading}
          onClick={openEditor}
          className={cn(buttonClass, primaryClass, 'mt-3')}
        >
          {loading ? 'Reading your site…' : 'Open the editor'}
        </button>
      ) : (
        <form
          ref={form}
          tabIndex={-1}
          aria-label="Colors and pictures on your site"
          className="mt-4 space-y-6 focus:outline-none"
          onSubmit={(event) => {
            event.preventDefault();
            void saveDraft();
          }}
        >
          <fieldset>
            <legend className={labelClass}>Colors</legend>
            {editor.colors.length === 0 ? (
              <p className="mt-2 text-sm text-muted">
                Your site has no colors that can be changed here.
              </p>
            ) : (
              <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                {editor.colors.map((color) => {
                  const value = typed[color.name] ?? color.value;
                  const valid = HEX.test(value);
                  const id = `site-color-${color.name}`;
                  return (
                    <li
                      key={color.name}
                      className="rounded-lg border border-white/10 bg-void/70 p-3"
                    >
                      <label
                        htmlFor={id}
                        className="text-sm font-semibold text-silver"
                      >
                        {color.label}
                      </label>
                      <div className="mt-2 flex items-center gap-2.5">
                        <input
                          type="color"
                          aria-label={`${color.label}, pick a color`}
                          value={(valid ? value : color.value).toLowerCase()}
                          onChange={(event) =>
                            setTyped((current) => ({
                              ...current,
                              [color.name]: event.target.value.toUpperCase(),
                            }))
                          }
                          className="h-11 w-11 shrink-0 cursor-pointer rounded-lg border border-white/15 bg-void p-1"
                        />
                        <input
                          id={id}
                          type="text"
                          inputMode="text"
                          autoComplete="off"
                          spellCheck={false}
                          maxLength={20}
                          value={value}
                          aria-invalid={!valid}
                          aria-describedby={`${id}-hint`}
                          onChange={(event) =>
                            setTyped((current) => ({
                              ...current,
                              [color.name]: typedColor(event.target.value),
                            }))
                          }
                          className={cn(
                            inputClass,
                            !valid && 'border-coral focus:border-coral',
                          )}
                        />
                      </div>
                      <p
                        id={`${id}-hint`}
                        className="mt-1.5 text-xs text-muted"
                      >
                        {valid ? (
                          <>On your site now: {color.value}</>
                        ) : (
                          <span className="text-coral">
                            Use a # and six letters or numbers, like{' '}
                            {color.value}.
                          </span>
                        )}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </fieldset>

          <fieldset>
            <legend className={labelClass}>Pictures</legend>
            {editor.images.length === 0 ? (
              <p className="mt-2 text-sm text-muted">
                Your site has no pictures that can be replaced here.
              </p>
            ) : (
              <>
                <p className="mt-2 text-sm leading-6 text-slate-300">
                  A new picture takes the place of the old one everywhere it
                  shows. Keep the same type and about the same shape. Up to{' '}
                  {MAX_PICTURE} each.
                </p>
                <ul className="mt-3 space-y-2.5">
                  {editor.images.map((image) => {
                    const picked = files[image.name];
                    const id = `site-image-${image.name}`;
                    const refused =
                      fileProblem?.name === image.name
                        ? fileProblem.message
                        : '';
                    return (
                      <li
                        key={image.name}
                        className="rounded-lg border border-white/10 bg-void/70 p-3.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="min-w-0 break-all text-sm font-semibold text-silver">
                            {image.name}
                            <span className="ml-2 font-mono text-xs font-normal text-muted">
                              {IMAGE_KIND_LABELS[image.kind]} ·{' '}
                              {formatBytes(image.bytes)}
                            </span>
                          </p>
                          <a
                            href={image.url}
                            target="_blank"
                            rel="noreferrer"
                            className={cn(linkClass, 'text-sm')}
                          >
                            See it now
                            <span className="sr-only">
                              : {image.name} (opens in a new tab)
                            </span>
                          </a>
                        </div>
                        <label
                          htmlFor={id}
                          className="mt-3 block text-xs font-medium text-slate-300"
                        >
                          New {IMAGE_KIND_LABELS[image.kind]} picture for{' '}
                          {image.name}
                        </label>
                        <input
                          id={id}
                          type="file"
                          accept={IMAGE_ACCEPT[image.kind]}
                          aria-invalid={refused ? true : undefined}
                          aria-describedby={
                            refused ? `${id}-problem` : undefined
                          }
                          onChange={(event) => {
                            // A refused file does not stay in the field.
                            if (!pickFile(image, event.target.files?.[0])) {
                              event.target.value = '';
                            }
                          }}
                          className="mt-1.5 block w-full text-sm text-slate-300 file:mr-3 file:min-h-11 file:cursor-pointer file:rounded-lg file:border file:border-white/15 file:bg-transparent file:px-3.5 file:text-sm file:font-semibold file:text-silver hover:file:border-plasma/50"
                        />
                        {refused && (
                          <p
                            id={`${id}-problem`}
                            role="alert"
                            className="mt-2 text-sm text-coral"
                          >
                            {refused}
                          </p>
                        )}
                        {picked && (
                          <p className="mt-2 flex flex-wrap items-center gap-3 text-sm text-emerald">
                            <span className="min-w-0 break-all">
                              Ready: {picked.name} ({formatBytes(picked.size)})
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                const field = document.getElementById(id);
                                if (field instanceof HTMLInputElement) {
                                  field.value = '';
                                  // This button is about to leave the page.
                                  field.focus();
                                }
                                setFiles((current) => {
                                  const next = { ...current };
                                  delete next[image.name];
                                  return next;
                                });
                              }}
                              className={cn(linkClass, 'min-h-11 text-sm')}
                            >
                              Keep the old one
                              <span className="sr-only"> for {image.name}</span>
                            </button>
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </fieldset>

          <div>
            <label
              htmlFor="site-editor-note"
              className="text-sm font-medium text-slate-200"
            >
              Note <span className="font-normal text-muted">(optional)</span>
            </label>
            <input
              id="site-editor-note"
              type="text"
              value={note}
              maxLength={SITE_EDITOR_LIMITS.note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Why you are changing it"
              className={cn(inputClass, 'mt-1.5 font-sans')}
            />
          </div>

          {problem && (
            <p role="alert" className="text-sm text-coral">
              {problem}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="submit"
              disabled={saving || changes === 0 || badColors.length > 0}
              aria-busy={saving}
              className={cn(buttonClass, primaryClass)}
            >
              {saving ? 'Saving your draft…' : 'Save draft'}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setEditor(null);
                setProblem('');
                setFileProblem(null);
              }}
              className={cn(buttonClass, quietClass)}
            >
              Close without saving
            </button>
            <p
              className={cn(
                'text-sm',
                badColors.length > 0 ? 'text-coral' : 'text-muted',
              )}
            >
              {badColors.length > 0
                ? `${badColors[0].label} is not a color yet. Fix it to save.`
                : changes === 0
                  ? 'Nothing changed yet.'
                  : `${changes} ${changes === 1 ? 'change' : 'changes'} to save.`}
            </p>
          </div>
        </form>
      )}

      {view.history.length > 0 && (
        <details className="mt-4">
          <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold text-plasma hover:text-silver focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma">
            Earlier changes ({view.history.length})
          </summary>
          <ul className="mt-1 divide-y divide-white/[0.07]">
            {view.history.map((item) => (
              <li key={item.id} className="py-2.5 text-sm text-slate-300">
                <p
                  className={cn(
                    'font-semibold',
                    item.status === 'published'
                      ? 'text-emerald'
                      : 'text-slate-300',
                  )}
                >
                  {statusText[item.status]}
                  <span className="ml-2 font-normal text-muted">
                    {formatDay(dayIn(new Date(item.at)))}
                  </span>
                </p>
                <p className="mt-0.5 break-words text-muted">
                  {item.lines.join(' · ')}
                </p>
              </li>
            ))}
          </ul>
        </details>
      )}

      <p className="mt-4 text-xs leading-5 text-muted">
        Need something else changed, such as words, a new page or a new feature?
        That goes to Fee The Developer.{' '}
        <a href="#messages" className={linkClass}>
          Send a message
        </a>
      </p>
    </section>
  );
}
