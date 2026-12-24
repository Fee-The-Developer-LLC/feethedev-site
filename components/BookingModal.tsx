'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { siteConfig } from '@/lib/site-config';

/** Scheduling and requests happen only inside the client dashboard. */
const DASHBOARD_BOOKING = '/dashboard#book-time';
const signUpHref = `/sign-up?redirect_url=${encodeURIComponent('/dashboard#get-started')}`;

export function BookingModal({
  className = '',
  label = 'Book now',
}: {
  className?: string;
  label?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const dialogId = useId().replace(/:/g, '');
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  function closeDialog() {
    setOpen(false);
    triggerRef.current?.focus();
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        className={
          className ||
          'rounded-full border border-greenglow/40 px-4 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-white transition hover:bg-greenglow/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-greenglow'
        }
        aria-haspopup="dialog"
      >
        {label}
      </button>
      <dialog
        ref={dialogRef}
        aria-labelledby={`${dialogId}-title`}
        aria-describedby={`${dialogId}-description`}
        onCancel={() => setOpen(false)}
        onClose={() => setOpen(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) closeDialog();
        }}
        className="m-auto max-h-[92svh] w-[min(94vw,46rem)] overflow-y-auto rounded-[1.75rem] border border-white/15 bg-[#0b1018] p-0 text-white shadow-[0_28px_100px_rgba(0,0,0,0.65)] backdrop:bg-black/75 backdrop:backdrop-blur-sm"
      >
        <div className="relative p-7 sm:p-9">
          <button
            type="button"
            onClick={closeDialog}
            className="absolute right-5 top-5 grid h-11 w-11 place-items-center rounded-full border border-white/15 text-xl text-slate-300 transition hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-greenglow"
            aria-label="Close"
          >
            <span aria-hidden="true">×</span>
          </button>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-greenglow">
            Paid consultation
            {siteConfig.consultationPrice
              ? ` · ${siteConfig.consultationPrice}`
              : ''}
          </p>
          <h2
            id={`${dialogId}-title`}
            className="mt-4 max-w-sm pr-8 text-3xl font-semibold text-white"
          >
            Book from your client dashboard.
          </h2>
          <p
            id={`${dialogId}-description`}
            className="mt-3 max-w-md text-sm leading-6 text-slate-300"
          >
            Every consultation, request and message with Fee The Developer runs
            through your client dashboard. Create your free account, tell us
            what you need, and pick a consultation time right there. The
            booking page takes payment when you book.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link
              href={signUpHref}
              className="inline-flex min-h-12 items-center justify-center rounded-full bg-gradient-to-r from-electric to-greenglow px-6 py-3 text-sm font-bold uppercase tracking-[0.13em] text-[#05070b] transition hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
            >
              Create my client account
            </Link>
            <Link
              href={DASHBOARD_BOOKING}
              className="inline-flex min-h-12 items-center justify-center rounded-full border border-white/20 px-6 py-3 text-sm font-bold uppercase tracking-[0.13em] text-white transition hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
            >
              I already have one
            </Link>
          </div>
          <p className="mt-4 text-xs leading-5 text-slate-500">
            Current clients book client time and send requests from the same
            dashboard.
          </p>
        </div>
      </dialog>
    </>
  );
}
