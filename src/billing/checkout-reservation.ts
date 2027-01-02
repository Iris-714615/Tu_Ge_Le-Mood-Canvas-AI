import type { D1DatabaseLike } from '../kernel/runtime-config'
import type { CheckoutRequest } from './checkout'
import { createCheckoutOrderIntent, mapCheckoutOrderRow, type CheckoutOrderIntent, type CheckoutOrderRow } from './order-intent'
import { isSafeCheckoutUrl, type PaymentProviderName, type ProviderCheckoutSession } from './payment-provider'

// A checkout may be open on a second device with a different browser request ID.
// The eligibility predicate and the insert must run in one database statement.
const openOrder = `(state = 'pending' OR (state = 'created' AND (checkout_url_expires_at IS NULL OR checkout_url_expires_at > ?)))`
const entitlementInFlight = `SELECT 1 FROM app_billing_subscriptions WHERE account_id = ? AND status IN ('active','trialing','canceling','past_due')
  UNION ALL SELECT 1 FROM app_checkout_orders o WHERE o.account_id = ? AND o.state = 'paid'
  AND NOT EXISTS (SELECT 1 FROM app_billing_subscriptions s WHERE s.account_id = o.account_id AND s.order_id = o.id)`

export async function reserveCheckout(db: D1DatabaseLike, request: CheckoutRequest, provider: PaymentProviderName, now = Date.now()) {
  const proposed = createCheckoutOrderIntent({ ...request, provider, now })
  const account = request.accountId
  await db.prepare(`INSERT INTO app_checkout_orders
    (id, account_id, plan_id, cadence, amount_cents, currency, state, provider, idempotency_key, created_at, updated_at)
    SELECT ?, ?, ?, ?, ?, ?, 'created', ?, ?, ?, ?
    WHERE NOT EXISTS (${entitlementInFlight})
      AND NOT EXISTS (SELECT 1 FROM app_checkout_orders WHERE account_id = ? AND ${openOrder})
    ON CONFLICT(account_id, idempotency_key) DO NOTHING`)
    .bind(proposed.id, account, request.planId, request.cadence, request.amountCents, request.currency, provider, request.idempotencyKey, now, now, account, account, account, now).run()
  if (await db.prepare(entitlementInFlight).bind(account, account).first()) return { error: 'subscription_already_exists' } as const
  const row = await db.prepare(`SELECT * FROM app_checkout_orders WHERE account_id = ? AND (idempotency_key = ? OR ${openOrder})
    ORDER BY (idempotency_key = ?) DESC, created_at DESC LIMIT 1`).bind(account, request.idempotencyKey, now, request.idempotencyKey).first<CheckoutOrderRow>()
  const order = mapCheckoutOrderRow(row)
  if (!order || order.state === 'pending') return { error: 'checkout_in_progress' } as const
  if (order.state !== 'created' || (order.checkoutUrlExpiresAt !== null && order.checkoutUrlExpiresAt <= now)) return { error: 'checkout_closed' } as const
  if (order.provider !== provider) return { error: 'checkout_provider_changed' } as const
  if (order.planId !== request.planId || order.cadence !== request.cadence || order.amountCents !== request.amountCents) {
    return { error: order.idempotencyKey === request.idempotencyKey ? 'idempotency_conflict' : 'checkout_in_progress' } as const
  }
  // Uncertain remote outcomes must never create a second session after a long outage.
  if (!order.providerSessionId && now - order.createdAt >= 23 * 3600_000) return { error: 'checkout_review_required' } as const
  if (order.providerSessionId && !isSafeCheckoutUrl(order.checkoutUrl)) return { error: 'checkout_review_required' } as const
  return { order, replayed: order.id !== proposed.id } as const
}

export async function recordCheckoutSession(db: D1DatabaseLike, order: CheckoutOrderIntent, session: ProviderCheckoutSession, now = Date.now()) {
  // First successful response wins. A delayed failure or an earlier webhook must not be overwritten.
  await db.prepare(`UPDATE app_checkout_orders SET provider_session_id = ?, checkout_url = ?, checkout_url_expires_at = ?,
    provider_error_code = ?, session_created_at = ?, updated_at = ?
    WHERE id = ? AND account_id = ? AND provider = ? AND state = 'created' AND provider_session_id IS NULL`)
    .bind(session.providerSessionId, session.checkoutUrl, session.expiresAt ?? null, session.errorCode ?? null,
      session.state === 'created' ? now : null, now, order.id, order.accountId, order.provider).run()
  const current = mapCheckoutOrderRow(await db.prepare('SELECT * FROM app_checkout_orders WHERE id = ? AND account_id = ?')
    .bind(order.id, order.accountId).first<CheckoutOrderRow>())
  if (!current || current.state !== 'created' || (current.checkoutUrlExpiresAt !== null && current.checkoutUrlExpiresAt <= now)) return null
  return current
}
