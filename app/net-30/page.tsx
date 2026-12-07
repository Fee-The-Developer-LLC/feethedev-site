import type { Metadata } from 'next';
import { InteriorHero } from '@/components/InteriorHero';
import { Net30ApplicationForm } from '@/components/Net30ApplicationForm';
import { Body, H2, Section } from '@/components/ui';
import { DECISION_HOURS } from '@/lib/net30';

export const metadata: Metadata = {
  title: 'Net 30 Accounts',
  description:
    'Apply for a Net 30 account with Fee The Developer LLC for software and Hive services. Send your DUNS number or EIN and get a decision within 48 hours.',
  alternates: { canonical: '/net-30' },
};

const steps = [
  ['Hour 0', 'You submit the form and get a reference ID.'],
  [
    'Hour 0 to 24',
    'We verify your business against the DUNS or EIN you gave us.',
  ],
  ['Hour 24 to 48', 'We finish review and may ask for one more document.'],
  [
    `By hour ${DECISION_HOURS}`,
    'You get an approve or decline email. Approved accounts pay Fee The Developer LLC 30 days after each invoice.',
  ],
] as const;

export default function NetThirtyPage() {
  return (
    <main id="main-content" className="min-h-screen bg-background">
      <InteriorHero
        eyebrow="Fee The Developer / Net 30 accounts"
        title={<>Net 30 accounts, decided in 48 hours.</>}
        description="One Net 30 account covers all Fee The Developer software and Hive services. Send your DUNS number, your EIN, or both, and we reply within two days of a complete application."
        actions={[
          { label: 'Apply now', href: '#apply' },
          { label: 'See services', href: '/services', secondary: true },
        ]}
      />
      <Section id="apply" className="scroll-mt-24 bg-background">
        <div className="grid gap-10 lg:grid-cols-[0.7fr_1.3fr] lg:items-start">
          <div className="space-y-5 lg:sticky lg:top-24">
            <H2 className="text-3xl sm:text-4xl">
              What happens after you apply
            </H2>
            <ol className="space-y-4 border-l border-white/15 pl-5">
              {steps.map(([when, what]) => (
                <li key={when}>
                  <p className="font-mono text-sm text-cyan">{when}</p>
                  <Body>{what}</Body>
                </li>
              ))}
            </ol>
          </div>
          <Net30ApplicationForm />
        </div>
      </Section>
    </main>
  );
}
