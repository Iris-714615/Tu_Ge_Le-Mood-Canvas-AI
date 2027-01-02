import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  clearPendingCheckout,
  createPendingCheckout,
  ensurePendingCheckoutRequestId,
  markPendingCheckoutReady,
  readPendingCheckout,
  savePendingCheckout,
} from '../src/billing/pending-checkout.ts'

function memoryStorage() {
  const values = new Map()
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  }
}

test('pending checkout survives sign-in handoff and restores the selected cadence', () => {
  const storage = memoryStorage()
  const pending = createPendingCheckout('gentle', 'annual', 100)
  assert.ok(pending)
  savePendingCheckout(pending, storage)
  assert.deepEqual(readPendingCheckout(storage, 200), pending)
  const ready = markPendingCheckoutReady(storage, 300)
  assert.equal(ready?.state, 'ready_to_resume')
  assert.equal(readPendingCheckout(storage, 300)?.cadence, 'annual')
  assert.equal(typeof ready?.requestId, 'string')
})

test('legacy checkout intents receive a stable request id before checkout', () => {
  const legacy = { version: 1, planId: 'gentle', cadence: 'monthly', state: 'awaiting_account', createdAt: 1, updatedAt: 1 }
  const upgraded = ensurePendingCheckoutRequestId(legacy)
  assert.equal(typeof upgraded.requestId, 'string')
  assert.equal(ensurePendingCheckoutRequestId(upgraded).requestId, upgraded.requestId)
})

test('invalid, free and expired checkout intents are removed safely', () => {
  const storage = memoryStorage()
  assert.equal(createPendingCheckout('free', 'monthly', 1), null)
  storage.setItem('tugele-pending-checkout-v1', JSON.stringify({ version: 1, planId: 'gentle', cadence: 'monthly', state: 'awaiting_account', createdAt: 1, updatedAt: 1 }))
  assert.equal(readPendingCheckout(storage, 7 * 24 * 60 * 60 * 1000 + 2), null)
  assert.equal(readPendingCheckout(storage, 7 * 24 * 60 * 60 * 1000 + 2), null)
  clearPendingCheckout(storage)
  assert.equal(storage.getItem('tugele-pending-checkout-v1'), null)
})
