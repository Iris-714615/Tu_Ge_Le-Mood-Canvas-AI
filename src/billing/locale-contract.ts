export type LocaleDictionary = Record<string, string>

export type LocaleAuditResult = {
  missing: string[]
  empty: string[]
  accidentalChineseInEnglish: string[]
  ready: boolean
}

export function auditLocales(base: LocaleDictionary, english: LocaleDictionary): LocaleAuditResult {
  const keys = Object.keys(base)
  const missing = keys.filter(key => !(key in english))
  const empty = keys.filter(key => !String(english[key] ?? '').trim())
  const accidentalChineseInEnglish = keys.filter(key => /[\u4e00-\u9fff]/.test(english[key] ?? ''))
  return { missing, empty, accidentalChineseInEnglish, ready: missing.length === 0 && empty.length === 0 && accidentalChineseInEnglish.length === 0 }
}

export function localePath(locale: 'zh' | 'en', path = '/') {
  const clean = path.startsWith('/') ? path : `/${path}`
  return locale === 'zh' ? clean : `/en${clean === '/' ? '' : clean}` || '/en'
}
