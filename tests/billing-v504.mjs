import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const esbuild = require(require.resolve('esbuild', { paths: [require.resolve('vite')] }))

async function load(entry) {
  const bundled = await esbuild.build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'neutral', write: false })
  return import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`)
}

const readiness = await load('src/billing/payment-readiness.ts')

const configuredStripe = {
  COMMERCE_DB: {},
  COMMERCE_MODE: 'test',
  COMMERCE_WEBHOOK_SECRET: 'app-secret',
  PAYMENT_PROVIDER: 'stripe',
  STRIPE_ENABLED: 'true',
  STRIPE_SECRET_KEY: 'sk_test_demo',
  STRIPE_WEBHOOK_SECRET: 'whsec_demo',
}

test('payment readiness distinguishes configured credentials from an unavailable adapter', () => {
  const result = readiness.evaluatePaymentReadiness(configuredStripe)
  assert.equal(result.provider, 'stripe')
  assert.equal(result.providerConfigured, true)
  assert.equal(result.checkoutCapable, false)
  assert.equal(result.webhookCapable, true)
  assert.equal(result.status, 'adapter_pending')
  assert.equal(result.blocker, 'checkout_adapter_pending')
  assert.equal(result.publicMessageCode, 'payment_adapter_pending')
})

test('payment readiness becomes ready only when checkout and webhook capabilities both exist', () => {
  const result = readiness.evaluatePaymentReadiness({ ...configuredStripe, adapterAvailable: true })
  assert.equal(result.ready, true)
  assert.equal(result.status, 'ready')
  assert.equal(result.blocker, 'none')
  assert.equal(result.checkoutCapable, true)
  assert.equal(result.webhookCapable, true)
})

test('payment readiness reports missing public-safe setup states', () => {
  assert.equal(readiness.evaluatePaymentReadiness({}).status, 'storage_missing')
  assert.equal(readiness.evaluatePaymentReadiness({ COMMERCE_DB: {} }).blocker, 'provider_not_selected')
  assert.equal(readiness.evaluatePaymentReadiness({ ...configuredStripe, COMMERCE_WEBHOOK_SECRET: undefined, STRIPE_WEBHOOK_SECRET: undefined, adapterAvailable: true }).blocker, 'provider_not_configured')
  assert.equal(readiness.evaluatePaymentReadiness({ ...configuredStripe, OFFICIAL_DEMO: 'true', adapterAvailable: true }).status, 'demo_locked')
})

test('public payment readiness excludes adapter and configuration diagnostics', () => {
  const publicState = readiness.publicPaymentReadiness(readiness.evaluatePaymentReadiness(configuredStripe))
  assert.equal('adminDiagnosticCode' in publicState, false)
  assert.equal('providerConfigured' in publicState, false)
  assert.equal(publicState.status, 'adapter_pending')
})
