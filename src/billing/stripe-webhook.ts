import { creditsForPeriod, planById } from '../account-entitlements'
import type { WebhookEnvelope } from './webhook'

const DEFAULT_TOLERANCE_MS = 5 * 60 * 1000
const MAX_SIGNATURE_LENGTH = 200
const MAX_EVENT_ID_LENGTH = 200
const MAX_EVENT_TYPE_LENGTH = 120

export type StripeSignatureVerification =
  | { ok: true; timestamp: number }
  | { ok: false; reason: 'missing_header' | 'missing_timestamp' | 'missing_signature' | 'invalid_timestamp' | 'expired' | 'invalid_signature' }

export type StripeCheckoutWebhookEnvelope = WebhookEnvelope & { provider: 'stripe' }

function constantTimeEqual(left: string, right: string): boolean {
  const max = Math.max(left.length, right.length)
  let difference = left.length ^ right.length
  for (let index = 0; index < max; index++) difference |= (left.charCodeAt(index) || 0) ^ (right.charCodeAt(index) || 0)
  return difference === 0
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = ''
  for (const byte of bytes) hex += byte.toString(16).padStart(2, '0')
  return hex
}

function parseSignatureHeader(header: string | null): { timestamp: number | null; signatures: string[] } {
  if (!header || header.length > 4_000) return { timestamp: null, signatures: [] }
  let timestamp: number | null = null
  const signatures: string[] = []
  for (const part of header.split(',')) {
    const separator = part.indexOf('=')
    if (separator <= 0) continue
    const key = part.slice(0, separator).trim()
    const value = part.slice(separator + 1).trim()
    if (key === 't' && /^\d{1,20}$/.test(value)) timestamp = Number(value)
    if (key === 'v1' && /^[a-f0-9]{64}$/i.test(value) && value.length <= MAX_SIGNATURE_LENGTH) signatures.push(value.toLowerCase())
  }
  return { timestamp, signatures }
}

