import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const esbuild = require(require.resolve('esbuild', { paths: [require.resolve('vite')] }))
const bundled = await esbuild.build({ entryPoints: ['src/billing/payment-state.ts'], bundle: true, format: 'esm', platform: 'neutral', write: false })
const moduleUrl = `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`
const { applyPaymentEvent } = await import(moduleUrl)
const base = { id: 'p1', accountId: 'u1', state: 'pending', amountCents: 900, currency: 'USD', provider: 'mock', providerRef: null, occurredAt: 10, updatedAt: 10 }


test('a provider may report success before a pending callback', () => {
  const result = applyPaymentEvent({ ...base, state: 'created' }, { id: 'e0', paymentId: 'p1', kind: 'payment_succeeded', occurredAt: 11, providerRef: 'pay-0' }, 12)
  assert.equal(result.applied, true)
  assert.equal(result.record.state, 'paid')
})

test('payment success advances a pending checkout', () => {
  const result = applyPaymentEvent(base, { id: 'e1', paymentId: 'p1', kind: 'payment_succeeded', occurredAt: 20, providerRef: 'pay-1' }, 30)
  assert.equal(result.applied, true)
  assert.equal(result.record.state, 'paid')
  assert.equal(result.record.providerRef, 'pay-1')
})

test('late events never roll a payment backwards', () => {
  const result = applyPaymentEvent({ ...base, state: 'paid', occurredAt: 30 }, { id: 'e2', paymentId: 'p1', kind: 'payment_failed', occurredAt: 20 }, 40)
  assert.equal(result.applied, false)
  assert.equal(result.reason, 'stale_event')
})

test('refund is the only allowed transition from a paid payment', () => {
  const result = applyPaymentEvent({ ...base, state: 'paid', occurredAt: 10 }, { id: 'e3', paymentId: 'p1', kind: 'payment_refunded', occurredAt: 11 }, 12)
  assert.equal(result.applied, true)
  assert.equal(result.record.state, 'refunded')
})
