import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const esbuild = require(require.resolve('esbuild', { paths: [require.resolve('vite')] }))
const bundled = await esbuild.build({ entryPoints: ['src/billing/billing-history.ts'], bundle: true, format: 'esm', platform: 'neutral', write: false })
const moduleUrl = `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`
const { buildBillingHistory } = await import(moduleUrl)

const base = { id: 'sub_1', provider: 'stripe', providerSubscriptionId: 'sub_1', providerCustomerId: 'cus_1', accountId: 'u1', orderId: 'ord_1', planId: 'gentle', cadence: 'monthly', status: 'active', currentPeriodStart: 100, currentPeriodEnd: 200, cancelAtPeriodEnd: false, canceledAt: null, defaultPaymentMethodStatus: 'ok', lastInvoiceId: 'in_1', createdAt: 100, updatedAt: 100 }

test('billing history surfaces failed payment and past_due recovery signals', () => {
  const result = buildBillingHistory({
    subscription: { ...base, status: 'past_due', updatedAt: 500 },
    orders: [{ id: 'ord_2', planId: 'gentle', cadence: 'monthly', amountCents: 1990, currency: 'CNY', state: 'failed', provider: 'stripe', providerErrorCode: 'card_declined', createdAt: 400, updatedAt: 450 }],
    cycles: [{ id: 'cycle_1', invoiceId: 'in_1', subscriptionId: 'sub_1', planId: 'gentle', cadence: 'monthly', state: 'paid', periodStart: 100, periodEnd: 200, amountCents: 1990, currency: 'CNY', credits: 30, creditsGranted: false, occurredAt: 300, updatedAt: 350 }],
    now: 600,
  })
  assert.equal(result.entries.length, 2)
  assert.deepEqual(result.anomalies.map(item => item.code), ['past_due', 'payment_failed', 'grant_pending'])
})

test('unfinished checkout becomes a warning after the recovery window', () => {
  const result = buildBillingHistory({
    subscription: null,
    orders: [{ id: 'ord_stale', planId: 'deep', cadence: 'annual', amountCents: 39900, currency: 'CNY', state: 'pending', provider: 'stripe', providerErrorCode: null, createdAt: 1, updatedAt: 1 }],
    cycles: [],
    now: 31 * 60 * 1000,
  })
  assert.equal(result.anomalies[0]?.code, 'checkout_stale')
  assert.equal(result.anomalies[0]?.severity, 'warning')
})
