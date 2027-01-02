import type { D1DatabaseLike } from '../kernel/runtime-config'
import type { CheckoutWebhookEvent } from './order-webhook'
import { grantAccountEntitlementForBillingCycle, revokeAccountEntitlementForSubscription } from './entitlement-grant'

export type SubscriptionStatus = 'trialing' | 'active' | 'past_due' | 'canceling' | 'canceled' | 'expired'
export type SubscriptionEventKind = 'subscription_invoice_paid' | 'subscription_invoice_failed' | 'subscription_updated' | 'subscription_deleted'

export type BillingSubscription = {
  id: string
  provider: string
  providerSubscriptionId: string
  providerCustomerId: string | null
  accountId: string
  orderId: string | null
  planId: string
  cadence: 'monthly' | 'annual'
  status: SubscriptionStatus
  currentPeriodStart: number | null
  currentPeriodEnd: number | null
  cancelAtPeriodEnd: boolean
  canceledAt: number | null
  defaultPaymentMethodStatus: string | null
  lastInvoiceId: string | null
  createdAt: number
  updatedAt: number
}

type SubscriptionRow = {
  id: string
  provider: string
  provider_subscription_id: string
  provider_customer_id: string | null
  account_id: string
  order_id: string | null
  plan_id: string
  cadence: 'monthly' | 'annual'
  status: SubscriptionStatus
  current_period_start: number | null
  current_period_end: number | null
  cancel_at_period_end: number
  canceled_at: number | null
  default_payment_method_status: string | null
  last_invoice_id: string | null
  created_at: number
  updated_at: number
}

type SubscriptionInput = {
  checkoutOnly?: boolean
  invoiceFailure?: boolean
  provider: string
  providerSubscriptionId: string
  providerCustomerId?: string | null
  accountId: string
  orderId?: string | null
  planId: string
  cadence: 'monthly' | 'annual'
  status: SubscriptionStatus
  currentPeriodStart?: number | null
  currentPeriodEnd?: number | null
  cancelAtPeriodEnd?: boolean
  canceledAt?: number | null
  defaultPaymentMethodStatus?: string | null
  lastInvoiceId?: string | null
  now?: number
}

type CycleInput = {
  provider: string
  providerInvoiceId: string
  providerSubscriptionId: string
  accountId: string
  orderId?: string | null
  planId: string
  cadence: 'monthly' | 'annual'
  state: 'paid' | 'failed' | 'pending'
  periodStart?: number | null
  periodEnd?: number | null
  amountCents?: number | null
  currency?: string | null
  grantKey: string | null
  paymentIntent: string | null
  eventId: string
  occurredAt: number
  now?: number
}

function mapSubscription(row: SubscriptionRow | null): BillingSubscription | null {
  if (!row) return null
  return {
    id: row.id,
    provider: row.provider,
    providerSubscriptionId: row.provider_subscription_id,
    providerCustomerId: row.provider_customer_id ?? null,
    accountId: row.account_id,
    orderId: row.order_id ?? null,
    planId: row.plan_id,
    cadence: row.cadence,
    status: row.status,
    currentPeriodStart: row.current_period_start == null ? null : Number(row.current_period_start),
    currentPeriodEnd: row.current_period_end == null ? null : Number(row.current_period_end),
    cancelAtPeriodEnd: Number(row.cancel_at_period_end) === 1,
    canceledAt: row.canceled_at == null ? null : Number(row.canceled_at),
    defaultPaymentMethodStatus: row.default_payment_method_status ?? null,
    lastInvoiceId: row.last_invoice_id ?? null,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  }
}

export function isSubscriptionEvent(eventType: string): eventType is SubscriptionEventKind {
  return eventType === 'subscription_invoice_paid' || eventType === 'subscription_invoice_failed' || eventType === 'subscription_updated' || eventType === 'subscription_deleted'
}

export function normalizeSubscriptionStatus(value: unknown, cancelAtPeriodEnd = false, currentPeriodEnd: number | null = null, now = Date.now()): SubscriptionStatus {
  if (value === 'canceled' || value === 'expired') return value
  if (value === 'past_due' || value === 'unpaid' || value === 'incomplete' || value === 'paused') return 'past_due'
  if (value === 'incomplete_expired') return 'expired'
  if (cancelAtPeriodEnd && currentPeriodEnd != null && currentPeriodEnd > now) return 'canceling'
  if (cancelAtPeriodEnd) return 'expired'
  if (value === 'trialing' || value === 'active' || value === 'canceling') return value
  return 'past_due'
}

