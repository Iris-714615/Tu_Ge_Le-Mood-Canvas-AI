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
const input = {
  orderId: 'ord_505',
  accountId: 'acct_1',
  planId: 'deep',
  cadence: 'monthly',
  amountCents: 3990,
  currency: 'CNY',
  successUrl: 'https://tugele.example/?billing=success',
  cancelUrl: 'https://tugele.example/?billing=canceled',
}

function response(body, ok = true) {
  return { ok, text: async () => JSON.stringify(body) }
}

test('Stripe adapter creates a strict subscription checkout request', async () => {
  let request
  const adapter = new payments.StripePaymentProvider('sk_test_secret', {
    fetchImpl: async (url, init) => {
      request = { url, init }
      return response({ id: 'cs_test_505', url: 'https://checkout.stripe.com/c/pay/cs_test_505', expires_at: 1_800_000_000 })
    },
  })
  const session = await adapter.createCheckoutSession(input)
  assert.equal(session.state, 'created')
  assert.equal(session.providerSessionId, 'cs_test_505')
  assert.equal(session.expiresAt, 1_800_000_000_000)
  assert.equal(request.url, 'https://api.stripe.com/v1/checkout/sessions')
  assert.equal(request.init.method, 'POST')
  assert.equal(request.init.headers.Authorization, 'Bearer sk_test_secret')
  const form = new URLSearchParams(String(request.init.body))
  assert.equal([...form.keys()].some(key => key.startsWith('payment_intent_data')), false)
  assert.equal(form.get('mode'), 'subscription')
  assert.equal(form.get('line_items[0][price_data][currency]'), 'cny')
  assert.equal(form.get('line_items[0][price_data][recurring][interval]'), 'month')
  assert.equal(form.get('metadata[order_id]'), 'ord_505')
  assert.equal(form.get('subscription_data[metadata][order_id]'), 'ord_505')
  assert.equal(form.get('subscription_data[metadata][account_id]'), 'acct_1')
})

test('Stripe adapter maps non-2xx responses to a safe failure', async () => {
  const adapter = new payments.StripePaymentProvider('sk_test_secret', { fetchImpl: async () => response({ error: { message: 'declined' } }, false) })
  const session = await adapter.createCheckoutSession(input)
  assert.deepEqual(session, { provider: 'stripe', providerSessionId: null, checkoutUrl: null, state: 'unavailable', errorCode: 'provider_request_failed' })
})

test('Stripe adapter rejects malformed provider responses', async () => {
  const adapter = new payments.StripePaymentProvider('sk_test_secret', { fetchImpl: async () => response({ id: 'not-a-session', url: 'http://unsafe.example/session' }) })
  const session = await adapter.createCheckoutSession(input)
  assert.equal(session.state, 'unavailable')
  assert.equal(session.errorCode, 'provider_response_invalid')
  assert.equal(session.checkoutUrl, null)
})

test('Stripe adapter rejects invalid input before network access', async () => {
  let calls = 0
  const adapter = new payments.StripePaymentProvider('sk_test_secret', { fetchImpl: async () => { calls += 1; return response({}) } })
  const session = await adapter.createCheckoutSession({ ...input, amountCents: 0 })
  assert.equal(session.errorCode, 'provider_request_invalid')
  assert.equal(calls, 0)
})

test('Stripe adapter converts an aborted request into a timeout state', async () => {
  const adapter = new payments.StripePaymentProvider('sk_test_secret', {
    timeoutMs: 1,
    fetchImpl: async (_url, init) => {
      await new Promise(resolve => setTimeout(resolve, 10))
      if (init.signal.aborted) throw new DOMException('aborted', 'AbortError')
      return response({ id: 'cs_test_late', url: 'https://checkout.stripe.com/c/pay/cs_test_late' })
    },
  })
  const session = await adapter.createCheckoutSession(input)
  assert.equal(session.errorCode, 'provider_timeout')
})

test('resolvePaymentProvider only enables Stripe when the server config is complete', () => {
  const missing = payments.resolvePaymentProvider('stripe', { STRIPE_ENABLED: 'true' })
  assert.equal(missing.constructor.name, 'UnavailablePaymentProvider')
  const configured = payments.resolvePaymentProvider('stripe', {
    STRIPE_ENABLED: 'true',
    COMMERCE_MODE: 'test',
    STRIPE_SECRET_KEY: 'sk_test_secret',
    STRIPE_WEBHOOK_SECRET: 'whsec_secret',
  })
  assert.equal(configured.constructor.name, 'StripePaymentProvider')
})
