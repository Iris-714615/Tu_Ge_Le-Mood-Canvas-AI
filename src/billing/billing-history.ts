import type { D1DatabaseLike } from '../kernel/runtime-config'
import { readBillingSubscription, type BillingSubscription } from './subscription-lifecycle'

export type BillingHistoryOrder = {
  id: string
  planId: string
  cadence: 'monthly' | 'annual'
  amountCents: number
  currency: string
  state: 'created' | 'pending' | 'paid' | 'failed' | 'canceled' | 'refunded'
  provider: string
  providerErrorCode: string | null
  createdAt: number
  updatedAt: number
}

export type BillingHistoryCycle = {
  id: string
  invoiceId: string
  subscriptionId: string
  planId: string
  cadence: 'monthly' | 'annual'
  state: 'paid' | 'failed' | 'pending' | 'refunded'
  periodStart: number | null
  periodEnd: number | null
  amountCents: number | null
  currency: string | null
  credits: number
  creditsGranted: boolean
  occurredAt: number
  updatedAt: number
}

export type BillingHistoryAnomaly = {
  code: 'payment_failed' | 'past_due' | 'grant_pending' | 'checkout_stale'
  severity: 'warning' | 'error'
  sourceId: string
  occurredAt: number
}

export type BillingHistoryEntry =
  | ({ kind: 'order' } & BillingHistoryOrder)
  | ({ kind: 'cycle' } & BillingHistoryCycle)

export type BillingHistory = {
  subscription: BillingSubscription | null
  orders: BillingHistoryOrder[]
  cycles: BillingHistoryCycle[]
  entries: BillingHistoryEntry[]
  anomalies: BillingHistoryAnomaly[]
  lastUpdatedAt: number | null
}

type OrderRow = {
  id: string
  plan_id: string
  cadence: 'monthly' | 'annual'
  amount_cents: number
  currency: string
  state: BillingHistoryOrder['state']
  provider: string
  provider_error_code: string | null
  created_at: number
  updated_at: number
}

type CycleRow = {
  id: string
  provider_invoice_id: string
  provider_subscription_id: string
  plan_id: string
  cadence: 'monthly' | 'annual'
  state: BillingHistoryCycle['state']
  period_start: number | null
  period_end: number | null
  amount_cents: number | null
  currency: string | null
  credits: number
  credits_granted: number
  occurred_at: number
  updated_at: number
}

function normalizeLimit(limit: number) {
  if (!Number.isFinite(limit)) return 12
  return Math.max(1, Math.min(30, Math.floor(limit)))
}

export function buildBillingHistory(input: {
  subscription: BillingSubscription | null
  orders: BillingHistoryOrder[]
  cycles: BillingHistoryCycle[]
  now?: number
}): BillingHistory {
  const now = input.now ?? Date.now()
  const anomalies: BillingHistoryAnomaly[] = []
  if (input.subscription?.status === 'past_due') {
    anomalies.push({ code: 'past_due', severity: 'error', sourceId: input.subscription.id, occurredAt: input.subscription.updatedAt })
  }
  const lastSuccess = Math.max(0, ...input.cycles.filter(c => c.state === 'paid' || c.state === 'refunded').map(c => c.occurredAt),
    ...input.orders.filter(o => o.state === 'paid' || o.state === 'refunded').map(o => o.updatedAt))
  for (const cycle of input.cycles) {
    if (cycle.state === 'failed' && cycle.occurredAt > lastSuccess && (!input.subscription || (input.subscription.status === 'past_due' && cycle.invoiceId === input.subscription.lastInvoiceId))) anomalies.push({ code: 'payment_failed', severity: 'error', sourceId: cycle.id, occurredAt: cycle.occurredAt })
    if (cycle.state === 'paid' && !cycle.creditsGranted) anomalies.push({ code: 'grant_pending', severity: 'warning', sourceId: cycle.id, occurredAt: cycle.updatedAt })
  }
  for (const order of input.orders) {
    if (order.updatedAt <= lastSuccess) continue
    if ((order.state === 'created' || order.state === 'pending') && now - order.updatedAt > 30 * 60 * 1000) {
      anomalies.push({ code: 'checkout_stale', severity: 'warning', sourceId: order.id, occurredAt: order.updatedAt })
    }
    if (order.state === 'failed') anomalies.push({ code: 'payment_failed', severity: 'error', sourceId: order.id, occurredAt: order.updatedAt })
  }
  anomalies.sort((left, right) => right.occurredAt - left.occurredAt)
  const entries: BillingHistoryEntry[] = [
    ...input.orders.map(order => ({ kind: 'order' as const, ...order })),
    ...input.cycles.map(cycle => ({ kind: 'cycle' as const, ...cycle })),
  ].sort((left, right) => (right.kind === 'order' ? right.updatedAt : right.occurredAt) - (left.kind === 'order' ? left.updatedAt : left.occurredAt))
  const timestamps = [...input.orders.map(order => order.updatedAt), ...input.cycles.map(cycle => cycle.updatedAt), ...(input.subscription ? [input.subscription.updatedAt] : [])]
  return {
    subscription: input.subscription,
    orders: input.orders,
    cycles: input.cycles,
    entries,
    anomalies,
    lastUpdatedAt: timestamps.length ? Math.max(...timestamps) : null,
  }
}

