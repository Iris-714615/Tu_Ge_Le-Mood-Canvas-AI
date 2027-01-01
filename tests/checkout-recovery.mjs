import assert from 'node:assert/strict'
import { test } from 'node:test'
import { beginCheckout, retryableCheckout, transitionCheckout } from '../src/billing/checkout-recovery.ts'

test('checkout can recover without changing its idempotency key', () => {
  const initial = beginCheckout('companion', 'monthly', 'idem-1', 1)
  const failed = transitionCheckout(transitionCheckout(initial, 'awaiting_payment', 2), 'failed', 3, 'provider_timeout')
  const retry = transitionCheckout(failed, 'started', 4)
  assert.equal(retry.idempotencyKey, 'idem-1')
  assert.equal(retryableCheckout(failed), true)
  assert.equal(retry.attempts, 2)
})

test('terminal checkout states cannot be mutated', () => {
  const success = transitionCheckout(transitionCheckout(beginCheckout('studio', 'annual', 'idem-2'), 'awaiting_payment'), 'succeeded')
  assert.throws(() => transitionCheckout(success, 'failed'), /invalid_checkout_transition/)
})
