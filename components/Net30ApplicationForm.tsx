'use client';

import { FormEvent, useRef, useState } from 'react';
import {
  NET30_BUSINESS_TYPES,
  NET30_FILE_TYPES,
  NET30_LIMITS,
  NET30_SERVICES,
} from '@/lib/net30';
import { siteConfig } from '@/lib/site-config';

const fieldClass =
  'w-full rounded-2xl border border-white/10 bg-black/35 px-4 py-3 text-white outline-none transition placeholder:text-slate-500 focus:border-greenglow/60 focus:ring-2 focus:ring-greenglow/20 aria-[invalid=true]:border-red-400';
const idFieldClass = `${fieldClass} font-mono tracking-wider`;

type Received = { reference: string; decisionDueAt: string };
type Errors = Record<string, string>;

function formatDuns(raw: string) {
  const d = raw.replace(/\D/g, '').slice(0, 9);
  return [d.slice(0, 2), d.slice(2, 5), d.slice(5)].filter(Boolean).join('-');
}

function formatEin(raw: string) {
  const d = raw.replace(/\D/g, '').slice(0, 9);
  return d.length > 2 ? `${d.slice(0, 2)}-${d.slice(2)}` : d;
}

const FIELD_MESSAGES: Record<string, string> = {
  businessName: 'Enter your legal business name.',
  businessType: 'Choose a business type.',
  services: 'Choose the services you will buy.',
  businessId: 'Enter a DUNS number or an EIN.',
  duns: 'A DUNS number has 9 digits.',
  ein: 'An EIN has 9 digits, like 12-3456789.',
  contactName: 'Enter your name.',
  email: 'Enter a valid email, like name@company.com.',
  document: 'Use a PDF, PNG or JPG under 10 MB.',
};

