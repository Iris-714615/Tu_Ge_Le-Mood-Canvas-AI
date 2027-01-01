import type { ProductEntitlement } from '../account-entitlements'

export type TrialMigrationResult = {
  credits: number
  consumedCredits: number
  sourceConsumedCredits: number
  migrated: boolean
}

export function isMigratableTrial(value: unknown): value is ProductEntitlement {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Partial<ProductEntitlement>
  return candidate.version === 1 && candidate.planId === 'free' && candidate.ownerId === 'guest' &&
    typeof candidate.consumedCredits === 'number' && Number.isInteger(candidate.consumedCredits) && candidate.consumedCredits >= 0 &&
    typeof candidate.credits === 'number' && Number.isInteger(candidate.credits) && candidate.credits >= 0
}

export function mergeTrialCredits(account: ProductEntitlement, anonymous: ProductEntitlement | null): TrialMigrationResult {
  if (!anonymous || !isMigratableTrial(anonymous)) {
    return { credits: account.credits, consumedCredits: account.consumedCredits, sourceConsumedCredits: 0, migrated: false }
  }
  const consumedCredits = Math.max(account.consumedCredits, anonymous.consumedCredits)
  const credits = Math.max(0, account.grantedCredits - consumedCredits)
  return {
    credits: Math.min(account.credits, credits),
    consumedCredits,
    sourceConsumedCredits: anonymous.consumedCredits,
    migrated: true,
  }
}
