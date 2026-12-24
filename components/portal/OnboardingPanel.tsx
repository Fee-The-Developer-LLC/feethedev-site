'use client';

import { startOnboarding } from '@/app/dashboard/onboarding-actions';
import { PortalForm, fieldClass, portalLabelClass } from './PortalForm';

/**
 * Self-serve setup for a signed-in account with no client workspace yet.
 * Sending it creates the workspace, the first project and a welcome note.
 */
export function OnboardingPanel({
  services,
  defaultName,
  email,
}: {
  services: readonly string[];
  defaultName: string;
  email: string | null;
}) {
  return (
    <section
      id="get-started"
      aria-labelledby="get-started-heading"
      className="aether-card scroll-mt-20 rounded-xl border-white/[0.09] bg-card/90 p-6"
    >
      <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-plasma">
        Get started
      </p>
      <h2
        id="get-started-heading"
        className="mt-1.5 font-display text-xl font-semibold text-silver"
      >
        Set up your client workspace
      </h2>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-300">
        Requests, files, messages and scheduling with Fee The Developer all run
        through this dashboard. Tell us what you need and your workspace opens
        right away{email ? ` for ${email}` : ''}.
      </p>
      <PortalForm
        action={startOnboarding}
        submitLabel="Set up my workspace"
        busyLabel="Setting up…"
        variant="plasma"
        className="mt-5"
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
            Business name (optional)
            <input
              name="company"
              maxLength={200}
              autoComplete="organization"
              className={fieldClass}
            />
          </label>
          <label className={portalLabelClass}>
            What you need
            <select
              name="service"
              required
              defaultValue=""
              className={fieldClass}
            >
              <option value="" disabled>
                Pick one
              </option>
              {services.map((service) => (
                <option key={service} value={service}>
                  {service}
                </option>
              ))}
            </select>
          </label>
          <label className={portalLabelClass}>
            Current website (optional)
            <input
              name="siteUrl"
              type="url"
              inputMode="url"
              maxLength={500}
              placeholder="https://"
              className={fieldClass}
            />
          </label>
        </div>
        <label className={portalLabelClass}>
          Timeline (optional)
          <input
            name="timeline"
            maxLength={120}
            placeholder="For example: before March"
            className={fieldClass}
          />
        </label>
        <label className="flex items-start gap-2.5 text-sm text-slate-300">
          <input
            type="checkbox"
            name="veteran"
            className="mt-1 h-4 w-4 accent-[#00f0ff]"
          />
          <span>
            I&apos;m a veteran or my business is veteran-owned (30% off). We
            email you how to verify; never upload proof here.
          </span>
        </label>
        <label className={portalLabelClass}>
          What should change, and who is it for?
          <textarea
            name="goals"
            required
            minLength={20}
            maxLength={5000}
            rows={5}
            className={fieldClass}
          />
        </label>
      </PortalForm>
    </section>
  );
}
