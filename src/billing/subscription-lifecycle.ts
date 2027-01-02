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
  credits: number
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
  if (cancelAtPeriodEnd && currentPeriodEnd != null && currentPeriodEnd > now) return 'canceling'
  if (cancelAtPeriodEnd) return 'expired'
  if (value === 'trialing' || value === 'active' || value === 'past_due' || value === 'canceling') return value
  return 'active'
}

export async function readBillingSubscription(db: D1DatabaseLike, accountId: string): Promise<BillingSubscription | null> {
  const row = await db.prepare(`SELECT id, provider, provider_subscription_id, provider_customer_id, account_id, order_id, plan_id, cadence, status, current_period_start, current_period_end, cancel_at_period_end, canceled_at, default_payment_method_status, last_invoice_id, created_at, updated_at
    FROM app_billing_subscriptions WHERE account_id = ? ORDER BY updated_at DESC LIMIT 1`).bind(accountId).first<SubscriptionRow>()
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
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(provider, provider_subscription_id) DO UPDATE SET
      provider_customer_id = COALESCE(excluded.provider_customer_id, app_billing_subscriptions.provider_customer_id),
      account_id = excluded.account_id,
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
      updated_at = excluded.updated_at`).bind(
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
  ).run()
  const found = await findBillingSubscription(db, input.provider, input.providerSubscriptionId)
  if (!found) throw new Error('subscription_upsert_failed')
  return found
}

async function readCycle(db: D1DatabaseLike, provider: string, invoiceId: string) {
  return db.prepare(`SELECT id, provider_invoice_id, provider_subscription_id, credits, credits_granted, state FROM app_billing_cycles WHERE provider = ? AND provider_invoice_id = ? LIMIT 1`).bind(provider, invoiceId).first<{ id: string; provider_invoice_id: string; provider_subscription_id: string; credits: number; credits_granted: number; state: 'paid' | 'failed' | 'pending' }>()
}

async function upsertCycle(db: D1DatabaseLike, input: CycleInput) {
  const now = input.now ?? Date.now()
  await db.prepare(`INSERT INTO app_billing_cycles
    (id, provider, provider_invoice_id, provider_subscription_id, account_id, order_id, plan_id, cadence, state, period_start, period_end, amount_cents, currency, credits, credits_granted, event_id, occurred_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)
    ON CONFLICT(provider, provider_invoice_id) DO UPDATE SET
      state = excluded.state,
      period_start = COALESCE(excluded.period_start, app_billing_cycles.period_start),
      period_end = COALESCE(excluded.period_end, app_billing_cycles.period_end),
      amount_cents = COALESCE(excluded.amount_cents, app_billing_cycles.amount_cents),
      currency = COALESCE(excluded.currency, app_billing_cycles.currency),
      credits = excluded.credits,
      event_id = excluded.event_id,
      occurred_at = excluded.occurred_at,
      updated_at = excluded.updated_at`).bind(
    `cycle_${input.provider}_${input.providerInvoiceId}`.slice(0, 200), input.provider, input.providerInvoiceId, input.providerSubscriptionId, input.accountId,
    input.orderId ?? null, input.planId, input.cadence, input.state, input.periodStart ?? null, input.periodEnd ?? null,
    input.amountCents ?? null, input.currency ?? null, input.credits, input.eventId, input.occurredAt, now, now,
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
  const payload = input.event.payload
  const subscriptionId = input.event.subscriptionId
  if (!subscriptionId) throw new Error('subscription_id_required')
  const existing = await findBillingSubscription(input.commerceDb, input.event.provider, subscriptionId)
  const accountId = input.event.accountId ?? existing?.accountId
  const planId = input.event.planId ?? existing?.planId
  const cadence = input.event.cadence ?? existing?.cadence
  if (!accountId || !planId || !cadence) throw new Error('subscription_identity_missing')
  const periodStart = input.event.periodStart ?? existing?.currentPeriodStart ?? null
  const periodEnd = input.event.periodEnd ?? existing?.currentPeriodEnd ?? null
  const status = normalizeSubscriptionStatus(input.event.subscriptionStatus ?? existing?.status, input.event.cancelAtPeriodEnd ?? existing?.cancelAtPeriodEnd ?? false, periodEnd, input.now)
  const subscription = await upsertBillingSubscription(input.commerceDb, {
    provider: input.event.provider,
    providerSubscriptionId: subscriptionId,
    providerCustomerId: input.event.providerCustomerId ?? existing?.providerCustomerId,
    accountId,
    orderId: input.event.orderId?.startsWith('ord_') ? input.event.orderId : existing?.orderId,
    planId,
    cadence,
    status: input.event.eventType === 'subscription_deleted' ? 'canceled' : status,
    currentPeriodStart: periodStart,
    currentPeriodEnd: periodEnd,
    cancelAtPeriodEnd: input.event.cancelAtPeriodEnd ?? existing?.cancelAtPeriodEnd ?? false,
    canceledAt: input.event.canceledAt ?? existing?.canceledAt ?? (input.event.eventType === 'subscription_deleted' ? input.event.occurredAt : null),
    defaultPaymentMethodStatus: input.event.defaultPaymentMethodStatus ?? existing?.defaultPaymentMethodStatus,
    lastInvoiceId: input.event.invoiceId ?? existing?.lastInvoiceId,
    now: input.now,
  })
  if (input.event.eventType === 'subscription_deleted') {
    if (!input.accountDb) throw new Error('account_unavailable_for_subscription_revoke')
    const revoked = await revokeAccountEntitlementForSubscription(input.accountDb, { userId: accountId, subscriptionId, orderId: subscription.orderId, now: input.event.occurredAt })
    return { subscription, cycleGranted: false, replayed: false, revoked: revoked.revoked, reason: 'subscription_deleted' }
  }
  if (input.event.eventType === 'subscription_invoice_failed') {
    if (!input.event.invoiceId) throw new Error('invoice_id_required')
    await upsertCycle(input.commerceDb, { provider: input.event.provider, providerInvoiceId: input.event.invoiceId, providerSubscriptionId: subscriptionId, accountId, orderId: subscription.orderId, planId, cadence, state: 'failed', periodStart, periodEnd, amountCents: input.event.amountCents, currency: input.event.currency, credits: 0, eventId: input.event.eventId, occurredAt: input.event.occurredAt, now: input.now })
    return { subscription, cycleGranted: false, replayed: false, revoked: false, reason: 'invoice_payment_failed' }
  }
  if (input.event.eventType === 'subscription_updated') return { subscription, cycleGranted: false, replayed: false, revoked: false, reason: 'subscription_updated' }
  if (!input.event.invoiceId) throw new Error('invoice_id_required')
  const cycle = await upsertCycle(input.commerceDb, { provider: input.event.provider, providerInvoiceId: input.event.invoiceId, providerSubscriptionId: subscriptionId, accountId, orderId: subscription.orderId, planId, cadence, state: 'paid', periodStart, periodEnd, amountCents: input.event.amountCents, currency: input.event.currency, credits: Number(payload.credits ?? 0) || 0, eventId: input.event.eventId, occurredAt: input.event.occurredAt, now: input.now })
  if (!cycle || Number(cycle.credits_granted) === 1) return { subscription, cycleGranted: false, replayed: true, revoked: false, reason: 'invoice_already_granted' }
  if (!input.accountDb) throw new Error('account_unavailable_for_cycle_grant')
  const grant = await grantAccountEntitlementForBillingCycle(input.accountDb, { userId: accountId, planId, idempotencyKey: `billing-cycle:${input.event.provider}:${subscriptionId}:${input.event.invoiceId}`, activeUntil: periodEnd, now: input.event.occurredAt })
  await input.commerceDb.prepare('UPDATE app_billing_cycles SET credits = ?, credits_granted = 1, updated_at = ? WHERE provider = ? AND provider_invoice_id = ?').bind(grant.units, input.now ?? Date.now(), input.event.provider, input.event.invoiceId).run()
  return { subscription, cycleGranted: grant.granted, replayed: grant.replayed, revoked: false, reason: 'invoice_paid' }
}
