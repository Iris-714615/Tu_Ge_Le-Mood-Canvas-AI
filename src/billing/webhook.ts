export type WebhookEnvelope = {
  eventId: string
  eventType: string
  occurredAt: number
  payload: Record<string, unknown>
}

const MAX_EVENT_ID_LENGTH = 200
const MAX_EVENT_TYPE_LENGTH = 120
const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000

function normalizeEpochMilliseconds(value: number): number {
  // Providers commonly send Unix seconds while the app stores milliseconds.
  return value > 0 && value < 100_000_000_000 ? value * 1000 : value
}

export function parseWebhookEnvelope(value: unknown): WebhookEnvelope | null {
  if (!value || typeof value !== 'object') return null
  const item = value as Record<string, unknown>
  if (typeof item.eventId !== 'string' || !item.eventId || item.eventId.length > MAX_EVENT_ID_LENGTH) return null
  if (typeof item.eventType !== 'string' || !item.eventType || item.eventType.length > MAX_EVENT_TYPE_LENGTH) return null
  if (!Number.isFinite(item.occurredAt) || Number(item.occurredAt) < 0) return null
  if (!item.payload || typeof item.payload !== 'object' || Array.isArray(item.payload)) return null
  return {
    eventId: item.eventId,
    eventType: item.eventType,
    occurredAt: normalizeEpochMilliseconds(Number(item.occurredAt)),
    payload: item.payload as Record<string, unknown>,
  }
}

export function validateWebhookTiming(occurredAt: number, now = Date.now(), maxFutureSkewMs = MAX_FUTURE_SKEW_MS): boolean {
  return Number.isFinite(occurredAt) && occurredAt <= now + maxFutureSkewMs
}

export function webhookDisposition(seenEventIds: Iterable<string>, eventId: string): 'apply' | 'replay' {
  for (const seen of seenEventIds) if (seen === eventId) return 'replay'
  return 'apply'
}

function bytesToBase64(bytes: Uint8Array) {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

function constantTimeEqual(left: string, right: string): boolean {
  const max = Math.max(left.length, right.length)
  let difference = left.length ^ right.length
  for (let index = 0; index < max; index++) {
    difference |= (left.charCodeAt(index) || 0) ^ (right.charCodeAt(index) || 0)
  }
  return difference === 0
}

export async function verifyWebhookSignature(body: string, signature: string | null, secret: string | undefined): Promise<boolean> {
  if (!secret || !signature) return false
  const normalizedSignature = signature.trim().replace(/^sha256=/i, '')
  if (!normalizedSignature) return false
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const digest = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body))
  return constantTimeEqual(bytesToBase64(new Uint8Array(digest)), normalizedSignature)
}