export async function readBillingSubscription(db: D1DatabaseLike, accountId: string): Promise<BillingSubscription | null> {
  const row = await db.prepare(`SELECT id, provider, provider_subscription_id, provider_customer_id, account_id, order_id, plan_id, cadence, status, current_period_start, current_period_end, cancel_at_period_end, canceled_at, default_payment_method_status, last_invoice_id, created_at, updated_at
    FROM app_billing_subscriptions WHERE account_id = ? ORDER BY status IN ('canceled','expired'), updated_at DESC, id LIMIT 1`).bind(accountId).first<SubscriptionRow>()
  return mapSubscription(row)
}

export async function findBillingSubscription(db: D1DatabaseLike, provider: string, providerSubscriptionId: string): Promise<BillingSubscription | null> {
  const row = await db.prepare(`SELECT id, provider, provider_subscription_id, provider_customer_id, account_id, order_id, plan_id, cadence, status, current_period_start, current_period_end, cancel_at_period_end, canceled_at, default_payment_method_status, last_invoice_id, created_at, updated_at
    FROM app_billing_subscriptions WHERE provider = ? AND provider_subscription_id = ? LIMIT 1`).bind(provider, providerSubscriptionId).first<SubscriptionRow>()
  return mapSubscription(row)
}

export async function upsertBillingSubscription(db: D1DatabaseLike, input: SubscriptionInput): Promise<BillingSubscription> {
  const now = input.now ?? Date.now()
  const id = `sub_${input.provider}_${input.providerSubscriptionId}`.slice(0, 200)
  await db.prepare(`INSERT INTO app_billing_subscriptions
    (id, provider, provider_subscription_id, provider_customer_id, account_id, order_id, plan_id, cadence, status, current_period_start, current_period_end, cancel_at_period_end, canceled_at, default_payment_method_status, last_invoice_id, created_at, updated_at)
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
    WHERE ? <> 'past_due' OR NOT EXISTS (SELECT 1 FROM app_billing_cycles c
      WHERE c.provider = ? AND c.provider_invoice_id = ? AND c.state = 'paid')
    ON CONFLICT(provider, provider_subscription_id) DO UPDATE SET
      provider_customer_id = COALESCE(excluded.provider_customer_id, app_billing_subscriptions.provider_customer_id),
      order_id = COALESCE(excluded.order_id, app_billing_subscriptions.order_id),
      plan_id = excluded.plan_id,
      cadence = excluded.cadence,
      status = excluded.status,
      current_period_start = COALESCE(excluded.current_period_start, app_billing_subscriptions.current_period_start),
      current_period_end = COALESCE(excluded.current_period_end, app_billing_subscriptions.current_period_end),
      cancel_at_period_end = excluded.cancel_at_period_end,
      canceled_at = COALESCE(excluded.canceled_at, app_billing_subscriptions.canceled_at),
      default_payment_method_status = COALESCE(excluded.default_payment_method_status, app_billing_subscriptions.default_payment_method_status),
      last_invoice_id = COALESCE(excluded.last_invoice_id, app_billing_subscriptions.last_invoice_id),
      updated_at = excluded.updated_at
    WHERE ? = 0 AND account_id = excluded.account_id AND plan_id = excluded.plan_id AND cadence = excluded.cadence
      AND (order_id IS NULL OR excluded.order_id IS NULL OR order_id = excluded.order_id)
      AND (provider_customer_id IS NULL OR excluded.provider_customer_id IS NULL OR provider_customer_id = excluded.provider_customer_id)
      AND (excluded.status = 'canceled' OR (status NOT IN ('canceled', 'expired') AND updated_at <= excluded.updated_at))`).bind(
    id,
    input.provider,
    input.providerSubscriptionId,
    input.providerCustomerId ?? null,
    input.accountId,
    input.orderId ?? null,
    input.planId,
    input.cadence,
    input.status,
    input.currentPeriodStart ?? null,
    input.currentPeriodEnd ?? null,
    input.cancelAtPeriodEnd ? 1 : 0,
    input.canceledAt ?? null,
    input.defaultPaymentMethodStatus ?? null,
    input.lastInvoiceId ?? null,
    now,
    now,
    input.invoiceFailure ? 'past_due' : '', input.provider, input.lastInvoiceId ?? null,
    Number(Boolean(input.checkoutOnly)),
  ).run()
  const found = await findBillingSubscription(db, input.provider, input.providerSubscriptionId)
  if (!found) throw new Error('subscription_upsert_failed')
  if (found.accountId !== input.accountId || found.planId !== input.planId || found.cadence !== input.cadence ||
    (input.orderId && found.orderId !== input.orderId) || (input.providerCustomerId && found.providerCustomerId && found.providerCustomerId !== input.providerCustomerId)) throw new Error('subscription_identity_conflict')
  return found
}

