'use client';

import { requestAccessHelp } from '@/app/access-help/actions';
import {
  PortalForm,
  fieldClass,
  portalLabelClass,
} from '@/components/portal/PortalForm';

export function AccessHelpForm() {
  return (
    <PortalForm
      action={requestAccessHelp}
      submitLabel="Send to Fee The Developer"
      busyLabel="Sending…"
      variant="plasma"
      className="mt-6"
      resetOnSuccess={false}
    >
      <div className="grid gap-3.5 sm:grid-cols-2">
        <label className={portalLabelClass}>
          Your name
          <input
            name="name"
            required
            maxLength={200}
            autoComplete="name"
            className={fieldClass}
          />
        </label>
        <label className={portalLabelClass}>
          Email you use with Fee The Developer
          <input
            name="email"
            type="email"
            required
            maxLength={320}
            autoComplete="email"
            className={fieldClass}
          />
        </label>
      </div>
      <label className={portalLabelClass}>
        What happens when you try to sign in?
        <textarea
          name="issue"
          required
          minLength={10}
          maxLength={2000}
          rows={4}
          className={fieldClass}
        />
      </label>
      <label aria-hidden="true" className="hidden">
        Website
        <input name="website" tabIndex={-1} autoComplete="off" />
      </label>
    </PortalForm>
  );
}
