import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const esbuild = require(require.resolve('esbuild', { paths: [require.resolve('vite')] }))
const bundled = await esbuild.build({ entryPoints: ['src/billing/domain.ts'], bundle: true, format: 'esm', platform: 'neutral', write: false })
const moduleUrl = `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`
const { normalizeBillingState, canUsePaidFeatures, billingCopy } = await import(moduleUrl)

test('billing state normalization is fail-closed', () => {
  assert.equal(normalizeBillingState('active'), 'active')
  assert.equal(normalizeBillingState('unknown'), 'expired')
})

test('paid access ends at the recorded period boundary', () => {
  const snapshot = { planId: 'deep', cadence: 'monthly', state: 'active', credits: 10, currentPeriodEnd: 1000, cancelAtPeriodEnd: false, provider: 'test', updatedAt: 1 }
  assert.equal(canUsePaidFeatures(snapshot, 999), true)
  assert.equal(canUsePaidFeatures(snapshot, 1000), false)
})

test('billing copy explains both access and status', () => {
  const copy = billingCopy({ planId: 'deep', cadence: 'annual', state: 'canceling', credits: 10, currentPeriodEnd: Date.UTC(2027, 0, 31), cancelAtPeriodEnd: true, provider: 'test', updatedAt: 1 }, 'zh', 1)
  assert.equal(copy.status, '即将结束')
  assert.match(copy.access, /可用/)
  assert.match(copy.renewal ?? '', /服务至/)
})