async function readCycle(db: D1DatabaseLike, provider: string, invoiceId: string) {
  return db.prepare(`SELECT id, account_id, grant_key, refunded_at, provider_invoice_id, provider_subscription_id, credits, credits_granted, state FROM app_billing_cycles WHERE provider = ? AND provider_invoice_id = ? LIMIT 1`).bind(provider, invoiceId).first<{ id: string; account_id: string; grant_key: string | null; refunded_at: number | null; provider_invoice_id: string; provider_subscription_id: string; credits: number; credits_granted: number; state: 'paid' | 'failed' | 'pending' }>()
}

async function upsertCycle(db: D1DatabaseLike, input: CycleInput) {
  const now = input.now ?? Date.now()
  await db.prepare(`INSERT INTO app_billing_cycles
    (id, provider, provider_invoice_id, provider_subscription_id, account_id, order_id, plan_id, cadence, state, period_start, period_end, amount_cents, currency, credits, credits_granted, event_id, occurred_at, created_at, updated_at, grant_key, payment_intent_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(provider, provider_invoice_id) DO UPDATE SET
      state = excluded.state,
      period_start = COALESCE(excluded.period_start, app_billing_cycles.period_start),
      period_end = COALESCE(excluded.period_end, app_billing_cycles.period_end),
      amount_cents = COALESCE(excluded.amount_cents, app_billing_cycles.amount_cents),
      currency = COALESCE(excluded.currency, app_billing_cycles.currency),
      grant_key = COALESCE(grant_key, excluded.grant_key),
      payment_intent_id = COALESCE(payment_intent_id, excluded.payment_intent_id),
      event_id = excluded.event_id,
      occurred_at = excluded.occurred_at,
      updated_at = excluded.updated_at
    WHERE account_id = excluded.account_id AND provider_subscription_id = excluded.provider_subscription_id
      AND refunded_at IS NULL AND state <> 'paid'
      AND (excluded.state = 'paid' OR occurred_at <= excluded.occurred_at)`).bind(
    `cycle_${input.provider}_${input.providerInvoiceId}`.slice(0, 200), input.provider, input.providerInvoiceId, input.providerSubscriptionId, input.accountId,
    input.orderId ?? null, input.planId, input.cadence, input.state, input.periodStart ?? null, input.periodEnd ?? null,
    input.amountCents ?? null, input.currency ?? null, input.eventId, input.occurredAt, now, now, input.grantKey, input.paymentIntent,
  ).run()
  return readCycle(db, input.provider, input.providerInvoiceId)
}

