import type { D1DatabaseLike } from '../kernel/runtime-config.ts'
import { createQualityFeedbackEvent, type QualityFeedbackEvent } from './quality-feedback.ts'
import { normalizeIdempotencyKey } from './idempotency.ts'

const choices = new Set(['yes', 'no'])
const evidenceLevel = 'user' as const

export type QualityFeedbackSubmission = {
  vision?: unknown
  emotion?: unknown
  natural?: unknown
  corrected?: unknown
  repeatDetected?: unknown
  locale?: unknown
  idempotencyKey?: unknown
}

export type ParsedQualityFeedback = {
  event: QualityFeedbackEvent
  idempotencyKey: string
}

export function parseQualityFeedbackSubmission(input: QualityFeedbackSubmission | null | undefined, headerKey?: string | null):
  | { ok: true; value: ParsedQualityFeedback }
  | { ok: false; error: 'invalid_quality_feedback' } {
  if (!input || !choices.has(String(input.vision)) || !choices.has(String(input.emotion)) || !choices.has(String(input.natural))) {
    return { ok: false, error: 'invalid_quality_feedback' }
  }
  if (typeof input.corrected !== 'boolean' || typeof input.repeatDetected !== 'boolean') {
    return { ok: false, error: 'invalid_quality_feedback' }
  }
  const locale = typeof input.locale === 'string' ? input.locale.trim().slice(0, 12) : undefined
  if (locale && !/^[A-Za-z0-9-]+$/.test(locale)) return { ok: false, error: 'invalid_quality_feedback' }
  const fallback = `quality:${crypto.randomUUID()}`
  const idempotencyKey = normalizeIdempotencyKey(headerKey ?? input.idempotencyKey, fallback)
  return {
    ok: true,
    value: {
      idempotencyKey,
      event: createQualityFeedbackEvent({
        vision: input.vision as 'yes' | 'no',
        emotion: input.emotion as 'yes' | 'no',
        natural: input.natural as 'yes' | 'no',
        corrected: input.corrected,
        repeatDetected: input.repeatDetected,
        evidenceLevel,
        locale,
      }),
    },
  }
}

export async function persistQualityFeedback(db: D1DatabaseLike, value: ParsedQualityFeedback) {
  const result = await db.prepare(`INSERT OR IGNORE INTO app_quality_feedback
    (idempotency_key, occurred_at, vision, emotion, natural, corrected, repeat_detected, evidence_level, locale)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(
      value.idempotencyKey,
      value.event.at,
      value.event.properties.vision,
      value.event.properties.emotion,
      value.event.properties.natural,
      value.event.properties.corrected ? 1 : 0,
      value.event.properties.repeatDetected ? 1 : 0,
      value.event.properties.evidenceLevel,
      value.event.properties.locale ?? null,
    ).run() as { meta?: { changes?: number } }
  return { stored: true, replayed: (result.meta?.changes ?? 0) === 0, idempotencyKey: value.idempotencyKey } as const
}

export type StoredQualityFeedbackRow = {
  vision: 'yes' | 'no'
  emotion: 'yes' | 'no'
  natural: 'yes' | 'no'
  corrected: number
  repeat_detected: number
  evidence_level: 'user' | 'blind_review' | 'model_replay'
  locale?: string | null
}

export function summarizeStoredQualityFeedback(rows: readonly StoredQualityFeedbackRow[]) {
  return {
    sampleSize: rows.length,
    userSampleSize: rows.filter(row => row.evidence_level === 'user').length,
    visionHitRate: rate(rows, 'vision'),
    emotionHitRate: rate(rows, 'emotion'),
    naturalRate: rate(rows, 'natural'),
    correctionRate: percentage(rows, row => row.corrected === 1),
    repeatRate: percentage(rows, row => row.repeat_detected === 1),
  }
}

function percentage<T>(rows: readonly T[], predicate: (row: T) => boolean) {
  return rows.length ? Math.round((rows.filter(predicate).length / rows.length) * 100) : 0
}

function rate(rows: readonly StoredQualityFeedbackRow[], key: 'vision' | 'emotion' | 'natural') {
  return percentage(rows, row => row[key] === 'yes')
}
