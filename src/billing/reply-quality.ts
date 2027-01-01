export type ReplyQuality = 'fresh' | 'repeated' | 'generic'

export function normalizeReplyText(value: string): string {
  return value.toLowerCase().replace(/[“”"'‘’]/g, '').replace(/\s+/g, '').replace(/[，。！？,.!?；;：:]/g, '')
}

export function replySimilarity(left: string, right: string): number {
  const a = new Set(normalizeReplyText(left).split('').filter(Boolean))
  const b = new Set(normalizeReplyText(right).split('').filter(Boolean))
  if (!a.size || !b.size) return 0
  let overlap = 0
  for (const item of a) if (b.has(item)) overlap += 1
  return overlap / Math.max(a.size, b.size)
}

export function assessReplyQuality(text: string, recent: readonly string[] = []): ReplyQuality {
  const normalized = normalizeReplyText(text)
  if (!normalized) return 'generic'
  if (recent.some(previous => normalizeReplyText(previous) === normalized || replySimilarity(previous, text) >= 0.82)) return 'repeated'
  if (normalized.length < 18 || /我看见|我注意到|你可以|it seems|i notice|you can/.test(normalized)) return 'generic'
  return 'fresh'
}
