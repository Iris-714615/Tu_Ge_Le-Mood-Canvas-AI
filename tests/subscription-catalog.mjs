import assert from 'node:assert/strict'
import { test } from 'node:test'
import { annualSavingPercent, chooseOffer, offerPrice, offers } from '../src/billing/subscription-catalog.ts'

test('subscription offers map a clear value ladder', () => {
  assert.deepEqual(offers.map(offer => [offer.id, offer.monthlyCredits, offer.priceCents, offer.annualPriceCents]), [
    ['free', 2, 0, 0], ['gentle', 30, 1990, 19900], ['deep', 80, 3990, 39900],
  ])
  assert.equal(offerPrice(offers[1], 'monthly'), 1990)
  assert.equal(offerPrice(offers[1], 'annual'), 19900)
  assert.equal(annualSavingPercent(offers[1]), 17)
})

test('recommendation follows actual need', () => {
  assert.equal(chooseOffer(1).id, 'free')
  assert.equal(chooseOffer(3).id, 'gentle')
  assert.equal(chooseOffer(31).id, 'deep')
})
