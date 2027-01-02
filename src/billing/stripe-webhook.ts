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
  for (let index = 0; index < max; index++) {
    difference |= (left.charCodeAt(index) || 0) ^ (right.charCodeAt(index) || 0)
  }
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

export async function verifyStripeWebhookSignature(
  body: string,
  header: string | null,
  secret: string | undefined,
  now = Date.now(),
  toleranceMs = DEFAULT_TOLERANCE_MS,
): Promise<StripeSignatureVerification> {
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

const stripeEventKinds: Record<string, string> = {
  'checkout.session.completed': 'payment_succeeded',
  'checkout.session.async_payment_succeeded': 'payment_succeeded',
  'checkout.session.async_payment_failed': 'payment_failed',
  'checkout.session.expired': 'checkout_canceled',
  'charge.refunded': 'payment_refunded',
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
  const metadata = record(object.metadata) ?? {}
  const isCheckoutSession = object.object === 'checkout.session'
  const isRefundedCharge = object.object === 'charge' && eventType === 'charge.refunded'
  if (!isCheckoutSession && !isRefundedCharge) return null
  const orderId = stringValue(object.client_reference_id, 200) ?? metadataValue(metadata, ['order_id', 'orderId'], 200)
  if (!orderId) return null
  const providerRef = stringValue(object.payment_intent, 240) ?? stringValue(object.id, 240)
  const accountId = metadataValue(metadata, ['account_id', 'accountId', 'user_id', 'userId'], 200)
  const planId = metadataValue(metadata, ['plan_id', 'planId'], 80)
  const cadence = metadataValue(metadata, ['cadence', 'billing_cadence', 'billingCadence'], 20)
  const originalChargeAmount = isRefundedCharge ? integerValue(object.amount) : null
  const refundedChargeAmount = isRefundedCharge ? integerValue(object.amount_refunded) : null
  const isPartialRefund = Boolean(isRefundedCharge && object.refunded !== true && originalChargeAmount !== null && refundedChargeAmount !== null && refundedChargeAmount < originalChargeAmount)
  const amountTotal = integerValue(object.amount_total) ?? originalChargeAmount
  const currency = stringValue(object.currency, 12)?.toUpperCase() ?? null
  const payload: Record<string, unknown> = { orderId, providerRef }
  if (accountId) payload.accountId = accountId
  if (planId) payload.planId = planId
  if (cadence) payload.cadence = cadence
  if (amountTotal !== null) payload.amountCents = amountTotal
  if (currency) payload.currency = currency
  if (isPartialRefund) {
    payload.partialRefund = true
    payload.refundAmountCents = refundedChargeAmount
  }
  const normalizedEventType = isCheckoutSession && eventType === 'checkout.session.completed' && object.payment_status === 'unpaid' ? 'payment_pending' : mappedType
  return {
    eventId,
    eventType: normalizedEventType,
    occurredAt: created * 1000,
    payload,
    provider: 'stripe',
  }
}
