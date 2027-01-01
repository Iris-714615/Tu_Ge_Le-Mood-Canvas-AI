export type BillingCadence = 'monthly' | 'annual'

export type SubscriptionOffer = {
  id: 'free' | 'companion' | 'studio'
  monthlyCredits: number
  priceCents: number
  annualPriceCents: number
  highlighted: boolean
  includes: string[]
}

export const offers: SubscriptionOffer[] = [
  { id: 'free', monthlyCredits: 3, priceCents: 0, annualPriceCents: 0, highlighted: false, includes: ['one first reading', 'local sketchbook'] },
  { id: 'companion', monthlyCredits: 30, priceCents: 900, annualPriceCents: 8640, highlighted: true, includes: ['deep reading', 'correction memory', 'cross-device sketchbook'] },
  { id: 'studio', monthlyCredits: 120, priceCents: 2400, annualPriceCents: 23040, highlighted: false, includes: ['unlimited follow-up', 'timeline insights', 'priority recovery'] },
]

export function offerPrice(offer: SubscriptionOffer, cadence: BillingCadence): number {
  return cadence === 'annual' ? offer.annualPriceCents : offer.priceCents
}

export function annualSavingPercent(offer: SubscriptionOffer): number {
  if (!offer.priceCents || !offer.annualPriceCents) return 0
  return Math.round((1 - offer.annualPriceCents / (offer.priceCents * 12)) * 100)
}

export function chooseOffer(creditsNeeded: number): SubscriptionOffer {
  return offers.find(offer => offer.monthlyCredits >= creditsNeeded && offer.priceCents > 0) ?? offers.at(-1)!
}
