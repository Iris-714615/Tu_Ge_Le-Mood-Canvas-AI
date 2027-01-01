import assert from 'node:assert/strict'
import { test } from 'node:test'
import { inferEmotionNeed, needsForFeeling } from '../src/billing/emotion-needs.ts'

test('maps author language to a need with a useful response action', () => {
  const result = inferEmotionNeed([{ label: '我真的有点累，想先松口气', intensity: 0.9, source: 'author' }])
  assert.equal(result.need, 'rest')
  assert.match(result.action, /回应|轻/)
  assert.equal(result.confidence, 100)
})

test('keeps the same need coherent in English', () => {
  const result = needsForFeeling('lonely', 'en')
  assert.equal(result.need, 'companionship')
  assert.equal(result.label, 'to feel accompanied')
})
