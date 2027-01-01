export type WebhookEnvelope = {
  eventId: string
  eventType: string
  occurredAt: number
  payload: Record<string, unknown>
}

export function parseWebhookEnvelope(value: unknown): WebhookEnvelope | null {
  if (!value || typeof value !== 'object') return null
  const item = value as Record<string, unknown>
  if (typeof item.eventId !== 'string' || !item.eventId || item.eventId.length > 200) return null
  if (typeof item.eventType !== 'string' || !item.eventType || item.eventType.length > 120) return null
  if (!Number.isFinite(item.occurredAt) || Number(item.occurredAt) < 0) return null
  if (!item.payload || typeof item.payload !== 'object' || Array.isArray(item.payload)) return null
  return { eventId: item.eventId, eventType: item.eventType, occurredAt: Number(item.occurredAt), payload: item.payload as Record<string, unknown> }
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

export async function verifyWebhookSignature(body: string, signature: string | null, secret: string | undefined): Promise<boolean> {
  if (!secret || !signature) return false
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const digest = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body))
  return bytesToBase64(new Uint8Array(digest)) === signature.trim()
}
