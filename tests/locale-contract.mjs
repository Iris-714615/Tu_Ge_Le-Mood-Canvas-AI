import assert from 'node:assert/strict'
import { test } from 'node:test'
import { auditLocales, localePath } from '../src/billing/locale-contract.ts'

test('locale contract catches missing and mixed copy', () => {
  const result = auditLocales({ a: '中文', b: '第二个' }, { a: 'Chinese', b: '第二' })
  assert.deepEqual(result.missing, [])
  assert.deepEqual(result.accidentalChineseInEnglish, ['b'])
  assert.equal(result.ready, false)
})

test('locale links remain canonical', () => {
  assert.equal(localePath('zh', '/'), '/')
  assert.equal(localePath('en', '/'), '/en')
  assert.equal(localePath('en', '/privacy'), '/en/privacy')
})
