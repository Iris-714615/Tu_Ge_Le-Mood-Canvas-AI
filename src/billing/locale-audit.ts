import { productCopy, type ProductLocale } from '../product-locale'

export type LocaleAudit = { missing: Record<ProductLocale, string[]>; mixedEnglish: string[] }

const intentionalChineseInEnglish = new Set(['chinese'])

export function auditProductCopy(): LocaleAudit {
  const keys = new Set([...Object.keys(productCopy.zh), ...Object.keys(productCopy.en)])
  const missing: Record<ProductLocale, string[]> = { zh: [], en: [] }
  for (const key of keys) {
    for (const locale of ['zh', 'en'] as const) {
      const value = productCopy[locale][key as keyof typeof productCopy.zh]
      if (typeof value !== 'string' || !value.trim()) missing[locale].push(key)
    }
  }
  const mixedEnglish = Object.entries(productCopy.en)
    .filter(([key, value]) => !intentionalChineseInEnglish.has(key) && /[\u3400-\u9fff]/.test(value))
    .map(([key]) => key)
  return { missing, mixedEnglish }
}
