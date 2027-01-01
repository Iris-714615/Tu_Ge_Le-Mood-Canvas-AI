import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const esbuild = require(require.resolve('esbuild', { paths: [require.resolve('vite')] }))
const bundled = await esbuild.build({ entryPoints: ['src/billing/lifecycle.ts'], bundle: true, format: 'esm', platform: 'neutral', write: false })
const moduleUrl = `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`
const { resolveSubscriptionState, canRequestRefund, downgradeOnExpiry, REFUND_WINDOW_MS } = await import(moduleUrl)

test('cancel-at-period-end is visible before access expires', () => {
  assert.equal(resolveSubscriptionState({ state: 'active', currentPeriodEnd: 5000, cancelAtPeriodEnd: true, now: 1000 }), 'canceling')
  assert.equal(resolveSubscriptionState({ state: 'active', currentPeriodEnd: 1000, cancelAtPeriodEnd: true, now: 1000 }), 'expired')
})

test('refund policy is bounded and usage-aware', () => {
  assert.equal(canRequestRefund({ paidAt: 100, now: 100 + REFUND_WINDOW_MS, consumedCredits: 0 }), true)
  assert.equal(canRequestRefund({ paidAt: 100, now: 100 + REFUND_WINDOW_MS + 1, consumedCredits: 0 }), false)
  assert.equal(canRequestRefund({ paidAt: 100, now: 200, consumedCredits: 1 }), false)
})

test('expired paid plans downgrade to free', () => {
  assert.deepEqual(downgradeOnExpiry('deep', 'expired'), { planId: 'free', state: 'expired' })
})