export async function applySubscriptionWebhook(input: {
  commerceDb: D1DatabaseLike
  accountDb?: D1DatabaseLike
  event: CheckoutWebhookEvent
  now?: number
}): Promise<{ subscription: BillingSubscription | null; cycleGranted: boolean; replayed: boolean; revoked: boolean; reason?: string }> {
  if (!isSubscriptionEvent(input.event.eventType)) throw new Error('not_subscription_event')
  const { event, commerceDb, accountDb } = input
  const { provider, subscriptionId, invoiceId, eventType, occurredAt } = event
  if (!subscriptionId) throw new Error('subscription_id_required')
  const existing = await findBillingSubscription(commerceDb, provider, subscriptionId)
  const accountId = event.accountId ?? existing?.accountId
  const planId = event.planId ?? existing?.planId
  const cadence = event.cadence ?? existing?.cadence
  const orderId = event.orderId.startsWith('ord_') ? event.orderId : existing?.orderId
  if (!accountId || !planId || !cadence) throw new Error('subscription_identity_missing')
  const paid = eventType === 'subscription_invoice_paid'
  const failed = eventType === 'subscription_invoice_failed'
  const initial = event.payload.billingReason === 'subscription_create'
  const deleted = eventType === 'subscription_deleted'
  const skip = (reason: string) => ({ subscription: existing, cycleGranted: false, replayed: true, revoked: false, reason })
  if (existing && (accountId !== existing.accountId || planId !== existing.planId || cadence !== existing.cadence ||
    (orderId && existing.orderId && orderId !== existing.orderId) || (event.providerCustomerId && existing.providerCustomerId && event.providerCustomerId !== existing.providerCustomerId))) throw new Error('subscription_identity_conflict')
  if (!deleted && (existing?.status === 'canceled' || existing?.status === 'expired')) return skip('subscription_ended')
  if (provider === 'stripe' && (paid || failed) && !initial && event.payload.billingReason !== 'subscription_cycle') return skip('unsupported_invoice_reason')
  if (provider === 'stripe' || orderId) {
    if (!orderId) throw new Error('subscription_identity_missing')
    const order = await commerceDb.prepare('SELECT account_id, plan_id, cadence, provider, amount_cents, currency, state FROM app_checkout_orders WHERE id = ?')
      .bind(orderId).first<{ account_id: string; plan_id: string; cadence: string; provider: string; amount_cents: number; currency: string; state: string }>()
    if (!order || order.account_id !== accountId || order.plan_id !== planId || order.cadence !== cadence || (order.provider === 'stripe') !== (provider === 'stripe')) throw new Error('subscription_identity_conflict')
    if (provider === 'stripe' && !existing) {
      const other = await commerceDb.prepare("SELECT 1 FROM app_billing_subscriptions WHERE provider = 'stripe' AND order_id = ? AND provider_subscription_id <> ? LIMIT 1")
        .bind(orderId, subscriptionId).first()
      if (other) throw new Error('subscription_identity_conflict')
    }
    if (paid && initial && order.state === 'refunded') return skip('order_refunded')
    if (provider === 'stripe' && paid && (event.amountCents !== order.amount_cents || event.currency !== order.currency)) throw new Error('invoice_amount_mismatch')
  }
  const periodStart = event.periodStart ?? existing?.currentPeriodStart ?? null
  const periodEnd = event.periodEnd ?? existing?.currentPeriodEnd ?? null
  const cancel = event.cancelAtPeriodEnd ?? existing?.cancelAtPeriodEnd ?? false
  let cycle = null
  if (paid || failed) {
    if (!invoiceId) throw new Error('invoice_id_required')
    const grantKey = initial && orderId ? `billing-grant:${orderId}` : `billing-cycle:${provider}:${subscriptionId}:${invoiceId}`
    cycle = await upsertCycle(commerceDb, {
      provider, providerInvoiceId: invoiceId, providerSubscriptionId: subscriptionId, accountId, orderId, planId, cadence,
      state: paid ? 'paid' : 'failed', periodStart, periodEnd, amountCents: event.amountCents, currency: event.currency,
      grantKey: paid ? grantKey : null, paymentIntent: paid && typeof event.payload.paymentIntentId === 'string' ? event.payload.paymentIntentId : null,
      eventId: event.eventId, occurredAt, now: input.now,
    })
    if (!cycle || cycle.provider_subscription_id !== subscriptionId || cycle.account_id !== accountId) throw new Error('cycle_identity_conflict')
    if (cycle.refunded_at != null || (failed && cycle.state === 'paid') || cycle.credits_granted) return skip('invoice_already_settled')
    if (paid && cycle.grant_key !== grantKey) throw new Error('cycle_identity_conflict')
  }
  const status = deleted ? 'canceled' : failed ? 'past_due' : normalizeSubscriptionStatus(paid ? 'active' : event.subscriptionStatus ?? existing?.status, cancel, periodEnd, input.now)
  const subscription = await upsertBillingSubscription(commerceDb, {
    provider, providerSubscriptionId: subscriptionId, providerCustomerId: event.providerCustomerId ?? existing?.providerCustomerId,
    accountId, orderId, planId, cadence, status, currentPeriodStart: periodStart, currentPeriodEnd: periodEnd,
    cancelAtPeriodEnd: cancel, canceledAt: event.canceledAt ?? existing?.canceledAt ?? (deleted ? occurredAt : null),
    defaultPaymentMethodStatus: event.defaultPaymentMethodStatus ?? existing?.defaultPaymentMethodStatus,
    lastInvoiceId: invoiceId ?? existing?.lastInvoiceId, now: occurredAt, invoiceFailure: failed,
  })
  const result = { subscription, cycleGranted: false, replayed: false, revoked: false }
  if (deleted) {
    if (!accountDb) throw new Error('account_unavailable_for_subscription_revoke')
    const revoked = await revokeAccountEntitlementForSubscription(accountDb, { userId: accountId, subscriptionId, orderId: subscription.orderId, now: occurredAt, provider })
    return { ...result, revoked: revoked.revoked, replayed: revoked.replayed, reason: 'subscription_deleted' }
  }
  if (!paid || !cycle?.grant_key || subscription.status === 'canceled' || subscription.status === 'expired') return { ...result, reason: failed ? 'invoice_payment_failed' : 'subscription_updated' }
  if (!accountDb) throw new Error('account_unavailable_for_cycle_grant')
  const grant = await grantAccountEntitlementForBillingCycle(accountDb, { userId: accountId, planId, cadence, subscriptionId, idempotencyKey: cycle.grant_key, activeUntil: event.periodEnd, confirmed: event.periodEnd != null, now: occurredAt })
  await commerceDb.prepare('UPDATE app_billing_cycles SET credits = ?, credits_granted = 1, updated_at = ? WHERE id = ? AND refunded_at IS NULL').bind(grant.units, input.now ?? Date.now(), cycle.id).run()
  return { ...result, cycleGranted: grant.granted, replayed: grant.replayed, reason: 'invoice_paid' }
}
