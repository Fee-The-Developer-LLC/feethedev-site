import type { Metadata } from 'next';
import Link from 'next/link';
import { AccessHelpForm } from '@/components/AccessHelpForm';
import { AuthShell } from '@/components/AuthShell';

export const metadata: Metadata = {
  title: "Can't sign in?",
  robots: { index: false, follow: false },
};

export default function AccessHelpPage() {
  return (
    <AuthShell
      title="Can't sign in?"
      description="Your client dashboard is the one place for requests, scheduling and messages with Fee The Developer. If you can't get in, we'll help you back in."
    >
      <section
        aria-labelledby="access-help-heading"
        className="w-full max-w-lg rounded-xl border border-white/[0.09] bg-card/90 p-6 backdrop-blur-md"
      >
        <h2
          id="access-help-heading"
          className="font-display text-lg font-semibold text-silver"
        >
          Try these first
        </h2>
        <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm leading-6 text-slate-300">
          <li>
            On the{' '}
            <Link href="/sign-in" className="text-plasma underline">
              sign-in page
            </Link>
            , use the same email or Google account you signed up with.
          </li>
          <li>
            Pick &quot;Forgot password?&quot; or &quot;Use another method&quot;
            to get a sign-in code by email.
          </li>
        </ol>
        <p className="mt-4 text-sm leading-6 text-slate-300">
          Still locked out, lost access to that email, or see a paused
          workspace? Send this and Fee The Developer will reply to the email you
          give.
        </p>
        <AccessHelpForm />
      </section>
    </AuthShell>
  );
}
