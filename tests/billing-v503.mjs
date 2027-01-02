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
const orders = await load('src/billing/order-intent.ts')

test('provider selection uses explicit configured provider and keeps demo locked', () => {
  assert.equal(payments.selectConfiguredProvider({ PAYMENT_PROVIDER: 'stripe', COMMERCE_MODE: 'test', STRIPE_ENABLED: 'true', STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: 'whsec_x' }), 'stripe')
  assert.equal(payments.selectConfiguredProvider({ PAYMENT_PROVIDER: 'stripe', OFFICIAL_DEMO: 'true', COMMERCE_MODE: 'test', STRIPE_ENABLED: 'true', STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: 'whsec_x' }), 'pending')
})

test('provider selection falls back by configured priority', () => {
  assert.equal(payments.selectConfiguredProvider({ WAFFO_ENABLED: 'true', WAFFO_MERCHANT_ID: 'm', WAFFO_PRIVATE_KEY: 'k', WAFFO_STORE_ID: 's' }), 'waffo')
  assert.equal(payments.selectConfiguredProvider({ DODO_ENABLED: 'true', DODO_API_KEY: 'k', DODO_WEBHOOK_SECRET: 's', DODO_BUSINESS_ID: 'b' }), 'dodo')
  assert.equal(payments.selectConfiguredProvider({}), 'pending')
})

test('checkout URLs accept HTTPS without userinfo or fragments', () => {
  assert.equal(payments.isSafeCheckoutUrl('https://pay.example.com/session_1'), true)
  assert.equal(payments.isSafeCheckoutUrl('http://pay.example.com/session_1'), false)
  assert.equal(payments.isSafeCheckoutUrl('https://user:pass@pay.example.com/session_1'), false)
  assert.equal(payments.isSafeCheckoutUrl('https://pay.example.com/session_1#fragment'), false)
})

test('invalid provider sessions are downgraded without exposing a URL', async () => {
  const adapter = { name: 'stripe', async createCheckoutSession() { return { provider: 'stripe', providerSessionId: 'sess_1', checkoutUrl: 'http://pay.example.com/session_1', state: 'created' } } }
  const result = await payments.createNormalizedCheckoutSession(adapter, { orderId: 'ord_1', accountId: 'u1', planId: 'gentle', cadence: 'monthly', amountCents: 1990, currency: 'CNY', successUrl: 'https://app.example.com/success', cancelUrl: 'https://app.example.com/cancel' })
  assert.equal(result.state, 'unavailable')
  assert.equal(result.checkoutUrl, null)
  assert.equal(result.errorCode, 'checkout_url_invalid')
})

test('order mapping preserves provider session recovery fields', () => {
  const order = orders.mapCheckoutOrderRow({ id: 'ord_1', account_id: 'u1', plan_id: 'gentle', cadence: 'monthly', amount_cents: 1990, currency: 'CNY', state: 'created', provider: 'stripe', provider_ref: null, provider_session_id: 'sess_1', checkout_url: 'https://pay.example.com/sess_1', checkout_url_expires_at: 123, provider_error_code: null, session_created_at: 100, idempotency_key: 'k', created_at: 90, updated_at: 100 })
  assert.equal(order.providerSessionId, 'sess_1')
  assert.equal(order.checkoutUrl, 'https://pay.example.com/sess_1')
  assert.equal(order.checkoutUrlExpiresAt, 123)
})
