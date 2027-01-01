import assert from 'node:assert/strict'
import { test } from 'node:test'
import { assessBlindReview, assessModelReplay } from '../src/billing/model-replay.ts'

const review = {
  type: 'synthetic-review-summary',
  unique_nonempty_exports: 1,
  declared_ballots: 1,
  cases_rated: 5,
  case_rating_counts: { a: 1, b: 1, c: 1, d: 1, e: 1 },
  versions: {
    V493: {
      vision: { rated: 5, rated_4_or_5: 4 },
      emotion: { rated: 5, rated_4_or_5: 4 },
      natural: { rated: 5, rated_4_or_5: 4 },
      serious: { rated: 5, marked: 0 },
    },
  },
}

const live = {
  mode: 'live',
  evidenceLevel: 'live_local_model',
  total: 7,
  passRate: 1,
  factCoverage: 0.964,
  authorCoverage: 1,
  emotionCoverage: 1,
  forbiddenCaseCount: 0,
  repeatSimilarityMax: 0.333,
  gate: true,
  requiresHumanReview: true,
}

test('declared blind review passes the bounded quality gate', () => {
  assert.deepEqual(assessBlindReview(review), {
    verified: true,
    blockers: [],
    evidenceLevel: 'human_blind_review_export',
  })
})

test('model replay remains blocked until blind review is attached', () => {
  const pending = assessModelReplay(live)
  assert.deepEqual(pending.blockers, ['blind_human_review_pending'])
  const verified = assessModelReplay({ ...live, blindReview: review })
  assert.equal(verified.verified, true)
  assert.deepEqual(verified.blockers, [])
})

test('missing reviewer declaration cannot unlock the model gate', () => {
  const result = assessBlindReview({ ...review, declared_ballots: 0 })
  assert.equal(result.verified, false)
  assert.deepEqual(result.blockers, ['blind_review_declaration_missing'])
})
