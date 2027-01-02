import { PRODUCT_PLANS, type ProductPlanId } from '../account-entitlements.ts'

export type BillingCadence = 'monthly' | 'annual'

export type SubscriptionOffer = {
  id: Exclude<ProductPlanId, 'creator'>
  monthlyCredits: number
  priceCents: number
  annualPriceCents: number
  highlighted: boolean
  includes: string[]
}

export const offers: SubscriptionOffer[] = PRODUCT_PLANS.flatMap(plan => {
  if (plan.id === 'creator' || plan.priceCents == null || plan.annualPriceCents == null) return []
  return [{
    id: plan.id,
    monthlyCredits: plan.monthlyCredits,
    priceCents: plan.priceCents,
    annualPriceCents: plan.annualPriceCents,
    highlighted: Boolean(plan.recommended),
    includes: [...plan.featuresEn],
  }]
})

export function offerPrice(offer: SubscriptionOffer, cadence: BillingCadence): number {
  return cadence === 'annual' ? offer.annualPriceCents : offer.priceCents
}

export function annualSavingPercent(offer: SubscriptionOffer): number {
  if (!offer.priceCents || !offer.annualPriceCents) return 0
  return Math.round((1 - offer.annualPriceCents / (offer.priceCents * 12)) * 100)
}

export function chooseOffer(creditsNeeded: number): SubscriptionOffer {
  return offers.find(offer => offer.monthlyCredits >= creditsNeeded) ?? offers.at(-1)!
}
