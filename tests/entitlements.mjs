import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const esbuild = require(require.resolve('esbuild', { paths: [require.resolve('vite')] }))
const bundled = await esbuild.build({
  entryPoints: ['src/account-entitlements.ts'],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  write: false,
})
const moduleUrl = `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`
const { PRODUCT_PLANS, createTrialEntitlement, consumeCredits, releaseCredits, isTrialActive, planById, formatPlanPrice } = await import(moduleUrl)

test('product plan catalog exposes a free tier and a recommended paid tier', () => {
  assert.equal(PRODUCT_PLANS[0].id, 'free')
  assert.equal(PRODUCT_PLANS.some(plan => plan.recommended), true)
  assert.ok(PRODUCT_PLANS.filter(plan => plan.id !== 'free').every(plan => (plan.annualPriceCents || 0) < (plan.priceCents || 1) * 12))
  assert.ok(planById('missing').monthlyCredits > 0)
  assert.deepEqual(PRODUCT_PLANS.filter(plan => ['free', 'gentle', 'deep'].includes(plan.id)).map(plan => plan.name), ['免费版', '基础版', '进阶版'])
  assert.equal(formatPlanPrice(planById('gentle'), 'zh'), '¥19.9 / 月')
  assert.equal(formatPlanPrice(planById('deep'), 'zh'), '¥39.9 / 月')
})

test('trial grants credits and expires after the configured window', () => {
  const now = Date.UTC(2027, 0, 1)
  const entitlement = createTrialEntitlement('guest', now)
  assert.equal(entitlement.credits, 2)
  assert.equal(isTrialActive(entitlement, now + 6 * 86_400_000), true)
  assert.equal(isTrialActive(entitlement, now + 8 * 86_400_000), false)
})

test('credit consumption is bounded and never creates negative balance', () => {
  const entitlement = createTrialEntitlement('guest', 100)
  const next = consumeCredits(entitlement, 1, 200)
  assert.equal(next?.credits, 1)
  assert.equal(next?.consumedCredits, 1)
  assert.equal(consumeCredits(entitlement, 99), null)
})


test('failed reading reservations can be released without creating negative usage', () => {
  const consumed = consumeCredits(createTrialEntitlement('guest', 100), 1, 200)
  const released = releaseCredits(consumed, 1, 300)
  assert.equal(released?.credits, 2)
  assert.equal(released?.consumedCredits, 0)
  assert.equal(releaseCredits(released, 1), null)
})
