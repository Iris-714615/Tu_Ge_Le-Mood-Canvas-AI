import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseQualityFeedbackSubmission, persistQualityFeedback, summarizeStoredQualityFeedback } from '../src/billing/quality-feedback-receiver.ts'

function mockDb() {
  const rows = new Map()
  return {
    prepare(query) {
      let values = []
      return {
        bind(...next) { values = next; return this },
        async first() { return rows.has(values[0]) ? { idempotency_key: values[0] } : null },
        async run() {
          if (query.startsWith('INSERT OR IGNORE')) {
            if (rows.has(values[0])) return { meta: { changes: 0 } }
            rows.set(values[0], values)
            return { meta: { changes: 1 } }
          }
          return { meta: { changes: 0 } }
        },
      }
    },
    batch() { return Promise.resolve([]) },
  }
}

test('quality feedback parser keeps a strict bounded allowlist', () => {
  const parsed = parseQualityFeedbackSubmission({
    vision: 'yes', emotion: 'no', natural: 'yes', corrected: false, repeatDetected: true,
    locale: 'zh-CN', story: 'private story', image: 'private image', email: 'a@example.com',
  }, 'feedback:abc')
  assert.equal(parsed.ok, true)
  if (!parsed.ok) return
  assert.equal(parsed.value.idempotencyKey, 'feedback:abc')
  assert.deepEqual(parsed.value.event.properties, {
    vision: 'yes', emotion: 'no', natural: 'yes', corrected: false, repeatDetected: true,
    evidenceLevel: 'user', locale: 'zh-CN',
  })
})

test('quality feedback parser rejects invalid values and locale injection', () => {
  assert.deepEqual(parseQualityFeedbackSubmission({ vision: 'maybe', emotion: 'yes', natural: 'yes', corrected: false, repeatDetected: false }), { ok: false, error: 'invalid_quality_feedback' })
  assert.deepEqual(parseQualityFeedbackSubmission({ vision: 'yes', emotion: 'yes', natural: 'yes', corrected: false, repeatDetected: false, locale: 'zh CN' }), { ok: false, error: 'invalid_quality_feedback' })
})

test('quality feedback persistence is idempotent', async () => {
  const parsed = parseQualityFeedbackSubmission({ vision: 'yes', emotion: 'yes', natural: 'yes', corrected: false, repeatDetected: false }, 'feedback:once')
  assert.equal(parsed.ok, true)
  if (!parsed.ok) return
  const db = mockDb()
  assert.deepEqual(await persistQualityFeedback(db, parsed.value), { stored: true, replayed: false, idempotencyKey: 'feedback:once' })
  assert.deepEqual(await persistQualityFeedback(db, parsed.value), { stored: true, replayed: true, idempotencyKey: 'feedback:once' })
})

test('stored quality aggregation exposes only bounded quality rates', () => {
  assert.deepEqual(summarizeStoredQualityFeedback([
    { vision: 'yes', emotion: 'no', natural: 'yes', corrected: 0, repeat_detected: 1, evidence_level: 'user', locale: 'zh' },
    { vision: 'no', emotion: 'yes', natural: 'yes', corrected: 1, repeat_detected: 0, evidence_level: 'user', locale: 'en' },
  ]), {
    sampleSize: 2, userSampleSize: 2, visionHitRate: 50, emotionHitRate: 50, naturalRate: 100, correctionRate: 50, repeatRate: 50,
  })
})
