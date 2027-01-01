import type { BillingState } from './domain'

export const REFUND_WINDOW_MS = 7 * 24 * 60 * 60 * 1000

export function resolveSubscriptionState(input: {
  state: BillingState
  currentPeriodEnd: number | null
  cancelAtPeriodEnd: boolean
  now?: number
}): BillingState {
  const now = input.now ?? Date.now()
  if (input.currentPeriodEnd != null && input.currentPeriodEnd <= now) return 'expired'
  if (input.cancelAtPeriodEnd && (input.state === 'active' || input.state === 'trialing')) return 'canceling'
  return input.state
}

export function canRequestRefund(input: { paidAt: number; now?: number; consumedCredits: number; alreadyRefunded?: boolean }): boolean {
  const now = input.now ?? Date.now()
  return !input.alreadyRefunded && input.consumedCredits === 0 && input.paidAt <= now && now - input.paidAt <= REFUND_WINDOW_MS
}

export function downgradeOnExpiry(planId: string, state: BillingState): { planId: string; state: BillingState } {
  return state === 'expired' && planId !== 'free' ? { planId: 'free', state } : { planId, state }
}
