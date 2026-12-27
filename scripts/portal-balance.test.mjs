/**
 * Rules behind the payment meter: money, dates, what is left, the next
 * scheduled payment and the admin forms.
 *   npm run portal:test
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import './support/site-modules.mjs';

const {
  addDays,
  balanceView,
  dayIn,
  formatCents,
  formatDay,
  isPlainDate,
  parseBalanceInput,
  parseDollars,
  parsePaymentInput,
} = await import('../lib/portal/balance.ts');

const balance = (extra = {}) => ({
  client_id: 'client-1',
  plan_label: 'Lifetime',
  total_cents: 50000,
  minimum_cents: 5000,
  first_due: '2027-01-28',
  interval_days: 30,
  created_at: '2026-12-27T00:00:00.000Z',
  updated_at: '2026-12-27T00:00:00.000Z',
  ...extra,
});

let next = 0;
const payment = (amount_cents, paid_on, extra = {}) => {
  next += 1;
  return {
    id: `pay-${next}`,
    submission_id: `sub-${next}`,
    client_id: 'client-1',
    amount_cents,
    paid_on,
    note: null,
    voided_at: null,
    created_at: `${paid_on}T12:00:00.000Z`,
    ...extra,
  };
};

const TODAY = '2026-12-27';

test('her numbers', () => {
  const view = balanceView(balance(), [payment(12500, '2026-12-20')], TODAY);
  assert.equal(view.planLabel, 'Lifetime');
  assert.equal(view.totalCents, 50000);
  assert.equal(view.paidCents, 12500);
  assert.equal(view.leftCents, 37500);
  assert.equal(view.percent, 25);
  assert.equal(view.paidInFull, false);
  assert.deepEqual(view.next, { date: '2027-01-28', amountCents: 5000 });
  assert.equal(view.paymentsLeft, 8);
  assert.equal(view.payoffDate, '2027-08-26');
  assert.equal(view.minimumCents, 5000);
  assert.equal(view.intervalDays, 30);
});

test('a scheduled date is the next payment on that day', () => {
  const paid = [payment(12500, '2026-12-20')];
  const nextOn = (today) => balanceView(balance(), paid, today).next.date;
  assert.equal(nextOn('2027-01-27'), '2027-01-28');
  assert.equal(nextOn('2027-01-28'), '2027-01-28');
  assert.equal(nextOn('2027-01-29'), '2027-02-27');
  assert.equal(nextOn('2027-02-27'), '2027-02-27');
  assert.equal(nextOn('2027-02-28'), '2027-03-29');
});

test('the last payment is what is left', () => {
  const view = balanceView(balance(), [payment(47500, '2026-12-20')], TODAY);
  assert.equal(view.leftCents, 2500);
  assert.deepEqual(view.next, { date: '2027-01-28', amountCents: 2500 });
  assert.equal(view.paymentsLeft, 1);
  assert.equal(view.payoffDate, '2027-01-28');
});

test('a removed payment does not count', () => {
  const view = balanceView(
    balance(),
    [
      payment(12500, '2026-12-20'),
      payment(5000, '2026-12-22', { voided_at: '2026-12-23T00:00:00.000Z' }),
    ],
    TODAY,
  );
  assert.equal(view.paidCents, 12500);
  assert.equal(view.payments.length, 1);
  assert.equal(view.payments[0].amountCents, 12500);
});

test('paid in full', () => {
  for (const amount of [50000, 60000]) {
    const view = balanceView(balance(), [payment(amount, '2026-12-20')], TODAY);
    assert.equal(view.leftCents, 0);
    assert.equal(view.percent, 100);
    assert.equal(view.paidInFull, true);
    assert.equal(view.next, null);
    assert.equal(view.payoffDate, null);
    assert.equal(view.paymentsLeft, 0);
  }
});

test('percent is 100 only when nothing is left', () => {
  const almost = balanceView(balance(), [payment(49999, '2026-12-20')], TODAY);
  assert.equal(almost.percent, 99);
  const none = balanceView(balance(), [], TODAY);
  assert.equal(none.percent, 0);
  assert.equal(none.leftCents, 50000);
  assert.equal(none.paymentsLeft, 10);
});

test('payments are newest first', () => {
  const view = balanceView(
    balance(),
    [
      payment(1000, '2026-12-01'),
      payment(3000, '2026-12-20'),
      payment(2000, '2026-12-10', { note: 'Cash' }),
    ],
    TODAY,
  );
  assert.deepEqual(
    view.payments.map((row) => row.paidOn),
    ['2026-12-20', '2026-12-10', '2026-12-01'],
  );
  assert.equal(view.payments[1].note, 'Cash');
});

test('a schedule too long to date does not break the page', () => {
  const view = balanceView(
    balance({ total_cents: 100000000, minimum_cents: 1 }),
    [],
    TODAY,
  );
  assert.equal(view.paymentsLeft, 100000000);
  assert.equal(view.payoffDate, null);
  assert.deepEqual(view.next, { date: '2027-01-28', amountCents: 1 });
  assert.equal(addDays('2027-01-28', 3e9), '2027-01-28');
  assert.equal(addDays('not a date', 30), 'not a date');
});

test('money parses exactly', () => {
  assert.equal(parseDollars('$1,250.50'), 125050);
  assert.equal(parseDollars('50'), 5000);
  assert.equal(parseDollars('0.29'), 29);
  assert.equal(parseDollars('500.5'), 50050);
  assert.equal(parseDollars(' $ 500.00 '), 50000);
  for (const bad of ['5.555', '-5', '1e3', 'abc', '', '1,25', '5.', '.50']) {
    assert.equal(parseDollars(bad), null, bad);
  }
});

test('money prints', () => {
  assert.equal(formatCents(12500), '$125');
  assert.equal(formatCents(12550), '$125.50');
  assert.equal(formatCents(125000), '$1,250');
  assert.equal(formatCents(5), '$0.05');
  assert.equal(formatCents(0), '$0');
});

test('dates', () => {
  assert.equal(isPlainDate('2027-01-28'), true);
  assert.equal(isPlainDate('2027-02-30'), false);
  assert.equal(isPlainDate('2027-1-5'), false);
  assert.equal(isPlainDate(''), false);
  assert.equal(addDays('2027-01-28', 30), '2027-02-27');
  assert.equal(addDays('2027-12-20', 30), '2028-01-19');
  assert.equal(dayIn(new Date('2027-01-29T03:00:00Z')), '2027-01-28');
  assert.equal(dayIn(new Date('2027-01-29T07:00:00Z')), '2027-01-29');
  assert.equal(formatDay('2027-01-28'), 'Jan 28, 2027');
});

const form = (extra = {}) => ({
  planLabel: 'Lifetime',
  total: '500',
  minimum: '50',
  firstDue: '2027-01-28',
  intervalDays: '30',
  ...extra,
});

test('balance form', () => {
  assert.deepEqual(parseBalanceInput(form()), {
    ok: true,
    value: {
      planLabel: 'Lifetime',
      totalCents: 50000,
      minimumCents: 5000,
      firstDue: '2027-01-28',
      intervalDays: 30,
    },
  });
  assert.equal(
    parseBalanceInput(form({ planLabel: '' })).value.planLabel,
    null,
  );

  const refused = [
    { minimum: '600' },
    { total: '0' },
    { total: '1000000.01' },
    { total: 'lots' },
    { minimum: '0' },
    { intervalDays: '0' },
    { intervalDays: '367' },
    { intervalDays: '30.5' },
    { firstDue: '2027-02-30' },
    { firstDue: '0202-12-20' },
    { firstDue: '2101-01-01' },
    { total: '1000000', minimum: '0.01' },
    { total: '601', minimum: '1' },
    { planLabel: 'x'.repeat(41) },
  ];
  for (const change of refused) {
    const result = parseBalanceInput(form(change));
    assert.equal(result.ok, false, JSON.stringify(change));
    assert.ok(result.message.length > 10, JSON.stringify(change));
  }
  assert.equal(parseBalanceInput(form({ total: '1000000' })).ok, false);
  assert.equal(
    parseBalanceInput(form({ total: '1000000', minimum: '2000' })).ok,
    true,
  );
  assert.equal(
    parseBalanceInput(form({ total: '600', minimum: '1' })).ok,
    true,
  );
  assert.equal(parseBalanceInput(form({ planLabel: 'x'.repeat(40) })).ok, true);
});

test('payment form', () => {
  const context = { today: TODAY, leftCents: 37500 };
  assert.deepEqual(
    parsePaymentInput({ amount: '50', paidOn: TODAY, note: '' }, context),
    { ok: true, value: { amountCents: 5000, paidOn: TODAY, note: null } },
  );
  assert.equal(
    parsePaymentInput(
      { amount: '375', paidOn: '2026-12-01', note: 'Cash' },
      context,
    ).value.note,
    'Cash',
  );

  const refused = [
    { amount: '375.01' },
    { amount: '0' },
    { amount: '' },
    { paidOn: '2026-12-28' },
    { paidOn: 'yesterday' },
    { paidOn: '0202-12-20' },
    { note: 'x'.repeat(201) },
  ];
  for (const change of refused) {
    const result = parsePaymentInput(
      { amount: '50', paidOn: TODAY, note: '', ...change },
      context,
    );
    assert.equal(result.ok, false, JSON.stringify(change));
    assert.ok(result.message.length > 10, JSON.stringify(change));
  }
  const tooMuch = parsePaymentInput(
    { amount: '400', paidOn: TODAY, note: '' },
    context,
  );
  assert.match(tooMuch.message, /\$375/);
});