export async function verifyStripeWebhookSignature(body: string, header: string | null, secret: string | undefined, now = Date.now(), toleranceMs = DEFAULT_TOLERANCE_MS): Promise<StripeSignatureVerification> {
  if (!secret || !header) return { ok: false, reason: 'missing_header' }
  const parsed = parseSignatureHeader(header)
  if (parsed.timestamp === null) return { ok: false, reason: 'missing_timestamp' }
  if (parsed.signatures.length === 0) return { ok: false, reason: 'missing_signature' }
  const timestampMs = parsed.timestamp * 1000
  if (!Number.isFinite(timestampMs)) return { ok: false, reason: 'invalid_timestamp' }
  if (Math.abs(now - timestampMs) > Math.max(0, toleranceMs)) return { ok: false, reason: 'expired' }
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const digest = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${parsed.timestamp}.${body}`))
  const expected = bytesToHex(new Uint8Array(digest))
  if (!parsed.signatures.some(signature => constantTimeEqual(expected, signature))) return { ok: false, reason: 'invalid_signature' }
  return { ok: true, timestamp: timestampMs }
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null
}

function stringValue(value: unknown, maxLength: number): string | null {
  return typeof value === 'string' && value.length > 0 && value.length <= maxLength ? value : null
}

function metadataValue(metadata: Record<string, unknown>, keys: string[], maxLength: number): string | null {
  for (const key of keys) {
    const value = stringValue(metadata[key], maxLength)
    if (value) return value
  }
  return null
}

function integerValue(value: unknown): number | null {
  const number = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN
  return Number.isSafeInteger(number) && number > 0 ? number : null
}

function epochMs(value: unknown): number | null {
  const number = integerValue(value)
  return number === null ? null : number < 10_000_000_000 ? number * 1000 : number
}

const stripeEventKinds: Record<string, string> = {
  'checkout.session.completed': 'payment_succeeded',
  'checkout.session.async_payment_succeeded': 'payment_succeeded',
  'checkout.session.async_payment_failed': 'payment_failed',
  'checkout.session.expired': 'checkout_canceled',
  'charge.refunded': 'payment_refunded',
  'invoice.paid': 'subscription_invoice_paid',
  'invoice.payment_failed': 'subscription_invoice_failed',
  'customer.subscription.updated': 'subscription_updated',
  'customer.subscription.deleted': 'subscription_deleted',
}

function mergedMetadata(object: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {}
  for (const candidate of [record(object.metadata), record(record(object.subscription_details)?.metadata), record(record(record(object.parent)?.subscription_details)?.metadata)]) {
    if (candidate) Object.assign(result, candidate)
  }
  const lines = record(object.lines)
  const data = Array.isArray(lines?.data) ? lines.data : []
  const firstLine = record(data[0])
  const lineMetadata = record(firstLine?.metadata)
  if (lineMetadata) Object.assign(result, lineMetadata)
  return result
}

function firstLinePeriod(object: Record<string, unknown>, key: 'start' | 'end'): number | null {
  const lines = record(object.lines)
  const data = Array.isArray(lines?.data) ? lines.data : []
  const firstLine = record(data[0])
  const period = record(firstLine?.period)
  return epochMs(period?.[key])
}

export function normalizeStripeCheckoutWebhook(value: unknown): StripeCheckoutWebhookEnvelope | null {
  const event = record(value)
  if (!event) return null
  const eventId = stringValue(event.id, MAX_EVENT_ID_LENGTH)
  const eventType = stringValue(event.type, MAX_EVENT_TYPE_LENGTH)
  const created = integerValue(event.created)
  const data = record(event.data)
  const object = record(data?.object)
  if (!eventId || !eventType || !created || !object) return null
  const mappedType = stripeEventKinds[eventType]
  if (!mappedType) return null
  const metadata = mergedMetadata(object)
  const isCheckoutSession = object.object === 'checkout.session'
  const isRefundedCharge = object.object === 'charge' && eventType === 'charge.refunded'
  const isInvoice = object.object === 'invoice' && (eventType === 'invoice.paid' || eventType === 'invoice.payment_failed')
  const isSubscription = object.object === 'subscription' && (eventType === 'customer.subscription.updated' || eventType === 'customer.subscription.deleted')
  if (!isCheckoutSession && !isRefundedCharge && !isInvoice && !isSubscription) return null
  const parentSubscription = record(record(object.parent)?.subscription_details)?.subscription
  const subscriptionRef = record(object.subscription ?? parentSubscription)
  const subscriptionId = stringValue(object.subscription ?? parentSubscription, 240) ?? stringValue(subscriptionRef?.id, 240) ?? (isSubscription ? stringValue(object.id, 240) : null)
  const invoiceId = isInvoice ? stringValue(object.id, 240) : isRefundedCharge ? stringValue(object.invoice, 240) : null
  const orderId = stringValue(object.client_reference_id, 200) ?? metadataValue(metadata, ['order_id', 'orderId'], 200) ?? subscriptionId ?? invoiceId ?? stringValue(object.id, 240)
  if (!orderId) return null
  const providerRef = stringValue(object.payment_intent, 240) ?? stringValue(object.id, 240)
  const accountId = metadataValue(metadata, ['account_id', 'accountId', 'user_id', 'userId'], 200)
  const planId = metadataValue(metadata, ['plan_id', 'planId'], 80)
  const cadence = metadataValue(metadata, ['cadence', 'billing_cadence', 'billingCadence'], 20)
  const originalChargeAmount = isRefundedCharge ? integerValue(object.amount) : null
  const refundedChargeAmount = isRefundedCharge ? integerValue(object.amount_refunded) : null
  if (isRefundedCharge && (!originalChargeAmount || !refundedChargeAmount || refundedChargeAmount > originalChargeAmount)) return null
  const isPartialRefund = Boolean(isRefundedCharge && originalChargeAmount !== null && refundedChargeAmount !== null && refundedChargeAmount < originalChargeAmount)
  const amountTotal = integerValue(object.amount_total) ?? integerValue(object.amount_paid) ?? (eventType === 'invoice.paid' ? null : integerValue(object.amount_due)) ?? originalChargeAmount
  const currency = stringValue(object.currency, 12)?.toUpperCase() ?? null
  const items = record(object.items)?.data
  const item = Array.isArray(items) ? record(items[0]) : null
  const periodStart = firstLinePeriod(object, 'start') ?? epochMs(object.current_period_start ?? item?.current_period_start) ?? epochMs(object.period_start)
  const periodEnd = firstLinePeriod(object, 'end') ?? epochMs(object.current_period_end ?? item?.current_period_end) ?? epochMs(object.period_end)
  const payload: Record<string, unknown> = { orderId, providerRef }
  if (isCheckoutSession && object.payment_status === 'paid') payload.paymentConfirmed = true
  if (accountId) payload.accountId = accountId
  if (planId) payload.planId = planId
  if (cadence) payload.cadence = cadence
  if (amountTotal !== null) payload.amountCents = amountTotal
  if (currency) payload.currency = currency
  if (subscriptionId) payload.subscriptionId = subscriptionId
  if (invoiceId) payload.invoiceId = invoiceId
  const customerRef = record(object.customer)
  const customerId = stringValue(object.customer, 240) ?? stringValue(customerRef?.id, 240)
  if (customerId) payload.providerCustomerId = customerId
  if (periodStart !== null) payload.periodStart = periodStart
  if (periodEnd !== null) payload.periodEnd = periodEnd
  if (typeof object.cancel_at_period_end === 'boolean') payload.cancelAtPeriodEnd = object.cancel_at_period_end
  if (object.canceled_at !== undefined && epochMs(object.canceled_at) !== null) payload.canceledAt = epochMs(object.canceled_at)
  const status = stringValue(object.status, 40)
  if (isSubscription && status) payload.subscriptionStatus = status
  if (isInvoice) {
    payload.billingReason = stringValue(object.billing_reason, 60)
    const payments = record(object.payments)?.data
    const payment = Array.isArray(payments) && payments.length === 1 ? record(record(payments[0])?.payment) : null
    const intent = object.payment_intent ?? payment?.payment_intent
    payload.paymentIntentId = stringValue(intent, 240) ?? stringValue(record(intent)?.id, 240)
  }
  const paymentMethod = record(object.default_payment_method)
  if (paymentMethod) payload.defaultPaymentMethodStatus = stringValue(paymentMethod.type, 80) ?? 'attached'
  if (isPartialRefund) {
    payload.partialRefund = true
    payload.refundAmountCents = refundedChargeAmount
  }
  if (mappedType.startsWith('subscription_')) {
    const plan = planById(planId ?? '')
    if (plan.id !== 'free' && plan.id === planId) payload.credits = creditsForPeriod(plan, cadence === 'annual' ? 'annual' : 'monthly')
  }
  const normalizedEventType = isCheckoutSession && eventType === 'checkout.session.completed' && object.payment_status === 'unpaid' ? 'payment_pending' : mappedType
  return { eventId, eventType: normalizedEventType, occurredAt: created * 1000, payload, provider: 'stripe' }
}
