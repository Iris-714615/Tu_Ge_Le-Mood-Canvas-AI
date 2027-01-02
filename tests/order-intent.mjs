import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const esbuild = require(require.resolve('esbuild', { paths: [require.resolve('vite')] }))
const bundled = await esbuild.build({ entryPoints: ['src/billing/order-intent.ts'], bundle: true, format: 'esm', platform: 'neutral', write: false })
const moduleUrl = `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`
const { createCheckoutOrderIntent, canRetryCheckoutOrder, checkoutOrderNextAction, isTerminalCheckoutOrder, mapCheckoutOrderRow } = await import(moduleUrl)

test('checkout order intent is stable and starts in created state', () => {
  const order = createCheckoutOrderIntent({ accountId: 'u1', planId: 'gentle', cadence: 'monthly', amountCents: 1990, idempotencyKey: 'checkout-1', id: 'ord_test', now: 100 })
  assert.equal(order.id, 'ord_test')
  assert.equal(order.state, 'created')
  assert.equal(order.provider, 'pending')
  assert.equal(order.updatedAt, 100)
})

test('checkout order next actions preserve payment boundary', () => {
  assert.equal(checkoutOrderNextAction({ state: 'created' }), 'connect_payment')
  assert.equal(checkoutOrderNextAction({ state: 'pending' }), 'await_payment')
  assert.equal(checkoutOrderNextAction({ state: 'paid' }), 'continue')
  assert.equal(checkoutOrderNextAction({ state: 'failed' }), 'retry')
  assert.equal(canRetryCheckoutOrder({ state: 'canceled' }), true)
  assert.equal(isTerminalCheckoutOrder({ state: 'refunded' }), true)
})

test('checkout order rows map without leaking provider identity assumptions', () => {
  const order = mapCheckoutOrderRow({ id: 'ord_1', account_id: 'u1', plan_id: 'deep', cadence: 'annual', amount_cents: 39900, currency: 'CNY', state: 'pending', provider: 'pending', provider_ref: null, idempotency_key: 'k', created_at: 1, updated_at: 2 })
  assert.deepEqual(order, { id: 'ord_1', accountId: 'u1', planId: 'deep', cadence: 'annual', amountCents: 39900, currency: 'CNY', state: 'pending', provider: 'pending', providerRef: null, providerSessionId: null, checkoutUrl: null, checkoutUrlExpiresAt: null, providerErrorCode: null, sessionCreatedAt: null, idempotencyKey: 'k', createdAt: 1, updatedAt: 2 })
})

test('checkout mapping never relabels an order in another currency as CNY', () => {
  assert.throws(() => mapCheckoutOrderRow({ currency: 'USD' }), /unsupported_order_currency/)
})
