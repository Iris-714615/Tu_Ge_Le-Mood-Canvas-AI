import type { D1DatabaseLike } from '../kernel/runtime-config'
import { revokeAccountEntitlementForCycle } from './entitlement-grant'
import type { CheckoutWebhookEvent } from './order-webhook'

// A subscription charge need not carry Checkout metadata. Never infer its
// invoice from a customer, price or the most recent order.
export async function settleInvoiceRefund(commerce: D1DatabaseLike, account: D1DatabaseLike | undefined, event: CheckoutWebhookEvent) {
  if (event.provider !== 'stripe' || event.eventType !== 'payment_refunded') return null
  const cycle = await commerce.prepare(`SELECT id, account_id, order_id, provider_subscription_id, provider_invoice_id, payment_intent_id,
    grant_key, amount_cents, currency FROM app_billing_cycles WHERE provider = 'stripe'
    AND (provider_invoice_id = ? OR payment_intent_id = ?) LIMIT 1`).bind(event.invoiceId, event.providerRef)
    .first<{ id: string; account_id: string; order_id: string; provider_subscription_id: string; provider_invoice_id: string;
      payment_intent_id: string | null; grant_key: string | null; amount_cents: number; currency: string }>()
  if (!cycle) return null
  if (!cycle.grant_key || (event.invoiceId && event.invoiceId !== cycle.provider_invoice_id) ||
    (cycle.payment_intent_id && event.providerRef?.startsWith('pi_') && event.providerRef !== cycle.payment_intent_id) ||
    (event.accountId && event.accountId !== cycle.account_id) || (event.orderId.startsWith('ord_') && event.orderId !== cycle.order_id) ||
    event.amountCents !== cycle.amount_cents || event.currency !== cycle.currency) throw new Error('refund_identity_conflict')
  if (event.payload.partialRefund === true) return { id: cycle.id, reason: 'partial_refund_recorded' }
  if (!account) throw new Error('account_unavailable_for_refund')
  await revokeAccountEntitlementForCycle(account, { userId: cycle.account_id, grantKey: cycle.grant_key, subscriptionId: cycle.provider_subscription_id, now: event.occurredAt })
  const statements = [commerce.prepare('UPDATE app_billing_cycles SET refunded_at = COALESCE(refunded_at, ?), updated_at = ? WHERE id = ?')
    .bind(event.occurredAt, Date.now(), cycle.id)]
  if (cycle.grant_key === `billing-grant:${cycle.order_id}`) {
    statements.push(commerce.prepare("UPDATE app_checkout_orders SET state = 'refunded', updated_at = ? WHERE id = ? AND account_id = ? AND provider = 'stripe'")
      .bind(Date.now(), cycle.order_id, cycle.account_id))
  }
  await commerce.batch(statements)
  return { id: cycle.id, reason: 'invoice_refunded' }
}
