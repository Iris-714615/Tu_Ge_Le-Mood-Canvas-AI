import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { test } from 'node:test'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const esbuild = require(require.resolve('esbuild', { paths: [require.resolve('vite')] }))

async function load(entry) {
  const bundled = await esbuild.build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'neutral', write: false })
  return import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`)
}

const stripe = await load('src/billing/stripe-webhook.ts')
const readiness = await load('src/billing/payment-readiness.ts')

const secret = 'whsec_v506_test_secret'
const body = JSON.stringify({
  id: 'evt_v506_completed',
  type: 'checkout.session.completed',
  created: 1_800_000_000,
  data: {
    object: {
      object: 'checkout.session',
      id: 'cs_test_v506',
      client_reference_id: 'ord_v506',
      payment_intent: 'pi_v506',
      amount_total: 1990,
      currency: 'cny',
      metadata: { account_id: 'acct_v506', plan_id: 'starter', cadence: 'monthly' },
    },
  },
})
const timestamp = 1_800_000_000
const signature = createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex')

function signedHeader(value = signature, time = timestamp) {
  return `t=${time},v1=${value}`
}

test('Stripe signature verification accepts a valid v1 signature', async () => {
  const result = await stripe.verifyStripeWebhookSignature(body, signedHeader(), secret, timestamp * 1000)
  assert.deepEqual(result, { ok: true, timestamp: timestamp * 1000 })
})

test('Stripe signature verification supports multiple signatures and rejects stale or forged callbacks', async () => {
  const multiple = await stripe.verifyStripeWebhookSignature(body, `t=${timestamp},v1=deadbeef,v1=${signature}`, secret, timestamp * 1000)
  assert.equal(multiple.ok, true)
  const stale = await stripe.verifyStripeWebhookSignature(body, signedHeader(), secret, timestamp * 1000 + 301_000)
  assert.deepEqual(stale, { ok: false, reason: 'expired' })
  const forged = await stripe.verifyStripeWebhookSignature(body, signedHeader('0'.repeat(64)), secret, timestamp * 1000)
  assert.deepEqual(forged, { ok: false, reason: 'invalid_signature' })
  const malformed = await stripe.verifyStripeWebhookSignature(body, 't=bad,v1=bad', secret, timestamp * 1000)
  assert.deepEqual(malformed, { ok: false, reason: 'missing_timestamp' })
})

test('Stripe Checkout events normalize into the internal payment envelope', () => {
  const normalized = stripe.normalizeStripeCheckoutWebhook(JSON.parse(body))
  assert.equal(normalized.eventId, 'evt_v506_completed')
  assert.equal(normalized.eventType, 'payment_succeeded')
  assert.equal(normalized.occurredAt, timestamp * 1000)
  assert.equal(normalized.provider, 'stripe')
  assert.deepEqual(normalized.payload, {
    orderId: 'ord_v506',
    providerRef: 'pi_v506',
    accountId: 'acct_v506',
    planId: 'starter',
    cadence: 'monthly',
    amountCents: 1990,
    currency: 'CNY',
  })
})

test('Stripe failed and expired events preserve order identity without fabricating amounts', () => {
  const failed = stripe.normalizeStripeCheckoutWebhook({
    id: 'evt_v506_failed',
    type: 'checkout.session.async_payment_failed',
    created: timestamp,
    data: { object: { object: 'checkout.session', id: 'cs_failed', metadata: { order_id: 'ord_failed' } } },
  })
  assert.equal(failed.eventType, 'payment_failed')
  assert.deepEqual(failed.payload, { orderId: 'ord_failed', providerRef: 'cs_failed' })

  const expired = stripe.normalizeStripeCheckoutWebhook({
    id: 'evt_v506_expired',
    type: 'checkout.session.expired',
    created: timestamp,
    data: { object: { object: 'checkout.session', id: 'cs_expired', client_reference_id: 'ord_expired' } },
  })
  assert.equal(expired.eventType, 'checkout_canceled')
})

test('Stripe readiness accepts the provider webhook secret when the generic secret is absent', () => {
  const result = readiness.evaluatePaymentReadiness({
    COMMERCE_DB: {},
    COMMERCE_MODE: 'test',
    PAYMENT_PROVIDER: 'stripe',
    STRIPE_ENABLED: 'true',
    STRIPE_SECRET_KEY: 'sk_test_v506',
    STRIPE_WEBHOOK_SECRET: 'whsec_v506',
    adapterAvailable: true,
  })
  assert.equal(result.webhookConfigured, true)
  assert.equal(result.webhookCapable, true)
  assert.equal(result.ready, true)
})

test('completed sessions with unpaid status remain pending', () => {
  const pending = stripe.normalizeStripeCheckoutWebhook({
    id: 'evt_v506_pending',
    type: 'checkout.session.completed',
    created: timestamp,
    data: { object: { object: 'checkout.session', id: 'cs_pending', client_reference_id: 'ord_pending', payment_status: 'unpaid' } },
  })
  assert.equal(pending.eventType, 'payment_pending')
})

test('full charge refunds normalize with PaymentIntent metadata while partial refunds are recorded without revoke', () => {
  const refunded = stripe.normalizeStripeCheckoutWebhook({
    id: 'evt_v506_refunded',
    type: 'charge.refunded',
    created: timestamp,
    data: { object: { object: 'charge', id: 'ch_refunded', payment_intent: 'pi_v506', amount: 1990, amount_refunded: 1990, refunded: true, currency: 'cny', metadata: { order_id: 'ord_v506', account_id: 'acct_v506' } } },
  })
  assert.equal(refunded.eventType, 'payment_refunded')
  assert.equal(refunded.payload.orderId, 'ord_v506')
  assert.equal(refunded.payload.amountCents, 1990)
  const partial = stripe.normalizeStripeCheckoutWebhook({
    id: 'evt_v506_partial',
    type: 'charge.refunded',
    created: timestamp,
    data: { object: { object: 'charge', id: 'ch_partial', payment_intent: 'pi_v506', amount: 1990, amount_refunded: 500, currency: 'cny', metadata: { order_id: 'ord_v506' } } },
  })
  assert.equal(partial.eventType, 'payment_refunded')
  assert.equal(partial.payload.partialRefund, true)
  assert.equal(partial.payload.refundAmountCents, 500)
})

