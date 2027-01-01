import assert from 'node:assert/strict'
import { test } from 'node:test'
import { scoreLaunch } from '../src/billing/launch-candidate.ts'

test('launch score separates internal quality from real-world blockers', () => {
  const result = scoreLaunch({ firstValue: 92, aiQuality: 86, commercial: 72, reliability: 95, experience: 88, realPaymentConfigured: false, realModelVerified: false, mobileVerified: true })
  assert.equal(result.score, 87)
  assert.equal(result.grade, 'hold')
  assert.deepEqual(result.blockers, ['real_payment_missing', 'real_model_quality_unverified'])
})

test('ready requires both a high score and external gates', () => {
  const result = scoreLaunch({ firstValue: 96, aiQuality: 94, commercial: 93, reliability: 98, experience: 95, realPaymentConfigured: true, realModelVerified: true, mobileVerified: true })
  assert.equal(result.grade, 'ready')
})
