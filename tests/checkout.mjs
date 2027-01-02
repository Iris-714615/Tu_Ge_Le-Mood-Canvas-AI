import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const esbuild = require(require.resolve('esbuild', { paths: [require.resolve('vite')] }))
const bundled = await esbuild.build({ entryPoints: ['src/billing/checkout.ts'], bundle: true, format: 'esm', platform: 'neutral', write: false })
const moduleUrl = `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`
const { buildCheckoutRequest } = await import(moduleUrl)

test('checkout quote is derived from the canonical plan catalog', () => {
  const request = buildCheckoutRequest({ accountId: 'u1', planId: 'deep', cadence: 'annual', idempotencyKey: 'checkout-1' })
  assert.equal(request?.amountCents, 39900)
  assert.equal(request?.currency, 'CNY')
  assert.equal(request?.idempotencyKey, 'checkout-1')
})

test('checkout rejects free or unknown plans', () => {
  assert.equal(buildCheckoutRequest({ accountId: 'u1', planId: 'free' }), null)
  assert.equal(buildCheckoutRequest({ accountId: 'u1', planId: 'unknown' }), null)
})
