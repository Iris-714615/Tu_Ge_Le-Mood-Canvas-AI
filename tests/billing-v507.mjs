import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const esbuild = require(require.resolve('esbuild', { paths: [require.resolve('vite')] }))

async function load(entry) {
  const bundled = await esbuild.build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'neutral', write: false })
  return import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`)
}

const stripe = await load('src/billing/stripe-webhook.ts')
const lifecycle = await load('src/billing/subscription-lifecycle.ts')

const created = 1_800_000_000

test('Stripe invoice.paid normalizes subscription and period identity', () => {
  const event = stripe.normalizeStripeCheckoutWebhook({
    id: 'evt_v507_invoice_paid',
    type: 'invoice.paid',
    created,
    data: { object: {
      object: 'invoice',
      id: 'in_v507_1',
      subscription: 'sub_v507_1',
      customer: 'cus_v507_1',
      amount_paid: 1990,
      currency: 'cny',
      period_start: created,
      period_end: created + 30 * 86400,
      metadata: { account_id: 'acct_v507', order_id: 'ord_v507', plan_id: 'gentle', cadence: 'monthly' },
    } },
  })
  assert.equal(event.eventType, 'subscription_invoice_paid')
  assert.equal(event.payload.invoiceId, 'in_v507_1')
  assert.equal(event.payload.subscriptionId, 'sub_v507_1')
  assert.equal(event.payload.accountId, 'acct_v507')
  assert.equal(event.payload.periodStart, created * 1000)
  assert.equal(event.payload.periodEnd, (created + 30 * 86400) * 1000)
  assert.equal(event.payload.credits, 30)
})

test('subscription lifecycle states map cancellation and payment failures safely', () => {
  assert.equal(lifecycle.normalizeSubscriptionStatus('active', true, created * 1000 + 86400000, created * 1000), 'canceling')
  assert.equal(lifecycle.normalizeSubscriptionStatus('active', true, created * 1000 - 86400000, created * 1000), 'expired')
  assert.equal(lifecycle.normalizeSubscriptionStatus('past_due', false, null, created * 1000), 'past_due')
})

test('Stripe subscription deleted events retain identity without inventing an order', () => {
  const event = stripe.normalizeStripeCheckoutWebhook({
    id: 'evt_v507_deleted',
    type: 'customer.subscription.deleted',
    created,
    data: { object: {
      object: 'subscription',
      id: 'sub_v507_deleted',
      customer: 'cus_v507_deleted',
      status: 'canceled',
      canceled_at: created,
      current_period_start: created,
      current_period_end: created + 30 * 86400,
      metadata: { account_id: 'acct_v507', plan_id: 'deep', cadence: 'monthly' },
    } },
  })
  assert.equal(event.eventType, 'subscription_deleted')
  assert.equal(event.payload.orderId, 'sub_v507_deleted')
  assert.equal(event.payload.subscriptionId, 'sub_v507_deleted')
  assert.equal(event.payload.subscriptionStatus, 'canceled')
})

test('V507 migration creates unique subscription and invoice cycle ledgers', async () => {
  const sql = await readFile('app-migrations/0011_subscription_lifecycle.sql', 'utf8')
  assert.match(sql, /CREATE TABLE IF NOT EXISTS app_billing_subscriptions/)
  assert.match(sql, /UNIQUE\(provider, provider_subscription_id\)/)
  assert.match(sql, /CREATE TABLE IF NOT EXISTS app_billing_cycles/)
  assert.match(sql, /UNIQUE\(provider, provider_invoice_id\)/)
})

