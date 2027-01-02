import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createHmac } from 'node:crypto'
import { database, loadBilling } from './billing-sqlite.mjs'
const { reserveCheckout, recordCheckoutSession } = await loadBilling('checkout-reservation')
const { evaluateLaunchReadiness, settlementSchemaReady } = await loadBilling('launch-readiness')
const { registerAccount, loginAccount, resolveAccountUser, logoutAccount } = await loadBilling('../account-auth')
const { handleBillingWebhook } = await loadBilling('settlement')
const commerce = () => database('0006_billing_state', '0008_checkout_orders', '0010_checkout_sessions', '0011_subscription_lifecycle', '0013_billing_settlement')
const account = () => database('0001_account', '0003_entitlements', '0014_credit_lots')
const base = { accountId: 'u1', planId: 'gentle', cadence: 'monthly', amountCents: 1990, currency: 'CNY', idempotencyKey: 'device-a' }
const success = { state: 'created', provider: 'stripe', providerSessionId: 'cs_a', checkoutUrl: 'https://checkout.stripe.com/example', expiresAt: 10000 }
const timeout = { state: 'unavailable', provider: 'stripe', providerSessionId: null, checkoutUrl: null, errorCode: 'provider_timeout' }

test('two devices and simultaneous retries share one order and cannot overwrite a successful session', async () => {
  const db = commerce()
  const reservations = await Promise.all(['a','a','b','c'].map(idempotencyKey => reserveCheckout(db, { ...base, idempotencyKey }, 'stripe', 5)))
  assert.equal(new Set(reservations.map(r => r.order.id)).size, 1)
  assert.equal(reservations.filter(r => !r.replayed).length, 1)
  const { order } = reservations[0]
  await recordCheckoutSession(db, order, success, 10)
  assert.equal((await recordCheckoutSession(db, order, timeout, 20)).checkoutUrl, success.checkoutUrl)
  assert.equal((await reserveCheckout(db, base, 'stripe', 30)).order.id, order.id)
  assert.equal((await reserveCheckout(db, { ...base, planId: 'deep' }, 'stripe', 30)).error, 'checkout_in_progress')
  assert.equal((await reserveCheckout(db, { ...base, idempotencyKey: 'a', cadence: 'annual' }, 'stripe', 30)).error, 'idempotency_conflict')
  assert.equal((await reserveCheckout(db, { ...base, idempotencyKey: 'a' }, 'stripe', 10000)).error, 'checkout_closed')
  assert.notEqual((await reserveCheckout(db, base, 'stripe', 10001)).order.id, order.id)
})
test('unresolved, paid and pending orders cannot open a second checkout', async () => {
  const db = commerce()
  const { order } = await reserveCheckout(db, base, 'stripe', 10)
  await recordCheckoutSession(db, order, timeout, 15)
  assert.equal((await reserveCheckout(db, base, 'stripe', 20)).order.id, order.id)
  assert.equal((await reserveCheckout(db, base, 'stripe', 86400010)).error, 'checkout_review_required')
  const other = { ...base, idempotencyKey: 'b' }
  db.db.exec("UPDATE app_checkout_orders SET state='pending'")
  assert.equal((await reserveCheckout(db, other, 'stripe', 40)).error, 'checkout_in_progress')
  db.db.exec("UPDATE app_checkout_orders SET state='paid'")
  assert.equal(await recordCheckoutSession(db, order, success, 50), null)
  assert.equal((await reserveCheckout(db, other, 'stripe', 51)).error, 'subscription_already_exists')
  assert.ok((await reserveCheckout(db, { ...base, accountId: 'u2' }, 'stripe', 60)).order)
})
test('launch checks both actual schemas and rejects local-only AI or test payments', async () => {
  assert.equal(await settlementSchemaReady(account(), commerce()), true)
  assert.equal(await settlementSchemaReady(database('0001_account'), commerce()), false)
  assert.equal(await settlementSchemaReady(account(), database('0008_checkout_orders')), false)
  const ready = { accountDb: true, commerceDb: true, webhookSecret: true, sessionSecret: true, siteUrl: true, artworkBucket: true, migrationsReady: true, livePayment: true, publicReading: true }
  for (const key of ['publicReading','livePayment','migrationsReady']) assert.equal(evaluateLaunchReadiness({ ...ready, [key]: false }).ready, false)
})
test('local signup, second device login, signed payment replay, account credits and independent logout', async () => {
  const users = account(), db = commerce(), url = new URL('https://example.test/')
  const input = { email: 'draw@example.test', displayName: 'Test', password: crypto.randomUUID() }
  const post = () => new Request(url, { method: 'POST', body: JSON.stringify(input) })
  const registered = await registerAccount(users, post(), url)
  assert.ok(registered.ok)
  const login = await loginAccount(users, post(), url)
  assert.equal(login.user.id, registered.user.id)
  const me = result => new Request(url, { headers: { cookie: result.cookie.split(';')[0] } })
  const user = await resolveAccountUser(me(login), users)
  const { order } = await reserveCheckout(db, { ...base, accountId: user.id }, 'stripe')
  await recordCheckoutSession(db, order, { ...success, expiresAt: Date.now() + 60000 })
  const secret = crypto.randomUUID(), time = Math.floor(Date.now() / 1000)
  const object = { object: 'checkout.session', id: 'cs_a', payment_status: 'paid', subscription: 'sub_a', currency: 'cny', amount_total: 1990, metadata: { account_id: user.id, order_id: order.id, plan_id: 'gentle', cadence: 'monthly' } }
  const body = JSON.stringify({ id: 'evt_paid', type: 'checkout.session.completed', created: time, data: { object } })
  const digest = createHmac('sha256', secret).update(`${time}.${body}`).digest('hex')
  for (let i = 0; i < 2; i++) {
    const request = new Request(url, { method: 'POST', body, headers: { 'Stripe-Signature': `t=${time},v1=${digest}` } })
    const res = await handleBillingWebhook(request, { ACCOUNT_DB: users, COMMERCE_DB: db, STRIPE_WEBHOOK_SECRET: secret })
    assert.equal(res.status, 200, await res.text())
  }
  assert.equal(users.db.prepare('SELECT credits FROM app_entitlements').get().credits, 32)
  assert.equal((await reserveCheckout(db, { ...base, accountId: user.id, idempotencyKey: 'b' }, 'stripe')).error, 'subscription_already_exists')
  await logoutAccount(users, me(login), url)
  assert.equal(await resolveAccountUser(me(login), users), null)
  assert.equal((await resolveAccountUser(me(registered), users)).id, user.id)
})
