import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildReadingPlan, evidenceScore, normalizeEvidence, shouldClarifyReading } from '../src/billing/reading-experience.ts'

test('reading plan grows from observation to author context and continuity', () => {
  assert.deepEqual(buildReadingPlan({}), { passes: ['observe', 'invite'], minimumVisualDetails: 3, shouldAskBeforeMeaning: true, reason: 'visual_only' })
  assert.deepEqual(buildReadingPlan({ story: '今天终于松了一口气' }).passes, ['observe', 'listen', 'invite'])
  assert.deepEqual(buildReadingPlan({ story: '我记得这条路', focus: [0.7, 0.4], corrections: ['蓝线是河'] }).passes, ['observe', 'listen', 'connect', 'invite'])
})

test('evidence normalization removes noise and score is bounded', () => {
  const evidence = normalizeEvidence({ visual: [' blue line ', 'blue line', 2], author: ['today'], uncertainty: ['guess', 'guess'] })
  assert.deepEqual(evidence, { visual: ['blue line'], author: ['today'], uncertainty: ['guess'] })
  const plan = buildReadingPlan({ story: '今天' })
  assert.equal(evidenceScore(evidence, plan), 42)
  assert.equal(shouldClarifyReading(evidence, plan), true)
})
