import type { CheckoutOrderIntent } from './order-intent'
import type { PaymentEventKind } from './payment-state'
import { parseWebhookEnvelope, type WebhookEnvelope } from './webhook'

export type CheckoutWebhookEvent = WebhookEnvelope & {
  eventType: PaymentEventKind
  orderId: string
  providerRef: string | null
  accountId: string | null
  amountCents: number | null
  currency: string | null
  planId: string | null
  cadence: 'monthly' | 'annual' | null
}

const eventKinds: Record<string, PaymentEventKind> = {
  checkout_created: 'checkout_created',
  'checkout.created': 'checkout_created',
  payment_pending: 'payment_pending',
  'payment.pending': 'payment_pending',
  payment_succeeded: 'payment_succeeded',
  'payment.succeeded': 'payment_succeeded',
  payment_failed: 'payment_failed',
  'payment.failed': 'payment_failed',
  payment_refunded: 'payment_refunded',
  'payment.refunded': 'payment_refunded',
  checkout_canceled: 'checkout_canceled',
  'checkout.canceled': 'checkout_canceled',
}

function optionalString(payload: Record<string, unknown>, keys: string[], maxLength: number): string | null {
  const value = keys.map(key => payload[key]).find(item => item !== undefined && item !== null)
  return typeof value === 'string' && value.length > 0 && value.length <= maxLength ? value : null
}

function optionalAmount(payload: Record<string, unknown>): number | null {
  const centsValue = payload.amountCents ?? payload.amount_cents
  if (centsValue !== undefined && centsValue !== null && centsValue !== '') {
    const cents = typeof centsValue === 'number' ? centsValue : Number(centsValue)
    return Number.isSafeInteger(cents) && cents > 0 ? cents : null
  }
  const value = payload.amount
  if (value === undefined || value === null || value === '') return null
  const amount = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(amount) || amount <= 0) return null
  // Generic provider payloads often send major currency units as `amount`.
  const cents = Math.round(amount * 100)
  return Math.abs(amount * 100 - cents) < 0.001 && Number.isSafeInteger(cents) ? cents : null
}

export function parseCheckoutWebhook(value: unknown): CheckoutWebhookEvent | null {
  const envelope = parseWebhookEnvelope(value)
  if (!envelope) return null
  const eventType = eventKinds[envelope.eventType]
  if (!eventType) return null
  const orderId = optionalString(envelope.payload, ['orderId', 'order_id', 'paymentId', 'payment_id'], 200)
  if (!orderId) return null
  const providerRef = optionalString(envelope.payload, ['providerRef', 'provider_ref', 'transactionId', 'transaction_id'], 240)
  const accountId = optionalString(envelope.payload, ['accountId', 'account_id', 'userId', 'user_id'], 200)
  const currency = optionalString(envelope.payload, ['currency', 'currencyCode', 'currency_code'], 12)?.toUpperCase() ?? null
  const cadenceValue = optionalString(envelope.payload, ['cadence', 'billingCadence', 'billing_cadence'], 20)
  const cadence = cadenceValue === 'monthly' || cadenceValue === 'annual' ? cadenceValue : cadenceValue ? null : null
  const planId = optionalString(envelope.payload, ['planId', 'plan_id'], 80)
  const amountCents = optionalAmount(envelope.payload)
  if ((envelope.payload.amountCents !== undefined || envelope.payload.amount_cents !== undefined || envelope.payload.amount !== undefined) && amountCents === null) return null
  if (cadenceValue && cadence === null) return null
  return { ...envelope, eventType, orderId, providerRef, accountId, amountCents, currency, planId, cadence }
}

export type WebhookOrderValidation = { ok: true } | { ok: false; reason: string }

export function validateCheckoutWebhookOrder(event: CheckoutWebhookEvent, order: Pick<CheckoutOrderIntent, 'accountId' | 'planId' | 'cadence' | 'amountCents' | 'currency' | 'provider' | 'providerRef'>): WebhookOrderValidation {
  if (event.accountId && event.accountId !== order.accountId) return { ok: false, reason: 'account_mismatch' }
  if (event.planId && event.planId !== order.planId) return { ok: false, reason: 'plan_mismatch' }
  if (event.cadence && event.cadence !== order.cadence) return { ok: false, reason: 'cadence_mismatch' }
  if (event.amountCents !== null && event.amountCents !== order.amountCents) return { ok: false, reason: 'amount_mismatch' }
  if (event.currency && event.currency !== order.currency) return { ok: false, reason: 'currency_mismatch' }
  if (order.providerRef && event.providerRef && order.providerRef !== event.providerRef) return { ok: false, reason: 'provider_ref_mismatch' }
  if (event.providerRef === null && event.eventType === 'payment_succeeded' && order.providerRef === null) return { ok: false, reason: 'provider_ref_required' }
  return { ok: true }
}

export function webhookEventKey(event: Pick<CheckoutWebhookEvent, 'eventId'>): string {
  return `billing-webhook:${event.eventId}`
}
