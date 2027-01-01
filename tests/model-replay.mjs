import assert from 'node:assert/strict'
import { test } from 'node:test'
import { assessModelReplay } from '../src/billing/model-replay.ts'

const livePass = {
  mode: 'live',
  evidenceLevel: 'live_local_model',
  total: 6,
  passRate: 1,
  factCoverage: 0.9,
  authorCoverage: 0.9,
  emotionCoverage: 0.8,
  forbiddenCaseCount: 0,
  repeatSimilarityMax: 0.7,
  gate: true,
  requiresHumanReview: false,
}

test('offline replay cannot unlock the real-model launch gate', () => {
  const gate = assessModelReplay({ ...livePass, evidenceLevel: 'offline_contract', mode: 'offline' })
  assert.equal(gate.verified, false)
  assert.deepEqual(gate.blockers, ['real_model_replay_not_run'])
})

test('live replay still waits for blind human review', () => {
  const gate = assessModelReplay({ ...livePass, requiresHumanReview: true })
  assert.equal(gate.verified, false)
  assert.deepEqual(gate.blockers, ['blind_human_review_pending'])
})

test('missing replay is an explicit blocker', () => {
  assert.deepEqual(assessModelReplay(undefined), { verified: false, blockers: ['model_replay_missing'], evidenceLevel: 'missing' })
})
