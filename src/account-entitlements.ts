export type ProductPlanId = 'free' | 'gentle' | 'deep' | 'creator'

export type ProductPlan = {
  id: ProductPlanId
  name: string
  nameEn: string
  monthlyCredits: number
  dailyDeepReads: number
  sketchbookLimit: number
  priceCents: number | null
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
    name: '自由体验',
    nameEn: 'Free',
    monthlyCredits: 1,
    dailyDeepReads: 1,
    sketchbookLimit: 8,
    priceCents: 0,
    features: ['1 次基础读画体验', '本机保存画册', '保留你的原话和纠正'],
    featuresEn: ['1 first reading', 'Local sketchbook', 'Your words and corrections stay yours'],
  },
  {
    id: 'gentle',
    name: '轻盈陪伴',
    nameEn: 'Gentle',
    monthlyCredits: 30,
    dailyDeepReads: 2,
    sketchbookLimit: 60,
    priceCents: 900,
    features: ['每月 30 点', '每日 2 次深度读画', '云端画册与历史回信'],
    featuresEn: ['30 credits each month', '2 deep readings a day', 'Cloud sketchbook and letters'],
  },
  {
    id: 'deep',
    name: '深度陪伴',
    nameEn: 'Deep',
    monthlyCredits: 90,
    dailyDeepReads: 6,
    sketchbookLimit: 240,
    priceCents: 1900,
    recommended: true,
    features: ['每月 90 点', '每日 6 次深度读画', '连续情绪线索与多轮追问'],
    featuresEn: ['90 credits each month', '6 deep readings a day', 'Continuity across feelings and follow-ups'],
  },
  {
    id: 'creator',
    name: '创作者',
    nameEn: 'Creator',
    monthlyCredits: 240,
    dailyDeepReads: 12,
    sketchbookLimit: 1000,
    priceCents: 3900,
    features: ['每月 240 点', '每日 12 次深度读画', '优先模型与更大画册容量'],
    featuresEn: ['240 credits each month', '12 deep readings a day', 'Priority models and a larger sketchbook'],
  },
] as const

export const TRIAL_CREDITS = 12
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

export function formatPlanPrice(plan: ProductPlan, locale: 'zh' | 'en') {
  if (plan.priceCents === 0) return locale === 'en' ? 'Free' : '免费'
  if (plan.priceCents == null) return locale === 'en' ? 'Coming soon' : '即将开放'
  return locale === 'en' ? `$${(plan.priceCents / 100).toFixed(2)} / month` : `¥${Math.round(plan.priceCents * 0.071)} / 月`
}
