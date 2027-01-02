import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const esbuild = require(require.resolve('esbuild', { paths: [require.resolve('vite')] }))
const bundled = await esbuild.build({ entryPoints: ['src/billing/billing-history.ts'], bundle: true, format: 'esm', platform: 'neutral', write: false })
const moduleUrl = `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`
const { buildBillingHistory, renderBillingHistoryCsv } = await import(moduleUrl)

const order = { id: 'ord_1', planId: 'gentle', cadence: 'monthly', amountCents: 1990, currency: 'CNY', state: 'paid', provider: 'stripe', providerErrorCode: null, createdAt: 100, updatedAt: 500 }
const cycle = { id: 'cy_1', invoiceId: 'in_1', subscriptionId: 'sub_1', planId: 'gentle', cadence: 'monthly', state: 'paid', periodStart: 100, periodEnd: 200, amountCents: 1990, currency: 'CNY', credits: 30, creditsGranted: true, occurredAt: 300, updatedAt: 350 }

test('billing csv exports safe bilingual columns without provider references', () => {
  const history = buildBillingHistory({ subscription: null, orders: [order], cycles: [cycle] })
  const csv = renderBillingHistoryCsv(history, 'zh')
  assert.match(csv, /类型,方案,周期,状态,金额,额度,日期/)
  assert.match(csv, /会员订单,gentle,按月,已支付,CNY 19.90/)
  assert.match(csv, /订阅账期,gentle,按月,已支付,CNY 19.90,30/)
  assert.doesNotMatch(csv, /ord_1|in_1|sub_1|stripe|provider/)
  assert.match(renderBillingHistoryCsv(history, 'en'), /Type,Plan,Cadence,Status,Amount,Credits,Date/)
})

test('billing csv quotes values that could break a row', () => {
  const history = buildBillingHistory({ subscription: null, orders: [{ ...order, planId: 'deep,"annual"' }], cycles: [] })
  assert.match(renderBillingHistoryCsv(history, 'en'), /"deep,""annual"""/)
})
