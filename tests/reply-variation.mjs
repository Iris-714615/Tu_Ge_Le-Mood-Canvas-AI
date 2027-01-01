import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chooseReplyAngle, isTemplateRepeat, rotateReplyCandidates, similarity } from '../src/billing/reply-variation.ts'

test('detects repeated wording by meaning-bearing tokens', () => {
  assert.ok(similarity('蓝线在画面下方', '画面下方有蓝线') > 0.6)
  assert.equal(isTemplateRepeat('蓝线在画面下方', ['画面下方有蓝线']), true)
  assert.equal(isTemplateRepeat('给它一个港湾', ['画面下方有蓝线']), false)
})

test('rotates to a new angle before falling back to play', () => {
  assert.equal(chooseReplyAngle({ recentAngles: ['evidence'], hasVisualEvidence: true, hasStory: true, needsChoice: true }), 'story')
  const result = rotateReplyCandidates([
    { text: '蓝线在下方', angle: 'evidence', score: 10 },
    { text: '你说到最后一次', angle: 'story', score: 8 },
  ], ['蓝线在画面下方'])
  assert.equal(result[0]?.angle, 'story')
})
