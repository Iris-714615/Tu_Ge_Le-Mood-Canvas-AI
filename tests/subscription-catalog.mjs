import assert from 'node:assert/strict'
import { test } from 'node:test'
import { annualSavingPercent, chooseOffer, offerPrice, offers } from '../src/billing/subscription-catalog.ts'

test('subscription offers map a clear value ladder', () => {
  assert.equal(offers.length, 3)
  assert.equal(offerPrice(offers[1], 'monthly'), 900)
  assert.equal(offerPrice(offers[1], 'annual'), 8640)
  assert.equal(annualSavingPercent(offers[1]), 20)
})

test('recommendation follows actual need', () => {
  assert.equal(chooseOffer(1).id, 'companion')
  assert.equal(chooseOffer(90).id, 'studio')
})
