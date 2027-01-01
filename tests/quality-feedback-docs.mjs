import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

const doc = await readFile('docs/ITERATION_V491_QUALITY_FEEDBACK.md', 'utf8')

test('V491 documents the privacy boundary of quality feedback', () => {
  assert.match(doc, /无 PII 质量反馈闭环/)
  assert.match(doc, /不会记录故事正文、图片、邮箱/)
  assert.match(doc, /不能宣称已经获得真实留存或转化结论/)
})
