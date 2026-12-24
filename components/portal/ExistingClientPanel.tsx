'use client';

import { requestClientLink } from '@/app/dashboard/onboarding-actions';
import { PortalForm, fieldClass, portalLabelClass } from './PortalForm';

/**
 * For people who already work with Fee The Developer but have no workspace on
 * this sign-in yet. Sending it alerts the studio; nothing is created or
 * charged, and the studio connects the existing workspace after checking who
 * it is.
 */
export function ExistingClientPanel({
  defaultName,
  email,
}: {
  defaultName: string;
  email: string | null;
}) {
  return (
    <section
      id="existing-client"
      aria-labelledby="existing-client-heading"
      className="scroll-mt-20 rounded-xl border border-white/[0.08] bg-card/85 p-6 backdrop-blur-md"
    >
      <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
        Already a client?
      </p>
      <h2
        id="existing-client-heading"
        className="mt-1.5 font-display text-lg font-semibold text-silver"
      >
        I already work with Fee The Developer
      </h2>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-300">
        Skip the setup form below. Send this and Fee The Developer connects your
        existing workspace{email ? ` to ${email}` : ''}. There is no charge and
        no consultation to book.
      </p>
      <PortalForm
        action={requestClientLink}
        submitLabel="Connect my workspace"
        busyLabel="Sending…"
        className="mt-4"
        resetOnSuccess={false}
      >
        <div className="grid gap-3.5 sm:grid-cols-2">
          <label className={portalLabelClass}>
            Your name
            <input
              name="displayName"
              required
              maxLength={200}
              defaultValue={defaultName}
              autoComplete="name"
              className={fieldClass}
            />
          </label>
          <label className={portalLabelClass}>
            Business or project name (optional)
            <input
              name="company"
              maxLength={200}
              autoComplete="organization"
              className={fieldClass}
            />
          </label>
        </div>
        <label className={portalLabelClass}>
          Anything that helps us find your project (optional)
          <textarea
            name="note"
            maxLength={1000}
            rows={3}
            className={fieldClass}
          />
        </label>
      </PortalForm>
    </section>
  );
}

/** Shown in place of both forms once the request is sent. */
export function LinkPendingPanel({ email }: { email: string | null }) {
  return (
    <section
      aria-labelledby="link-pending-heading"
      className="aether-card rounded-xl border-white/[0.09] bg-card/90 p-6"
    >
      <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-plasma">
        Request sent
      </p>
      <h2
        id="link-pending-heading"
        className="mt-1.5 font-display text-xl font-semibold text-silver"
      >
        Fee The Developer is connecting your workspace
      </h2>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-300">
        Your projects, messages and booking appear here once your workspace is
        connected{email ? ` to ${email}` : ''}. Refresh this page later to
        check.
      </p>
    </section>
  );
}
