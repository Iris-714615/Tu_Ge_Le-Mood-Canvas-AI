import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createQualityFeedbackEvent, summarizeQualityEvents } from '../src/billing/quality-feedback.ts'

const feedback = (overrides = {}) => createQualityFeedbackEvent({
  vision: 'yes',
  emotion: 'yes',
  natural: 'yes',
  corrected: false,
  repeatDetected: false,
  evidenceLevel: 'user',
  locale: 'zh',
  ...overrides,
}, 123)

test('quality feedback keeps only bounded, non-content signals', () => {
  const event = createQualityFeedbackEvent({
    vision: 'no',
    emotion: 'yes',
    natural: 'no',
    corrected: true,
    repeatDetected: true,
    evidenceLevel: 'blind_review',
    locale: 'en',
    story: 'private story',
    image: 'data:image/jpeg;base64,private',
    email: 'a@example.com',
  }, 123)
  assert.deepEqual(event, {
    name: 'reading_quality_feedback',
    at: 123,
    properties: {
      vision: 'no',
      emotion: 'yes',
      natural: 'no',
      corrected: true,
      repeatDetected: true,
      evidenceLevel: 'blind_review',
      locale: 'en',
    },
  })
})

test('quality events choose the next experiment from observed failures', () => {
  const summary = summarizeQualityEvents([
    feedback({ vision: 'no', emotion: 'yes', natural: 'yes', corrected: true }),
    feedback({ vision: 'no', emotion: 'no', natural: 'yes', repeatDetected: true }),
    feedback({ vision: 'yes', emotion: 'no', natural: 'no' }),
  ])
  assert.equal(summary.sampleSize, 3)
  assert.equal(summary.visionHitRate, 33)
  assert.equal(summary.emotionHitRate, 33)
  assert.equal(summary.correctionRate, 33)
  assert.equal(summary.repeatRate, 33)
  assert.equal(summary.nextExperiment, 'more_evidence')
})

test('empty quality evidence stays explicitly empty', () => {
  assert.deepEqual(summarizeQualityEvents([]), {
    sampleSize: 0,
    visionHitRate: 0,
    emotionHitRate: 0,
    naturalRate: 0,
    correctionRate: 0,
    repeatRate: 0,
    nextExperiment: 'more_evidence',
  })
})
