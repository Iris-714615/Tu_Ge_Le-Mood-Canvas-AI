import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const esbuild = require(require.resolve('esbuild', { paths: [require.resolve('vite')] }))

async function load(entry) {
  const bundled = await esbuild.build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'neutral', write: false })
  return import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`)
}

const payments = await load('src/billing/payment-provider.ts')

function response(body, ok = true) {
  return { ok, text: async () => JSON.stringify(body) }
}

test('Stripe subscription cancellation uses a safe idempotent update request', async () => {
  let request
  const adapter = new payments.StripePaymentProvider('sk_test_v508', {
    fetchImpl: async (url, init) => {
      request = { url, init }
      return response({ id: 'sub_v508', status: 'active', cancel_at_period_end: true, current_period_start: 1800000000, current_period_end: 1802592000 })
    },
  })
  const result = await adapter.setSubscriptionCancelAtPeriodEnd('sub_v508', true)
  assert.equal(result.state, 'updated')
  assert.equal(result.cancelAtPeriodEnd, true)
  assert.equal(request.url, 'https://api.stripe.com/v1/subscriptions/sub_v508')
  assert.equal(request.init.method, 'POST')
  assert.equal(new URLSearchParams(request.init.body).get('cancel_at_period_end'), 'true')
  assert.match(request.init.headers['Idempotency-Key'], /cancel$/)
})

test('Stripe subscription management rejects malformed provider responses', async () => {
  const adapter = new payments.StripePaymentProvider('sk_test_v508', { fetchImpl: async () => response({ id: 'sub_other', cancel_at_period_end: true }) })
  const result = await adapter.setSubscriptionCancelAtPeriodEnd('sub_v508', false)
  assert.equal(result.state, 'unavailable')
  assert.equal(result.errorCode, 'provider_response_invalid')
})

test('Stripe subscription management refuses invalid subscription identifiers before network access', async () => {
  let called = false
  const adapter = new payments.StripePaymentProvider('sk_test_v508', { fetchImpl: async () => { called = true; return response({}) } })
  const result = await adapter.setSubscriptionCancelAtPeriodEnd('cus_v508', true)
  assert.equal(result.errorCode, 'provider_request_invalid')
  assert.equal(called, false)
})
