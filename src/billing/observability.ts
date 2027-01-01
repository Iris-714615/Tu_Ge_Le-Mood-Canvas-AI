export const PRODUCT_EVENT_NAMES = [
  'trial_started',
  'reading_started',
  'reading_completed',
  'reading_clarified',
  'checkout_started',
  'checkout_blocked',
  'subscription_activated',
  'subscription_canceled',
  'refund_requested',
  'reading_quality_feedback',
] as const
export type ProductEventName = typeof PRODUCT_EVENT_NAMES[number]

const ALLOWED_PROPERTIES = new Set(['planId', 'cadence', 'credits', 'responseLayer', 'replyQuality', 'reason', 'locale', 'surface', 'vision', 'emotion', 'natural', 'corrected', 'repeatDetected', 'evidenceLevel'])

export function createProductEvent(name: ProductEventName, properties: Record<string, unknown> = {}, at = Date.now()) {
  const safeProperties: Record<string, string | number | boolean> = {}
  for (const [key, value] of Object.entries(properties)) {
    if (!ALLOWED_PROPERTIES.has(key)) continue
    if (typeof value === 'string' && value.length <= 80) safeProperties[key] = value
    if (typeof value === 'number' && Number.isFinite(value)) safeProperties[key] = Math.round(value)
    if (typeof value === 'boolean') safeProperties[key] = value
  }
  return { name, at, properties: safeProperties }
}
