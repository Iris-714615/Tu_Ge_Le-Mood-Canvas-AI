import assert from 'node:assert/strict'
import { test } from 'node:test'
import { summarizeReplyFeedback } from '../src/billing/feedback-loop.ts'

test('feedback turns into a concrete quality experiment', () => {
  const snapshot = summarizeReplyFeedback([{ vision: 'no', emotion: 'yes', natural: 'no', corrected: true }, { vision: 'yes', emotion: 'no', natural: 'yes' }])
  assert.equal(snapshot.sampleSize, 2)
  assert.equal(snapshot.visionHitRate, 50)
  assert.equal(snapshot.correctionRate, 50)
  assert.equal(snapshot.nextExperiment, 'more_evidence')
})

test('empty feedback does not pretend to be quality evidence', () => {
  const snapshot = summarizeReplyFeedback([])
  assert.equal(snapshot.sampleSize, 0)
  assert.equal(snapshot.nextExperiment, 'more_evidence')
})
