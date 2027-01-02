import { applyPaymentEvent } from './payment-state'
import { settleInvoiceRefund } from './invoice-refund'
import { parseCheckoutWebhook, validateCheckoutWebhookOrder } from './order-webhook'
import { validateWebhookTiming, verifyWebhookSignature } from './webhook'
import { normalizeStripeCheckoutWebhook, verifyStripeWebhookSignature } from './stripe-webhook'
import { grantAccountEntitlementForOrder, revokeAccountEntitlementForOrder } from './entitlement-grant'
import { mapCheckoutOrderRow, type CheckoutOrderRow } from './order-intent'
import { applySubscriptionWebhook, isSubscriptionEvent, normalizeSubscriptionStatus, upsertBillingSubscription } from './subscription-lifecycle'
import type { D1DatabaseLike } from '../kernel/runtime-config'
import { json } from '../request'

type BillingEnv = {
  COMMERCE_DB?: D1DatabaseLike
  ACCOUNT_DB?: D1DatabaseLike
  COMMERCE_WEBHOOK_SECRET?: string
  STRIPE_WEBHOOK_SECRET?: string
}

export async function handleBillingWebhook(request: Request, env: BillingEnv) {
  const stripeSignature = request.headers.get('Stripe-Signature')
  const commerceSignature = request.headers.get('X-Commerce-Signature') ?? request.headers.get('X-Webhook-Signature')
  const webhookSecret = stripeSignature ? env.STRIPE_WEBHOOK_SECRET : env.COMMERCE_WEBHOOK_SECRET
  if (!env.COMMERCE_DB || !webhookSecret) return json({ error: 'billing_webhook_not_configured' }, 503)
  const rawBody = await request.text()
  if (rawBody.length > 256_000) return json({ error: 'webhook_payload_too_large' }, 413)
  if (stripeSignature) {
    const verification = await verifyStripeWebhookSignature(rawBody, stripeSignature, env.STRIPE_WEBHOOK_SECRET)
    if (!verification.ok) return json({ error: 'invalid_stripe_webhook_signature' }, 401)
  } else if (!await verifyWebhookSignature(rawBody, commerceSignature, env.COMMERCE_WEBHOOK_SECRET)) {
    return json({ error: 'invalid_webhook_signature' }, 401)
  }
  let parsedBody: unknown
  try { parsedBody = JSON.parse(rawBody) } catch { return json({ error: 'invalid_webhook_json' }, 400) }
  const stripeEnvelope = stripeSignature ? normalizeStripeCheckoutWebhook(parsedBody) : null
  if (stripeSignature && !stripeEnvelope) return json({ error: 'invalid_stripe_webhook_event' }, 400)
  const event = parseCheckoutWebhook(stripeEnvelope ?? parsedBody, stripeEnvelope ? 'stripe' : 'commerce')
  if (!event) return json({ error: 'invalid_webhook_event' }, 400)
  if (!validateWebhookTiming(event.occurredAt)) return json({ error: 'webhook_timestamp_in_future' }, 400)
  const seen = await env.COMMERCE_DB.prepare('SELECT event_id FROM app_billing_events WHERE event_id = ? LIMIT 1').bind(event.eventId).first<{ event_id?: string }>()
  if (seen) return json({ accepted: true, replayed: true, eventId: event.eventId })
  const commerce = env.COMMERCE_DB
  const recordEvent = async (target: string | null) => {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rawBody))
    const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
    await commerce.prepare(`INSERT OR IGNORE INTO app_billing_events (event_id, payment_id, kind, occurred_at, received_at, payload_hash)
      VALUES (?, ?, ?, ?, ?, ?)`).bind(event.eventId, target, event.eventType, event.occurredAt, Date.now(), hash).run()
  }
  if (stripeEnvelope && event.eventType === 'payment_refunded') {
    try {
      const refund = await settleInvoiceRefund(env.COMMERCE_DB, env.ACCOUNT_DB, event)
      if (refund) {
        await recordEvent(refund.id)
        return json({ accepted: true, eventId: event.eventId, reason: refund.reason })
      }
      return json({ error: 'refund_invoice_pending' }, 503)
    } catch { return json({ error: 'refund_reconciliation_pending' }, 503) }
  }
  if (isSubscriptionEvent(event.eventType)) {
    if (!event.subscriptionId) return json({ error: 'subscription_id_required' }, 400)
    try {
      const result = await applySubscriptionWebhook({ commerceDb: env.COMMERCE_DB, accountDb: env.ACCOUNT_DB, event })
      await recordEvent(result.subscription?.id ?? event.subscriptionId)
      return json({ accepted: true, replayed: result.replayed, eventId: event.eventId, subscriptionId: event.subscriptionId, state: result.subscription?.status ?? null, cycleGranted: result.cycleGranted, revoked: result.revoked, reason: result.reason ?? null })
    } catch (error) {
      const code = error instanceof Error ? error.message : ''
      if (code === 'account_unavailable_for_cycle_grant' || code === 'account_unavailable_for_subscription_revoke') return json({ error: code }, 503)
      if (code === 'subscription_identity_missing' || code === 'subscription_id_required' || code === 'invoice_id_required') return json({ error: code }, 400)
      return json({ error: 'subscription_webhook_pending' }, 503)
    }
  }
  const row = await env.COMMERCE_DB.prepare(`SELECT id, account_id, plan_id, cadence, amount_cents, currency, state, provider, provider_ref, provider_session_id, checkout_url, checkout_url_expires_at, provider_error_code, session_created_at, idempotency_key, created_at, updated_at, provider_occurred_at
    FROM app_checkout_orders WHERE id = ? OR (? IS NOT NULL AND provider_ref = ?) LIMIT 1`).bind(event.orderId, event.providerRef, event.providerRef).first<CheckoutOrderRow & { provider_occurred_at: number | null }>()
  const order = mapCheckoutOrderRow(row)
  if (!order) return json({ error: 'order_not_found' }, 404)
  if (event.orderId.startsWith('ord_') && order.id !== event.orderId) return json({ error: 'order_identity_conflict' }, 409)
  if (Boolean(stripeEnvelope) !== (order.provider === 'stripe')) return json({ error: 'webhook_provider_mismatch' }, 409)
  if (stripeEnvelope && event.eventType === 'payment_succeeded' &&
    (event.payload.paymentConfirmed !== true || event.amountCents !== order.amountCents || event.currency !== order.currency || !event.subscriptionId ||
      (order.providerSessionId && order.providerSessionId !== event.providerRef))) return json({ error: 'checkout_identity_conflict' }, 409)
  if (stripeEnvelope && event.subscriptionId) {
    const conflict = await commerce.prepare(`SELECT 1 FROM app_billing_subscriptions WHERE provider = 'stripe'
      AND ((order_id = ? AND provider_subscription_id <> ?) OR (provider_subscription_id = ? AND (order_id IS NOT ? OR account_id <> ?))) LIMIT 1`)
      .bind(order.id, event.subscriptionId, event.subscriptionId, order.id, order.accountId).first()
    if (conflict) return json({ error: 'subscription_identity_conflict' }, 409)
  }
  const validation = validateCheckoutWebhookOrder(event, order)
  if (!validation.ok) return json({ error: 'webhook_order_mismatch', reason: validation.reason }, 409)
  const payment = {
    id: order.id,
    accountId: order.accountId,
    state: order.state,
    amountCents: order.amountCents,
    currency: order.currency,
    provider: order.provider,
    providerRef: order.providerRef,
    occurredAt: row?.provider_occurred_at ?? Math.floor(order.createdAt / 1000) * 1000,
    updatedAt: order.updatedAt,
  }
  const transition = applyPaymentEvent(payment, { id: event.eventId, paymentId: order.id, kind: event.eventType, occurredAt: event.occurredAt, providerRef: event.providerRef }, Date.now())
  if (transition.applied) {
    const applied = await env.COMMERCE_DB.prepare(`UPDATE app_checkout_orders SET state = ?, provider_ref = ?, updated_at = ?, provider_occurred_at = ? WHERE id = ? AND state = ? AND updated_at = ? AND provider_occurred_at IS ?`)
      .bind(transition.record.state, transition.record.providerRef, transition.record.updatedAt, event.occurredAt, order.id, order.state, order.updatedAt, row?.provider_occurred_at ?? null).run() as { meta?: { changes?: number } }
    if (!applied.meta?.changes) return json({ error: 'checkout_update_pending' }, 503)
  }
  const shouldGrant = event.eventType === 'payment_succeeded' && (transition.applied ? transition.record.state === 'paid' : order.state === 'paid')
  if (shouldGrant) {
    if (!env.ACCOUNT_DB) return json({ error: 'account_unavailable_for_grant' }, 503)
    try {
      if (event.subscriptionId) {
        const saved = await upsertBillingSubscription(env.COMMERCE_DB, {
          provider: event.provider,
          providerSubscriptionId: event.subscriptionId,
          providerCustomerId: event.providerCustomerId,
          accountId: order.accountId,
          orderId: order.id,
          planId: order.planId,
          cadence: order.cadence,
          status: normalizeSubscriptionStatus(event.subscriptionStatus ?? 'active', event.cancelAtPeriodEnd ?? false, event.periodEnd, event.occurredAt),
          currentPeriodStart: event.periodStart,
          currentPeriodEnd: event.periodEnd,
          cancelAtPeriodEnd: event.cancelAtPeriodEnd ?? false,
          canceledAt: event.canceledAt,
          defaultPaymentMethodStatus: event.defaultPaymentMethodStatus,
          now: event.occurredAt,
          checkoutOnly: true,
        })
        if (saved.status === 'canceled' || saved.status === 'expired') {
          await recordEvent(order.id)
          return json({ accepted: true, reason: 'subscription_ended' })
        }
      }
      await grantAccountEntitlementForOrder(env.ACCOUNT_DB, { userId: order.accountId, orderId: order.id, planId: order.planId, cadence: order.cadence, subscriptionId: event.subscriptionId, now: event.occurredAt })
    } catch {
      return json({ error: 'entitlement_grant_pending', orderId: order.id }, 503)
    }
  }
  const shouldRevoke = event.eventType === 'payment_refunded' && (transition.applied ? transition.record.state === 'refunded' : order.state === 'refunded')
  if (shouldRevoke) {
    if (!env.ACCOUNT_DB) return json({ error: 'account_unavailable_for_refund' }, 503)
    try {
      await revokeAccountEntitlementForOrder(env.ACCOUNT_DB, { userId: order.accountId, orderId: order.id, now: event.occurredAt })
    } catch {
      return json({ error: 'entitlement_revoke_pending', orderId: order.id }, 503)
    }
  }
  await recordEvent(order.id)
  return json({ accepted: true, replayed: false, eventId: event.eventId, orderId: order.id, state: transition.record.state, applied: transition.applied, reason: transition.reason ?? null })
}
