export type ReplyQuality = 'fresh' | 'repeated' | 'generic'

export function normalizeReplyText(value: string): string {
  return value.toLowerCase().replace(/[“”"'‘’]/g, '').replace(/\s+/g, '').replace(/[，。！？,.!?；;：:]/g, '')
}

export function replySimilarity(left: string, right: string): number {
  // Ordered pairs retain direction and word order, including English text.
  const pairs = (value: string) => {
    const text = normalizeReplyText(value)
    return new Set(text.length < 2 ? [...text] : Array.from({ length: text.length - 1 }, (_, i) => text.slice(i, i + 2)))
  }
  const a = pairs(left)
  const b = pairs(right)
  if (!a.size || !b.size) return 0
  let overlap = 0
  for (const item of a) if (b.has(item)) overlap += 1
  return 2 * overlap / (a.size + b.size)
}

export function assessReplyQuality(text: string, recent: readonly string[] = []): ReplyQuality {
  const normalized = normalizeReplyText(text)
  if (!normalized) return 'generic'
  if (recent.some(previous => normalizeReplyText(previous) === normalized || replySimilarity(previous, text) >= 0.82)) return 'repeated'
  if (normalized.length < 8 || /^(?:一切都会好起来|慢慢来你已经很棒|youareenough|youvegotthis)$/.test(normalized)) return 'generic'
  return 'fresh'
}

// A similar sentence can reverse the meaning of a correction. Preserve that distinction.
export function redundantRewrite(text: string, previous: readonly string[], rewrite = false): boolean {
  const normalized = normalizeReplyText(text)
  const qualifiers = (value: string) => value.match(/今天|昨天|明天|过去|现在|他|我|你|她|不是|不用|没有|没|不|别|有点|非常|很|[左右上下]|[红橙黄绿蓝紫黑灰]|not|never|left|right|\d+/g)?.join('|') ?? ''
  return Boolean(normalized) && previous.some(other => {
    const prior = normalizeReplyText(other)
    return prior === normalized || (rewrite && prior.length >= 18 && qualifiers(prior) === qualifiers(normalized) && replySimilarity(prior, normalized) >= 0.94)
  })
}
