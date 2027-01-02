import { PRODUCT_PLANS, type ProductPlanId } from '../account-entitlements'
import { membershipInterestKey, normalizeIdempotencyKey } from './idempotency'

export type CheckoutRequest = {
  accountId: string
  planId: Exclude<ProductPlanId, 'free'>
  cadence: 'monthly' | 'annual'
  amountCents: number
  currency: 'CNY'
  idempotencyKey: string
}

export function buildCheckoutRequest(input: { accountId: string; planId: string; cadence?: string; idempotencyKey?: unknown }): CheckoutRequest | null {
  const plan = PRODUCT_PLANS.find(item => item.id === input.planId && (item.id === 'gentle' || item.id === 'deep'))
  if (!plan || !input.accountId || (input.cadence && input.cadence !== 'monthly' && input.cadence !== 'annual')) return null
  const cadence = input.cadence === 'annual' ? 'annual' : 'monthly'
  const amountCents = cadence === 'annual' ? plan.annualPriceCents : plan.priceCents
  if (!amountCents || amountCents <= 0) return null
  return {
    accountId: input.accountId,
    planId: plan.id as Exclude<ProductPlanId, 'free'>,
    cadence,
    amountCents,
    currency: 'CNY',
    idempotencyKey: normalizeIdempotencyKey(input.idempotencyKey, membershipInterestKey(input.accountId, plan.id, cadence)),
  }
}
