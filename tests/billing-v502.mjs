import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const esbuild = require(require.resolve('esbuild', { paths: [require.resolve('vite')] }))

async function load(entry) {
  const bundled = await esbuild.build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'neutral', write: false })
  return import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`)
}

const webhook = await load('src/billing/order-webhook.ts')
const signing = await load('src/billing/webhook.ts')
const grants = await load('src/billing/entitlement-grant.ts')

const order = { accountId: 'u1', planId: 'gentle', cadence: 'monthly', amountCents: 1990, currency: 'CNY', provider: 'waffo', providerRef: 'pay_1' }

test('checkout webhook extracts provider metadata and normalizes Unix seconds', () => {
  const event = webhook.parseCheckoutWebhook({
    eventId: 'evt_1', eventType: 'payment.succeeded', occurredAt: 1_700_000_000,
    payload: { order_id: 'ord_1', provider_ref: 'pay_1', account_id: 'u1', plan_id: 'gentle', cadence: 'monthly', amount_cents: 1990, currency: 'cny' },
  })
  assert.equal(event.orderId, 'ord_1')
  assert.equal(event.providerRef, 'pay_1')
  assert.equal(event.amountCents, 1990)
  assert.equal(event.currency, 'CNY')
  assert.ok(event.occurredAt > 1_000_000_000_000)
  assert.deepEqual(webhook.validateCheckoutWebhookOrder(event, order), { ok: true })
})

test('checkout webhook rejects amount, identity and provider reference mismatches', () => {
  const event = webhook.parseCheckoutWebhook({ eventId: 'evt_2', eventType: 'payment.succeeded', occurredAt: Date.now(), payload: { orderId: 'ord_1', providerRef: 'pay_other', accountId: 'u2', amountCents: 1, currency: 'USD' } })
  assert.equal(webhook.validateCheckoutWebhookOrder(event, order).ok, false)
  const decimalAmount = webhook.parseCheckoutWebhook({ eventId: 'evt_decimal', eventType: 'payment.pending', occurredAt: Date.now(), payload: { orderId: 'ord_1', amount: '19.90', currency: 'CNY' } })
  assert.equal(decimalAmount.amountCents, 1990)
  assert.equal(webhook.validateCheckoutWebhookOrder({ ...event, accountId: null, amountCents: null, currency: null }, order).reason, 'provider_ref_mismatch')
})

test('webhook timing rejects only future events beyond the skew window', () => {
  const now = 1_000_000
  assert.equal(signing.validateWebhookTiming(now + 4 * 60 * 1000, now), true)
  assert.equal(signing.validateWebhookTiming(now + 6 * 60 * 1000, now), false)
})

test('webhook signature accepts the documented sha256 prefix', async () => {
  const body = '{"eventId":"evt_1"}'
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode('secret'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const digest = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)))
  let binary = ''
  for (const byte of digest) binary += String.fromCharCode(byte)
  const signature = btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
  assert.equal(await signing.verifyWebhookSignature(body, `sha256=${signature}`, 'secret'), true)
})

function makeDb() {
  const entitlement = { user_id: 'u1', plan_id: 'free', credits: 2, granted_credits: 2, consumed_credits: 0, trial_started_at: '2027-01-01T00:00:00.000Z', trial_ends_at: '2027-01-08T00:00:00.000Z', active_until: '2027-01-08T00:00:00.000Z', created_at: '2027-01-01T00:00:00.000Z', updated_at: '2027-01-01T00:00:00.000Z' }
  const events = new Map()
  return {
    entitlement,
    events,
    prepare(query) {
      let values = []
      return {
        bind(...args) { values = args; return this },
        async first() {
          if (query.includes('SELECT balance_after')) {
            const [, key, kind] = values
            const event = events.get(`${values[0]}:${key}`)
            return event?.kind === kind ? { balance_after: event.balance_after } : null
          }
          if (query.includes('SELECT units')) {
            const event = events.get(`${values[0]}:${values[1]}`)
            return event ? { units: event.units } : null
          }
          if (query.includes('SELECT user_id')) return { ...entitlement }
          return null
        },
        async run() {
          if (query.startsWith('UPDATE app_entitlements')) {
            if (query.includes('MAX(0, granted_credits - ?)')) {
              const [credits, delta, updatedAt, userId] = values
              entitlement.credits = credits
              entitlement.granted_credits = Math.max(0, entitlement.granted_credits - delta)
              entitlement.updated_at = updatedAt
              assert.equal(userId, 'u1')
            } else {
              const [planId, credits, delta, activeUntil, updatedAt, userId] = values
              entitlement.plan_id = planId
              entitlement.credits = credits
              entitlement.granted_credits += delta
              entitlement.trial_ends_at = null
              entitlement.active_until = activeUntil
              entitlement.updated_at = updatedAt
              assert.equal(userId, 'u1')
            }
            return { meta: { changes: 1 } }
          }
          if (query.startsWith('INSERT INTO app_credit_events')) {
            const [id, userId, key, kind, units, balanceAfter, createdAt] = values
            const mapKey = `${userId}:${key}`
            if (events.has(mapKey)) throw new Error('UNIQUE')
            events.set(mapKey, { id, kind, units, balance_after: balanceAfter, created_at: createdAt })
            return { meta: { changes: 1 } }
          }
          return { meta: { changes: 1 } }
        },
        async all() { return { results: [] } },
      }
    },
    async batch() { return [] },
  }
}

test('grant is idempotent and refund revokes only unused credits', async () => {
  const db = makeDb()
  const first = await grants.grantAccountEntitlementForOrder(db, { userId: 'u1', orderId: 'ord_1', planId: 'gentle', cadence: 'monthly', now: Date.UTC(2027, 0, 2) })
  assert.equal(first.granted, true)
  assert.equal(first.entitlement.credits, 32)
  const replay = await grants.grantAccountEntitlementForOrder(db, { userId: 'u1', orderId: 'ord_1', planId: 'gentle', cadence: 'monthly', now: Date.UTC(2027, 0, 2) })
  assert.equal(replay.replayed, true)
  assert.equal(replay.entitlement.credits, 32)
  const refund = await grants.revokeAccountEntitlementForOrder(db, { userId: 'u1', orderId: 'ord_1', now: Date.UTC(2027, 0, 3) })
  assert.equal(refund.revoked, true)
  assert.equal(refund.units, 30)
  assert.equal(refund.entitlement.credits, 2)
  const refundReplay = await grants.revokeAccountEntitlementForOrder(db, { userId: 'u1', orderId: 'ord_1', now: Date.UTC(2027, 0, 3) })
  assert.equal(refundReplay.replayed, true)
})
