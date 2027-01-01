import type { ProductEntitlement } from '../account-entitlements'

export function trialConversionMessage(entitlement: ProductEntitlement | null, locale: 'zh' | 'en', now = Date.now()): { title: string; body: string } | null {
  if (!entitlement || entitlement.planId !== 'free' || !entitlement.trialEndsAt || entitlement.trialEndsAt <= now) return null
  const days = Math.ceil((entitlement.trialEndsAt - now) / 86_400_000)
  if (days > 2) return null
  if (locale === 'en') return {
    title: days === 1 ? 'Your free window ends tomorrow' : 'Your free window is almost done',
    body: `You have ${entitlement.credits} reading credit${entitlement.credits === 1 ? '' : 's'} left. Choose a plan only if you want the conversation to continue.`,
  }
  return {
    title: days === 1 ? '你的免费体验明天结束' : '你的免费体验快结束了',
    body: `还剩 ${entitlement.credits} 点读画额度。只有想继续这段陪伴时，再选择方案就好。`,
  }
}
