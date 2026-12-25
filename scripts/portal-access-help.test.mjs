/**
 * Rules behind the "Can't sign in?" help form.
 *   npm run portal:test
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ACCESS_HELP_LIMITS,
  parseAccessHelp,
} from '../lib/portal/access-help.ts';

const reader = (values) => (field) => values[field] ?? '';
const issue = 'The sign-in code never arrives at my email.';

test('accepts a complete request and trims it', () => {
  const result = parseAccessHelp(
    reader({
      name: '  Que  ',
      email: ' Que@Example.com ',
      issue: ` ${issue} `,
    }),
  );
  assert.deepEqual(result, {
    ok: true,
    value: { name: 'Que', email: 'que@example.com', issue },
  });
});

test('the hidden trap field marks a bot and sends nothing', () => {
  const result = parseAccessHelp(
    reader({ name: 'Bot', email: 'bot@example.com', issue, website: 'x' }),
  );
  assert.deepEqual(result, { ok: false, spam: true });
});

test('a missing name or bad email is refused', () => {
  const result = parseAccessHelp(reader({ email: 'not-an-email', issue }));
  assert.equal(result.ok, false);
  assert.equal(result.spam, false);
  assert.deepEqual(result.fields, ['name', 'email']);
});

test('an email with a display name or angle brackets is refused', () => {
  const result = parseAccessHelp(
    reader({ name: 'Que', email: 'Que <que@example.com>', issue }),
  );
  assert.equal(result.ok, false);
  assert.deepEqual(result.fields, ['email']);
});

test('too short or too long an issue is refused', () => {
  for (const text of ['help', 'x'.repeat(ACCESS_HELP_LIMITS.issueMax + 1)]) {
    const result = parseAccessHelp(
      reader({ name: 'Que', email: 'que@example.com', issue: text }),
    );
    assert.equal(result.ok, false);
    assert.deepEqual(result.fields, ['issue']);
  }
});
