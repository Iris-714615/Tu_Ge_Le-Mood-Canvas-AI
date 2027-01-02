export type ProductPlanId = 'free' | 'gentle' | 'deep' | 'creator'

export type ProductPlan = {
  id: ProductPlanId
  name: string
  nameEn: string
  monthlyCredits: number
  dailyDeepReads: number
  sketchbookLimit: number
  priceCents: number | null
  annualPriceCents?: number | null
  recommended?: boolean
  features: string[]
  featuresEn: string[]
}

export type ProductEntitlement = {
  ownerId: string
  planId: ProductPlanId
  credits: number
  grantedCredits: number
  consumedCredits: number
  trialStartedAt: number | null
  trialEndsAt: number | null
  activeUntil: number | null
  updatedAt: number
  version: 1
}

export const PRODUCT_PLANS: readonly ProductPlan[] = [
  {
    id: 'free',
    name: '免费版',
    nameEn: 'Free',
    monthlyCredits: 2,
    dailyDeepReads: 1,
    sketchbookLimit: 8,
    priceCents: 0,
    annualPriceCents: 0,
    features: ['7 天内体验 2 次基础读画', '本机保存画册与回信', '保留你的原话和纠正'],
    featuresEn: ['2 readings in your 7-day trial', 'Local sketchbook and letters', 'Your words and corrections stay yours'],
  },
  {
    id: 'gentle',
    name: '基础版',
    nameEn: 'Essential',
    monthlyCredits: 30,
    dailyDeepReads: 2,
    sketchbookLimit: 60,
    priceCents: 1990,
    annualPriceCents: 19900,
    features: ['每月 30 次读画额度', '每日最多 2 次深度读画', '云端画册与历史回信'],
    featuresEn: ['30 readings each month', 'Up to 2 deep readings a day', 'Cloud sketchbook and letter history'],
  },
  {
    id: 'deep',
    name: '进阶版',
    nameEn: 'Plus',
    monthlyCredits: 80,
    dailyDeepReads: 6,
    sketchbookLimit: 240,
    priceCents: 3990,
    annualPriceCents: 39900,
    recommended: true,
    features: ['每月 80 次读画额度', '每日最多 6 次深度读画', '连续情绪线索与多轮追问'],
    featuresEn: ['80 readings each month', 'Up to 6 deep readings a day', 'Emotional continuity and follow-ups'],
  },
  {
    id: 'creator',
    name: '创作者（旧方案）',
    nameEn: 'Creator (legacy)',
    monthlyCredits: 240,
    dailyDeepReads: 12,
    sketchbookLimit: 1000,
    priceCents: 6990,
    annualPriceCents: 69900,
    features: ['每月 240 次读画额度', '每日最多 12 次深度读画', '优先模型与更大画册容量'],
    featuresEn: ['240 readings each month', 'Up to 12 deep readings a day', 'Priority models and a larger sketchbook'],
  },
] as const

export const TRIAL_CREDITS = 2
export const TRIAL_DAYS = 7

export function planById(id: string | null | undefined): ProductPlan {
  return PRODUCT_PLANS.find(plan => plan.id === id) ?? PRODUCT_PLANS[0]
}

export function createTrialEntitlement(ownerId: string, now = Date.now()): ProductEntitlement {
  const trialEndsAt = now + TRIAL_DAYS * 24 * 60 * 60 * 1000
  return {
    ownerId,
    planId: 'free',
    credits: TRIAL_CREDITS,
    grantedCredits: TRIAL_CREDITS,
    consumedCredits: 0,
    trialStartedAt: now,
    trialEndsAt,
    activeUntil: trialEndsAt,
    updatedAt: now,
    version: 1,
  }
}

export function isTrialActive(entitlement: ProductEntitlement | null, now = Date.now()) {
  return Boolean(entitlement?.trialEndsAt && entitlement.trialEndsAt > now && entitlement.planId === 'free')
}

export function consumeCredits(entitlement: ProductEntitlement, units: number, now = Date.now()): ProductEntitlement | null {
  if (!Number.isInteger(units) || units <= 0 || entitlement.credits < units) return null
  return {
    ...entitlement,
    credits: entitlement.credits - units,
    consumedCredits: entitlement.consumedCredits + units,
    updatedAt: now,
  }
}

export function releaseCredits(entitlement: ProductEntitlement, units: number, now = Date.now()): ProductEntitlement | null {
  if (!Number.isInteger(units) || units <= 0 || entitlement.consumedCredits < units) return null
  return {
    ...entitlement,
    credits: entitlement.credits + units,
    consumedCredits: entitlement.consumedCredits - units,
    updatedAt: now,
  }
}

export function creditsForPeriod(plan: ProductPlan, cadence: 'monthly' | 'annual') {
  return plan.monthlyCredits * (plan.id !== 'free' && cadence === 'annual' ? 12 : 1)
}

export function formatPlanPrice(plan: ProductPlan, locale: 'zh' | 'en', cadence: 'monthly' | 'annual' = 'monthly') {
  if (plan.priceCents === 0) return locale === 'en' ? 'Free' : '免费'
  const cents = cadence === 'annual' ? plan.annualPriceCents : plan.priceCents
  if (cents == null) return locale === 'en' ? 'Coming soon' : '即将开放'
  const amount = (cents / 100).toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1')
  if (cadence === 'annual') {
    return locale === 'en' ? `¥${amount} / year` : `¥${amount} / 年`
  }
  return locale === 'en' ? `¥${amount} / month` : `¥${amount} / 月`
}
