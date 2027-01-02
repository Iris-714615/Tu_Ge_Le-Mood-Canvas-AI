import { AdminOperationError, defineAdminOperation } from '../admin/control-plane/contracts'
import { int, optional, strictObject } from '../admin/control-plane/schema'
import type { D1DatabaseLike } from '../kernel/runtime-config'
import { creditsForPeriod, planById } from '../account-entitlements'
import { reversalKey } from './entitlement-grant'

type Row = {
  kind: 'order' | 'cycle' | 'subscription'
  id: string
  account_id: string
  cadence: 'monthly' | 'annual'
  plan_id: string
  state: string
  updated_at: number
  grant_key: string | null
  alternate_key: string | null
  subscription_id: string | null
  granted: number | null
  credits: number | null
  mismatch: number
  order_id: string | null
}
export type BillingIssue = 'identity' | 'missing' | 'duplicate' | 'refund' | 'pending' | 'failed' | 'past_due' | 'legacy' | 'units' | 'ok'
type Ledger = { user_id: string; idempotency_key: string; kind: string; units: number; mapped: number }
const size = 20

export async function reconcileBilling(commerce: D1DatabaseLike, account: D1DatabaseLike, page = 1) {
  const result = await commerce.prepare(`SELECT * FROM (
    SELECT 'order' kind, id, account_id, plan_id, cadence, state, updated_at, 'billing-grant:' || id grant_key, NULL alternate_key,
      (SELECT provider_subscription_id FROM app_billing_subscriptions s WHERE s.account_id = o.account_id AND s.order_id = o.id LIMIT 1) subscription_id,
      NULL granted, NULL credits, 0 mismatch, id order_id FROM app_checkout_orders o WHERE state IN ('paid','refunded','failed')
    UNION ALL
    SELECT 'cycle', c.id, c.account_id, c.plan_id, c.cadence, CASE WHEN c.refunded_at IS NULL THEN c.state ELSE 'refunded' END, c.updated_at,
      c.grant_key, 'billing-cycle:' || c.provider || ':' || c.provider_subscription_id || ':' || c.provider_invoice_id,
      c.provider_subscription_id, c.credits_granted, c.credits,
      CASE WHEN s.account_id IS NULL OR s.account_id <> c.account_id OR s.plan_id <> c.plan_id OR s.cadence <> c.cadence OR s.order_id IS NOT c.order_id
        OR (c.order_id IS NOT NULL AND (o.account_id IS NOT c.account_id OR o.plan_id IS NOT c.plan_id OR o.cadence IS NOT c.cadence OR o.provider IS NOT c.provider)) THEN 1 ELSE 0 END,
      c.order_id FROM app_billing_cycles c LEFT JOIN app_billing_subscriptions s
        ON s.provider = c.provider AND s.provider_subscription_id = c.provider_subscription_id
        LEFT JOIN app_checkout_orders o ON o.id = c.order_id
    UNION ALL
    SELECT 'subscription', s.id, s.account_id, s.plan_id, s.cadence, s.status, s.updated_at, NULL, NULL, s.provider_subscription_id, NULL, NULL,
      CASE WHEN s.order_id IS NOT NULL AND (o.account_id IS NOT s.account_id OR o.provider IS NOT s.provider OR o.plan_id IS NOT s.plan_id OR o.cadence IS NOT s.cadence) THEN 1 ELSE 0 END,
      s.order_id FROM app_billing_subscriptions s LEFT JOIN app_checkout_orders o ON o.id = s.order_id
  ) ORDER BY updated_at DESC, kind, id LIMIT ? OFFSET ?`).bind(size + 1, (page - 1) * size).all<Row>()
  const rows = result.results.slice(0, size)
  const lookups = rows.flatMap(row => [row.grant_key, row.alternate_key, row.grant_key && reversalKey(row.grant_key),
    row.subscription_id && `billing-subscription-revoke:${row.subscription_id}`].filter(Boolean).map(key => [row.account_id, key]))
  const events = await account.prepare(`SELECT e.user_id, e.idempotency_key, e.kind, e.units,
    EXISTS(SELECT 1 FROM app_credit_lots l WHERE l.grant_id = e.id) AS mapped FROM json_each(?) k
    JOIN app_credit_events e ON e.user_id = json_extract(k.value, '$[0]') AND e.idempotency_key = json_extract(k.value, '$[1]')`)
    .bind(JSON.stringify(lookups)).all<Ledger>()
  const items = rows.map(row => {
    const find = (key: string | null, kind: string) => events.results.find(e => e.user_id === row.account_id && e.idempotency_key === key && e.kind === kind)
    const grant = find(row.grant_key, 'grant')
    const reversed = row.grant_key && find(reversalKey(row.grant_key), 'revoke')
    const stopped = row.subscription_id && find(`billing-subscription-revoke:${row.subscription_id}`, 'revoke')
    let issue: BillingIssue = 'ok'
    if (row.mismatch) issue = 'identity'
    else if (row.state === 'past_due') issue = 'past_due'
    else if (row.state === 'failed') issue = 'failed'
    else if (row.kind === 'subscription') {
      if (row.state === 'canceled' && !stopped) issue = 'refund'
    } else if (!row.grant_key) issue = 'legacy'
    else if (grant && row.alternate_key !== row.grant_key && find(row.alternate_key, 'grant')) issue = 'duplicate'
    else if (grant && !grant.mapped) issue = 'legacy'
    else if (row.state === 'refunded') {
      if (grant && !reversed && !stopped) issue = 'refund'
    } else if (!grant) issue = 'missing'
    else if (row.kind === 'cycle' && !row.granted) issue = 'pending'
    else if (grant.units !== creditsForPeriod(planById(row.plan_id), row.cadence) || (row.kind === 'cycle' && grant.units !== row.credits)) issue = 'units'
    return { kind: row.kind, record: row.id.slice(-8), reference: (row.order_id ?? row.id).slice(-10), planId: row.plan_id, updatedAt: row.updated_at, issue }
  })
  return { items, page, hasMore: result.results.length > size }
}

export type Reconciliation = Awaited<ReturnType<typeof reconcileBilling>>
const schema = strictObject({ page: optional(int({ min: 1, max: 10000 })) })
export const reconciliationOperation = defineAdminOperation({
  id: 'subscriptions.reconcile', group: 'subscriptions', mode: 'read', risk: 'low', capability: 'admin.subscriptions.read',
  summary: 'Reconcile membership credits', description: 'Compare a page of orders, cycles and subscriptions to the private credit ledger.',
  http: { method: 'GET', path: '/api/admin/billing-reconciliation' }, inputSchema: schema.jsonSchema, parseInput: schema.parse,
  async execute(input, ctx) {
    const account = ctx.env.ACCOUNT_DB as D1DatabaseLike | undefined
    if (!ctx.db || !account?.prepare) throw new AdminOperationError('ledger_unavailable', 'Billing ledgers unavailable', 503)
    try { return await reconcileBilling(ctx.db, account, input.page) }
    catch { throw new AdminOperationError('ledger_unavailable', 'Billing ledgers unavailable', 503) }
  },
})
