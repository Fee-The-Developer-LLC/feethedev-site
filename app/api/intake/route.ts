import { NextResponse } from 'next/server';
import { getDb, nowIso } from '@/lib/db';
import { INTAKE_LIMITS, validateIntake } from '@/lib/intake';
import { siteConfig } from '@/lib/site-config';

// Persists /start project intakes to Cloudflare D1 `project_intakes`.
// The table is reachable only through the Worker's DB binding.
// Any failure returns a non-2xx status so the form falls back to email.

function json(body: Record<string, unknown>, status: number) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try {
    const originHost = new URL(origin).host;
    return (
      originHost === request.headers.get('host') ||
      originHost === new URL(siteConfig.siteUrl).host
    );
  } catch {
    return false;
  }
}

/** Flags ride on `source` so no table change is needed. */
function intakeSource(intake: {
  promotionCode: string | null;
  veteranDiscount: boolean;
  depositPlan: boolean;
  checkoutSession: string | null;
  paidService: string | null;
}): string {
  const params = new URLSearchParams();
  if (intake.checkoutSession && intake.paidService) {
    params.set('checkout', intake.checkoutSession);
    return `feethedev-site:/services/${intake.paidService}/welcome?${params}`;
  }
  if (intake.promotionCode) params.set('promo', intake.promotionCode);
  if (intake.veteranDiscount) params.set('veteran', '1');
  if (intake.depositPlan) params.set('plan', 'deposit');
  const query = params.toString();
  return query ? `feethedev-site:/start?${query}` : 'feethedev-site:/start';
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return json({ error: 'forbidden' }, 403);
  if (!request.headers.get('content-type')?.includes('application/json')) {
    return json({ error: 'unsupported_media_type' }, 415);
  }

  const rawBody = await request.text();
  if (new TextEncoder().encode(rawBody).length > INTAKE_LIMITS.bodyBytes) {
    return json({ error: 'payload_too_large' }, 413);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }

  const result = validateIntake(parsed);
  if (!result.ok && result.spam) {
    // Look successful to bots; nothing is stored.
    return json({ status: 'received' }, 202);
  }
  if (!result.ok) return json({ error: 'invalid', fields: result.errors }, 400);

  const db = getDb();
  if (!db) return json({ error: 'intake_unavailable' }, 503);

  const { intake } = result;
  try {
    const now = nowIso();
    // Retries with the same submission_id are ignored, not duplicated. Other
    // constraint failures throw so the form falls back to email.
    await db
      .prepare(
        `insert into project_intakes
          (id, submission_id, name, email, company, service, budget_range,
           timeline, goals, source, user_agent, created_at, updated_at)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         on conflict (submission_id) do nothing`,
      )
      .bind(
        crypto.randomUUID(),
        intake.submissionId,
        intake.name,
        intake.email,
        intake.company,
        intake.service,
        intake.budget,
        intake.timeline,
        intake.goals,
        intakeSource(intake),
        request.headers.get('user-agent')?.slice(0, 300) ?? null,
        now,
        now,
      )
      .run();
  } catch (error) {
    console.error('intake_store_failed', error);
    return json({ error: 'intake_unavailable' }, 502);
  }

  return json({ status: 'received', reference: intake.submissionId }, 201);
}