export async function readBillingHistory(db: D1DatabaseLike, accountId: string, limit = 12, now = Date.now()): Promise<BillingHistory> {
  const safeLimit = normalizeLimit(limit)
  const [orderRows, cycleRows, subscription] = await Promise.all([
    db.prepare(`SELECT id, plan_id, cadence, amount_cents, currency, state, provider, provider_error_code, created_at, updated_at
      FROM app_checkout_orders o WHERE account_id = ?
        AND NOT EXISTS (SELECT 1 FROM app_billing_cycles c WHERE c.account_id = o.account_id
          AND c.order_id = o.id AND c.provider = o.provider AND c.grant_key = 'billing-grant:' || o.id
          AND c.state = 'paid' AND c.plan_id = o.plan_id AND c.cadence = o.cadence
          AND c.amount_cents = o.amount_cents AND c.currency = o.currency
          AND (o.state <> 'refunded' OR c.refunded_at IS NOT NULL))
      ORDER BY updated_at DESC LIMIT ?`).bind(accountId, safeLimit).all<OrderRow>(),
    db.prepare(`SELECT id, provider_invoice_id, provider_subscription_id, plan_id, cadence, CASE WHEN refunded_at IS NULL THEN state ELSE 'refunded' END AS state, period_start, period_end, amount_cents, currency, credits, credits_granted, occurred_at, updated_at
      FROM app_billing_cycles WHERE account_id = ? ORDER BY occurred_at DESC LIMIT ?`).bind(accountId, safeLimit).all<CycleRow>(),
    readBillingSubscription(db, accountId),
  ])
  const orders = orderRows.results.map(row => ({
    id: row.id,
    planId: row.plan_id,
    cadence: row.cadence,
    amountCents: Number(row.amount_cents),
    currency: row.currency,
    state: row.state,
    provider: row.provider,
    providerErrorCode: row.provider_error_code ?? null,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  }))
  const cycles = cycleRows.results.map(row => ({
    id: row.id,
    invoiceId: row.provider_invoice_id,
    subscriptionId: row.provider_subscription_id,
    planId: row.plan_id,
    cadence: row.cadence,
    state: row.state,
    periodStart: row.period_start == null ? null : Number(row.period_start),
    periodEnd: row.period_end == null ? null : Number(row.period_end),
    amountCents: row.amount_cents == null ? null : Number(row.amount_cents),
    currency: row.currency ?? null,
    credits: Number(row.credits),
    creditsGranted: Number(row.credits_granted) === 1,
    occurredAt: Number(row.occurred_at),
    updatedAt: Number(row.updated_at),
  }))
  return buildBillingHistory({ subscription, orders, cycles, now })
}


function csvCell(value: unknown) {
  const raw = value == null ? '' : String(value)
  const text = /^\s*[=+@-]|^[\t\r\n]/.test(raw) ? `'${raw}` : raw
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

export function renderBillingHistoryCsv(history: BillingHistory, locale: 'zh' | 'en' = 'zh') {
  const header = locale === 'en'
    ? ['Type', 'Plan', 'Cadence', 'Status', 'Amount', 'Credits', 'Date']
    : ['类型', '方案', '周期', '状态', '金额', '额度', '日期']
  const typeLabel = (kind: BillingHistoryEntry['kind']) => locale === 'en' ? (kind === 'order' ? 'Membership order' : 'Subscription cycle') : (kind === 'order' ? '会员订单' : '订阅账期')
  const cadenceLabel = (cadence: BillingHistoryOrder['cadence']) => locale === 'en' ? (cadence === 'annual' ? 'Annual' : 'Monthly') : (cadence === 'annual' ? '按年' : '按月')
  const stateLabel = (state: BillingHistoryEntry['state']) => locale === 'en'
    ? ({ created: 'Checkout started', pending: 'Processing', paid: 'Paid', failed: 'Payment failed', canceled: 'Canceled', refunded: 'Refunded' } as Record<string, string>)[state]
    : ({ created: '已创建订单', pending: '处理中', paid: '已支付', failed: '支付失败', canceled: '已取消', refunded: '已退款' } as Record<string, string>)[state]
  const amount = (cents: number | null | undefined, currency: string | null | undefined) => cents == null ? '' : `${currency ?? 'CNY'} ${(cents / 100).toFixed(2)}`
  const rows = history.entries.map(entry => [
    typeLabel(entry.kind),
    entry.planId,
    cadenceLabel(entry.cadence),
    stateLabel(entry.state),
    amount(entry.amountCents, entry.currency),
    entry.kind === 'cycle' && entry.state === 'paid' ? (entry.creditsGranted ? entry.credits : locale === 'en' ? 'Pending' : '待到账') : '',
    new Date(entry.kind === 'cycle' ? entry.occurredAt : entry.updatedAt).toISOString(),
  ])
  return [header, ...rows].map(row => row.map(csvCell).join(',')).join('\n') + '\n'
}

// Internal cycle IDs embed invoice references. Use response-local row keys.
export function publicBillingHistory(history: BillingHistory) {
  const keys = new Map(history.entries.map((entry, index) => [entry.id, `row-${index}`]))
  return {
    lastUpdatedAt: history.lastUpdatedAt,
    entries: history.entries.map(entry => ({
      id: keys.get(entry.id), kind: entry.kind, planId: entry.planId, cadence: entry.cadence, state: entry.state,
      amountCents: entry.amountCents, currency: entry.currency, updatedAt: entry.updatedAt,
      ...(entry.kind === 'cycle' ? { occurredAt: entry.occurredAt, creditsGranted: entry.creditsGranted, credits: entry.creditsGranted ? entry.credits : 0 } : {}),
    })),
    anomalies: history.anomalies.map(item => ({ ...item, sourceId: keys.get(item.sourceId) ?? 'subscription' })),
  }
}

export function publicSubscription(subscription: BillingSubscription | null) {
  if (!subscription) return null
  const { status, currentPeriodEnd, cancelAtPeriodEnd } = subscription
  return { status, currentPeriodEnd, cancelAtPeriodEnd }
}
