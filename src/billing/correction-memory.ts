export const MAX_CORRECTIONS = 8

export function mergeCorrections(existing: readonly string[], incoming: readonly string[]): string[] {
  const result: string[] = []
  for (const value of [...existing, ...incoming]) {
    const normalized = value.trim().replace(/\s+/g, ' ')
    if (normalized && !result.includes(normalized)) result.push(normalized)
  }
  return result.slice(-MAX_CORRECTIONS)
}

export function correctionContext(corrections: readonly string[], locale: 'zh' | 'en'): string {
  if (!corrections.length) return ''
  const last = corrections.slice(-3)
  return locale === 'en' ? `Keep these author corrections in mind: ${last.join('; ')}` : `请沿用作者的更正：${last.join('；')}`
}