export function Net30ApplicationForm() {
  const [submissionId] = useState(() => crypto.randomUUID());
  const [duns, setDuns] = useState('');
  const [ein, setEin] = useState('');
  const [fileName, setFileName] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [sending, setSending] = useState(false);
  const [received, setReceived] = useState<Received | null>(null);
  const [failed, setFailed] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  function pickFile(file: File | undefined) {
    setErrors((e) => ({ ...e, document: '' }));
    if (!file) return setFileName('');
    const okType = /\.(pdf|png|jpe?g)$/i.test(file.name);
    if (!okType || file.size > NET30_LIMITS.fileBytes) {
      if (fileRef.current) fileRef.current.value = '';
      setFileName('');
      return setErrors((e) => ({ ...e, document: FIELD_MESSAGES.document }));
    }
    setFileName(file.name);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const found: Errors = {};
    const need = (key: string, ok: boolean) => {
      if (!ok) found[key] = FIELD_MESSAGES[key];
    };
    const text = (k: string) => String(data.get(k) ?? '').trim();
    const d = duns.replace(/\D/g, '');
    const e = ein.replace(/\D/g, '');
    need('businessName', Boolean(text('businessName')));
    need('services', Boolean(text('services')));
    need('businessType', Boolean(text('businessType')));
    need('contactName', Boolean(text('contactName')));
    need('email', /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text('email')));
    if (!d && !e) found.businessId = FIELD_MESSAGES.businessId;
    if (d && d.length !== 9) found.duns = FIELD_MESSAGES.duns;
    if (e && e.length !== 9) found.ein = FIELD_MESSAGES.ein;
    if (errors.document) found.document = errors.document;
    if (data.get('authorized') !== 'yes') {
      found.authorized = 'Confirm you are authorized to apply.';
    }
    setErrors(found);
    setFailed(false);
    const first = Object.keys(found)[0];
    if (first) {
      form
        .querySelector<HTMLElement>(
          `[name="${first === 'businessId' ? 'duns' : first}"]`,
        )
        ?.focus();
      return;
    }

    data.set('submissionId', submissionId);
    data.set('duns', d);
    data.set('ein', e);
    data.delete('authorized');
    setSending(true);
    try {
      const response = await fetch('/api/net30', {
        method: 'POST',
        body: data,
      });
      if (response.status === 400) {
        const body = (await response.json()) as { fields?: string[] };
        const next: Errors = {};
        for (const field of body.fields ?? []) {
          next[field] = FIELD_MESSAGES[field] ?? 'Check this field.';
        }
        setErrors(next);
        return;
      }
      if (!response.ok) throw new Error('not_received');
      const body = (await response.json()) as Partial<Received>;
      if (!body.reference || !body.decisionDueAt) throw new Error('bad_reply');
      setReceived({
        reference: body.reference,
        decisionDueAt: body.decisionDueAt,
      });
    } catch {
      setFailed(true);
    } finally {
      setSending(false);
    }
  }

  if (received) {
    const by = new Date(received.decisionDueAt).toLocaleString(undefined, {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
    return (
      <div
        className="space-y-5 rounded-[2rem] border border-greenglow/30 bg-greenglow/10 p-7"
        role="status"
      >
        <h2 className="text-3xl font-semibold text-white">
          Application received
        </h2>
        <p className="font-mono text-xl text-greenglow">{received.reference}</p>
        <p className="text-slate-200">
          Fee The Developer LLC will email you a decision by {by}. Keep your
          reference ID. If we need another document, we will email you before
          that deadline.
        </p>
      </div>
    );
  }

  const err = (key: string) =>
    errors[key] ? (
      <span className="block text-sm text-red-300" role="alert">
        {errors[key]}
      </span>
    ) : null;

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      className="grid gap-6 rounded-[2rem] border border-white/10 bg-white/[0.04] p-6 sm:p-8"
      encType="multipart/form-data"
    >
      <input
        className="hidden"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
      />

      <div className="grid gap-5 sm:grid-cols-2">
        <label className="space-y-2 text-sm text-slate-200 sm:col-span-2">
          Legal business name
          <input
            className={fieldClass}
            name="businessName"
            autoComplete="organization"
            maxLength={NET30_LIMITS.businessName}
            aria-invalid={Boolean(errors.businessName)}
          />
          {err('businessName')}
        </label>
        <label className="space-y-2 text-sm text-slate-200">
          Trade name, if different
          <input
            className={fieldClass}
            name="tradeName"
            maxLength={NET30_LIMITS.tradeName}
          />
        </label>
        <label className="space-y-2 text-sm text-slate-200">
          Business type
          <select
            className={fieldClass}
            name="businessType"
            defaultValue=""
            aria-invalid={Boolean(errors.businessType)}
          >
            <option value="" disabled>
              Choose one
            </option>
            {NET30_BUSINESS_TYPES.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          {err('businessType')}
        </label>
        <label className="space-y-2 text-sm text-slate-200 sm:col-span-2">
          Services you will buy on Net 30
          <select
            className={fieldClass}
            name="services"
            defaultValue=""
            aria-invalid={Boolean(errors.services)}
          >
            <option value="" disabled>
              Choose one
            </option>
            {NET30_SERVICES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
          {err('services')}
        </label>
      </div>

      <fieldset className="grid gap-5 rounded-2xl border border-white/10 bg-black/20 p-5 sm:grid-cols-2">
        <legend className="px-2 text-sm text-slate-200">
          Business ID. Enter at least one; both speeds up verification.
        </legend>
        <label className="space-y-2 text-sm text-slate-200">
          DUNS number
          <input
            className={idFieldClass}
            name="duns"
            inputMode="numeric"
            autoComplete="off"
            placeholder="12-345-6789"
            value={duns}
            onChange={(e) => setDuns(formatDuns(e.target.value))}
            aria-invalid={Boolean(errors.duns || errors.businessId)}
          />
          {err('duns')}
        </label>
        <label className="space-y-2 text-sm text-slate-200">
          EIN
          <input
            className={idFieldClass}
            name="ein"
            inputMode="numeric"
            autoComplete="off"
            placeholder="12-3456789"
            value={ein}
            onChange={(e) => setEin(formatEin(e.target.value))}
            aria-invalid={Boolean(errors.ein || errors.businessId)}
          />
          {err('ein')}
        </label>
        <div className="sm:col-span-2">{err('businessId')}</div>
      </fieldset>

      <div className="grid gap-5 sm:grid-cols-2">
        <label className="space-y-2 text-sm text-slate-200">
          Your name
          <input
            className={fieldClass}
            name="contactName"
            autoComplete="name"
            maxLength={NET30_LIMITS.contactName}
            aria-invalid={Boolean(errors.contactName)}
          />
          {err('contactName')}
        </label>
        <label className="space-y-2 text-sm text-slate-200">
          Your role
          <input
            className={fieldClass}
            name="contactRole"
            autoComplete="organization-title"
            maxLength={NET30_LIMITS.contactRole}
          />
        </label>
        <label className="space-y-2 text-sm text-slate-200">
          Work email
          <input
            className={fieldClass}
            name="email"
            type="email"
            autoComplete="email"
            maxLength={NET30_LIMITS.email}
            aria-invalid={Boolean(errors.email)}
          />
          {err('email')}
        </label>
        <label className="space-y-2 text-sm text-slate-200">
          Phone
          <input
            className={fieldClass}
            name="phone"
            type="tel"
            autoComplete="tel"
            maxLength={NET30_LIMITS.phone}
          />
        </label>
      </div>

      <label className="space-y-2 text-sm text-slate-200">
        Supporting document (optional)
        <span className="block text-xs text-slate-400">
          An IRS EIN confirmation letter or a D&amp;B record helps us verify
          faster. PDF, PNG or JPG, up to 10 MB.
        </span>
        <input
          ref={fileRef}
          className={fieldClass}
          name="document"
          type="file"
          accept={Object.values(NET30_FILE_TYPES)
            .map((x) => `.${x}`)
            .concat('.jpeg')
            .join(',')}
          onChange={(e) => pickFile(e.target.files?.[0])}
          aria-invalid={Boolean(errors.document)}
        />
        {fileName ? (
          <span className="block text-xs text-slate-400">{fileName}</span>
        ) : null}
        {err('document')}
      </label>

      <label className="flex items-start gap-3 text-sm leading-6 text-slate-200">
        <input
          type="checkbox"
          name="authorized"
          value="yes"
          className="mt-1 h-4 w-4 accent-greenglow"
        />
        <span>
          I am authorized to apply for this business, and the details above are
          accurate. Fee The Developer LLC will use them only to review this
          application.
        </span>
      </label>
      {err('authorized')}

      {failed ? (
        <p className="text-sm text-red-300" role="alert">
          We could not save your application. Check your connection and submit
          again, or email {siteConfig.email}.
        </p>
      ) : null}

      <button
        type="submit"
        disabled={sending}
        className="rounded-full bg-white px-6 py-3 font-semibold text-black transition hover:bg-cyan focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-greenglow disabled:opacity-60"
      >
        {sending ? 'Submitting' : 'Submit application'}
      </button>
      <p className="text-xs text-slate-400">
        The 48-hour decision starts when your application is complete. Approval
        is not guaranteed.
      </p>
    </form>
  );
}
