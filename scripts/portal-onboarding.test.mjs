/**
 * Rules behind self-serve onboarding on the client dashboard.
 *   npm run portal:test
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  LINK_REQUEST_LIMITS,
  ONBOARDING_LIMITS,
  bookingKindFor,
  firstProject,
  linkRequestPending,
  normalizeSiteUrl,
  parseLinkRequest,
  parseOnboarding,
  welcomeUpdate,
} from '../lib/portal/onboarding.ts';

const SERVICES = ['Own Your Bookings', 'Website Launch'];
const reader = (values) => (field) => values[field] ?? '';
const goals = 'I need a booking page that takes deposits for my shop.';

test('accepts a complete form and trims it', () => {
  const result = parseOnboarding(
    reader({
      displayName: '  Jaz  Davis ',
      company: ' Jaz Studio ',
      service: 'Own Your Bookings',
      siteUrl: 'jazstudio.com',
      timeline: ' January ',
      goals: `  ${goals}  `,
    }),
    SERVICES,
  );
  assert.equal(result.ok, true);
  assert.deepEqual(result.value, {
    displayName: 'Jaz Davis',
    company: 'Jaz Studio',
    service: 'Own Your Bookings',
    siteUrl: 'https://jazstudio.com/',
    timeline: 'January',
    goals,
    veteran: false,
  });
});

test('optional fields come back null', () => {
  const result = parseOnboarding(
    reader({ displayName: 'Que', service: 'Website Launch', goals }),
    SERVICES,
  );
  assert.equal(result.ok, true);
  assert.equal(result.value.company, null);
  assert.equal(result.value.siteUrl, null);
  assert.equal(result.value.timeline, null);
  assert.equal(result.value.veteran, false);
});

test('veteran box only counts when ticked', () => {
  const on = parseOnboarding(
    reader({
      displayName: 'A',
      service: 'Website Launch',
      goals,
      veteran: 'on',
    }),
    SERVICES,
  );
  const forged = parseOnboarding(
    reader({
      displayName: 'A',
      service: 'Website Launch',
      goals,
      veteran: 'yes',
    }),
    SERVICES,
  );
  assert.equal(on.value.veteran, true);
  assert.equal(forged.value.veteran, false);
});

test('rejects a service that is not on the list', () => {
  const result = parseOnboarding(
    reader({ displayName: 'A', service: 'Free stuff', goals }),
    SERVICES,
  );
  assert.equal(result.ok, false);
  assert.deepEqual(result.fields, ['service']);
});

test('rejects short goals and a missing name, name first', () => {
  const result = parseOnboarding(
    reader({ service: 'Website Launch', goals: 'too short' }),
    SERVICES,
  );
  assert.equal(result.ok, false);
  assert.deepEqual(result.fields, ['displayName', 'goals']);
  assert.equal(result.message, 'Add your name.');
});

test('rejects goals over the limit', () => {
  const result = parseOnboarding(
    reader({
      displayName: 'A',
      service: 'Website Launch',
      goals: 'x'.repeat(ONBOARDING_LIMITS.goalsMax + 1),
    }),
    SERVICES,
  );
  assert.deepEqual(result.fields, ['goals']);
});

test('site links: https only, no credentials, no bare words', () => {
  assert.equal(normalizeSiteUrl(''), null);
  assert.equal(normalizeSiteUrl('http://shop.com/a#x'), 'https://shop.com/a');
  assert.equal(normalizeSiteUrl('javascript:alert(1)'), undefined);
  assert.equal(normalizeSiteUrl('https://user:pw@shop.com'), undefined);
  assert.equal(normalizeSiteUrl('notaurl'), undefined);
  assert.equal(normalizeSiteUrl(`https://a.com/${'x'.repeat(600)}`), undefined);
});

test('first project starts in discovery with the ask in the summary', () => {
  const project = firstProject({
    displayName: 'Jaz Davis',
    company: null,
    service: 'Own Your Bookings',
    siteUrl: null,
    timeline: 'January',
    goals,
    veteran: true,
  });
  assert.equal(project.name, 'Jaz Davis');
  assert.match(project.summary, /Veteran discount requested/);
  assert.equal(project.status, 'discovery');
  assert.match(
    project.summary,
    /^Asked for: Own Your Bookings\nTimeline: January\nVeteran/,
  );
  assert.equal(project.nextMilestone, 'Book your consultation');
});

test('welcome note names the consult price when there is one', () => {
  assert.match(welcomeUpdate('Jaz', '$49').body, /Book your \$49 consultation/);
  assert.match(welcomeUpdate('Jaz', null).body, /Book your consultation/);
  assert.equal(welcomeUpdate('Jaz', '$49').kind, 'note');
});

test('booking: consult until a project moves past discovery', () => {
  assert.equal(bookingKindFor([]), 'consult');
  assert.equal(bookingKindFor([{ status: 'discovery' }]), 'consult');
  assert.equal(
    bookingKindFor([{ status: 'discovery' }, { status: 'build' }]),
    'client',
  );
});

test('an existing-client request needs only a name', () => {
  const result = parseLinkRequest(reader({ displayName: '  Que  ' }));
  assert.deepEqual(result, {
    ok: true,
    value: { displayName: 'Que', company: null, note: null },
  });
});

test('an existing-client request keeps business and note, trimmed', () => {
  const result = parseLinkRequest(
    reader({
      displayName: 'Que',
      company: ' Hairline Matters ',
      note: '  Barber site and bookings  ',
    }),
  );
  assert.equal(result.ok, true);
  assert.equal(result.value.company, 'Hairline Matters');
  assert.equal(result.value.note, 'Barber site and bookings');
});

test('an existing-client request without a name is refused', () => {
  const result = parseLinkRequest(reader({ company: 'Hairline Matters' }));
  assert.equal(result.ok, false);
  assert.deepEqual(result.fields, ['displayName']);
});

test('an over-long existing-client note is refused', () => {
  const result = parseLinkRequest(
    reader({
      displayName: 'Que',
      note: 'x'.repeat(LINK_REQUEST_LIMITS.note + 1),
    }),
  );
  assert.equal(result.ok, false);
  assert.deepEqual(result.fields, ['note']);
});

test('an existing-client request has no email or service to match on', () => {
  const result = parseLinkRequest(
    reader({
      displayName: 'Que',
      email: 'someone-else@example.com',
      service: 'Own Your Bookings',
    }),
  );
  assert.equal(result.ok, true);
  assert.deepEqual(Object.keys(result.value).sort(), [
    'company',
    'displayName',
    'note',
  ]);
});

test('a pending request belongs to the account that sent it', () => {
  assert.equal(linkRequestPending('user_a', 'user_a'), true);
  assert.equal(linkRequestPending('user_a', 'user_b'), false);
  assert.equal(linkRequestPending(undefined, 'user_a'), false);
  assert.equal(linkRequestPending('', ''), false);
});
