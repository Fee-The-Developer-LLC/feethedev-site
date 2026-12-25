import type { Metadata } from 'next';
import { InteriorHero } from '@/components/InteriorHero';
import { BookingModal } from '@/components/BookingModal';
import Link from 'next/link';
import { Body, H2, Section } from '@/components/ui';
import { intakeServices, veteranDiscount } from '@/lib/catalog';
import { normalizePromotionCode } from '@/lib/promotions';

export const metadata: Metadata = {
  title: 'Start Your Build',
  description:
    'Tell Fee The Developer what you want to build or improve across websites, software, and automation.',
  alternates: { canonical: '/start' },
};

export default async function StartPage({
  searchParams,
}: {
  searchParams: Promise<{
    promo?: string | string[];
    service?: string | string[];
    veteran?: string | string[];
    plan?: string | string[];
  }>;
}) {
  const query = await searchParams;
  const one = (value?: string | string[]) =>
    Array.isArray(value) ? value[0] : value;
  const initialPromotionCode = normalizePromotionCode(query.promo) ?? '';
  const initialService =
    intakeServices.find((service) => service.slug === one(query.service))
      ?.name ?? '';

  return (
    <main id="main-content" className="min-h-screen bg-background">
      <InteriorHero
        eyebrow="Fee The Developer / Start a project"
        title={
          <>
            Let&apos;s build{' '}
            <span className="ftd-gradient-text">what&apos;s next.</span>
          </>
        }
        description="Tell us about the goal, the people it serves, and what is getting in the way. It all starts in your client dashboard."
        actions={[
          { label: 'Start in the dashboard', href: '#project-details' },
          { label: 'See services', href: '/services', secondary: true },
        ]}
      />
      <Section id="project-details" className="scroll-mt-24 bg-background">
        <div className="grid gap-10 lg:grid-cols-[0.7fr_1.3fr] lg:items-start">
          <div className="space-y-5 lg:sticky lg:top-24">
            <p className="status-chip">Project details</p>
            <H2 className="text-3xl sm:text-4xl">
              Start with the problem you want to solve.
            </H2>
            <Body>
              Tell us what should change, who will use it, and when you hope to
              move. A rough idea is enough to begin.
            </Body>
            <div className="glass-panel space-y-3 p-6 text-sm leading-6 text-slate-300">
              <p>Website, software, and automation projects are all welcome.</p>
              <p>
                Veterans and veteran-owned businesses get{' '}
                {veteranDiscount.percentOff}% off every price. Tick the box in
                your dashboard setup and we will email you how to verify; proof
                is never uploaded here.
              </p>
              <p>Prefer to talk first? Book a $49 consultation.</p>
              <div className="flex flex-wrap items-center gap-4">
                <BookingModal className="rounded-full border border-greenglow/40 px-4 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-white transition hover:bg-greenglow/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-greenglow" />
              </div>
            </div>
          </div>
          <div className="glass-panel space-y-5 p-6 sm:p-8">
            <p className="status-chip">Client dashboard</p>
            <h3 className="text-2xl font-semibold text-white">
              Every project starts in your client dashboard.
            </h3>
            <p className="text-sm leading-6 text-slate-300">
              Create your free account, tell us what you want to build
              {initialService ? ` (you picked ${initialService})` : ''}, and
              your workspace opens right away. Requests, files, messages,
              payments and your consultation booking all live there.
            </p>
            <ol className="list-decimal space-y-1.5 pl-5 text-sm leading-6 text-slate-300">
              <li>Create your account with your email or Google.</li>
              <li>Tell us what you need in the setup form.</li>
              <li>Book your $49 consultation from the same page.</li>
            </ol>
            <div className="flex flex-wrap gap-3">
              <Link
                href={`/sign-up?redirect_url=${encodeURIComponent('/dashboard#get-started')}`}
                className="pill-primary"
              >
                Create my client account
              </Link>
              <Link
                href="/dashboard"
                className="inline-flex min-h-11 items-center rounded-full border border-white/20 px-5 text-sm font-semibold text-white hover:bg-white/[0.08]"
              >
                Open my dashboard
              </Link>
            </div>
            {initialPromotionCode && (
              <p className="text-xs text-slate-400">
                Keep your code {initialPromotionCode}: enter it at checkout.
              </p>
            )}
          </div>
        </div>
      </Section>
    </main>
  );
}
