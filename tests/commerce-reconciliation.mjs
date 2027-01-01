import assert from 'node:assert/strict'
import { test } from 'node:test'
import { reconcileCommerce } from '../src/billing/commerce-reconciliation.ts'

test('reconciliation is order independent and replay safe', () => {
  const result = reconcileCommerce([
    { id: 'refund', checkoutKey: 'c1', type: 'refund_issued', amountCents: 900, createdAt: 3 },
    { id: 'paid', checkoutKey: 'c1', type: 'payment_succeeded', amountCents: 900, createdAt: 1 },
    { id: 'paid', checkoutKey: 'c1', type: 'payment_succeeded', amountCents: 900, createdAt: 1 },
    { id: 'cancel', checkoutKey: 'c1', type: 'subscription_cancelled', amountCents: 0, createdAt: 4 },
  ])
  assert.equal(result.paid, true)
  assert.equal(result.refunded, true)
  assert.equal(result.cancelled, true)
  assert.equal(result.netCents, 0)
  assert.deepEqual(result.appliedEventIds, ['paid', 'refund', 'cancel'])
})
