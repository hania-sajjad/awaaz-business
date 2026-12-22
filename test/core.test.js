import test from 'node:test';
import assert from 'node:assert/strict';
import { validate, statusOf } from '../src/actions.js';
import { Customer } from '../src/models.js';
import { mock } from '../src/ai.js';
test('schema rejects missing amount and unknown action', () => {
  assert.equal(validate({ type: 'record_payment', customer: 'Ahmed' }), false);
  assert.equal(validate({ type: 'drop_database' }), false);
});
test('mock parser produces a valid invoice', () =>
  assert.ok(validate(mock('Send an invoice of Rs. 12,000 to Mr. Ahmed for the sewing machine').actions[0])));
test('invoice status', () => assert.equal(statusOf(5, 10), 'partly paid'));
test('query without tenant is refused', () => assert.rejects(async () => await Customer.find(), /Tenant context missing/));
test('new commands parse to valid actions', () => {
  for (const text of ['add 50 packets of tea at Rs. 400 each', 'remind Mr. Bilal about his pending payment',
    'give Mr. Ahmed Rs. 500 off his last bill, and tell me who my best customer is this month']) {
    const { actions } = mock(text);
    assert.ok(actions.length && actions.every(validate), text);
  }
});
