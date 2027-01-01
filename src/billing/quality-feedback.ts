import { createProductEvent, type ProductEventName } from './observability.ts'

export type QualityFeedbackInput = {
  vision: 'yes' | 'no'
  emotion: 'yes' | 'no'
  natural: 'yes' | 'no'
  corrected: boolean
  repeatDetected: boolean
  evidenceLevel: 'user' | 'blind_review' | 'model_replay'
  locale?: string
}

export type QualityFeedbackEvent = {
  name: 'reading_quality_feedback'
  at: number
  properties: {
    vision: 'yes' | 'no'
    emotion: 'yes' | 'no'
    natural: 'yes' | 'no'
    corrected: boolean
    repeatDetected: boolean
    evidenceLevel: QualityFeedbackInput['evidenceLevel']
    locale?: string
  }
}

export function createQualityFeedbackEvent(input: QualityFeedbackInput, at = Date.now()): QualityFeedbackEvent {
  const event = createProductEvent('reading_quality_feedback' as ProductEventName, {
    vision: input.vision,
    emotion: input.emotion,
    natural: input.natural,
    corrected: input.corrected,
    repeatDetected: input.repeatDetected,
    evidenceLevel: input.evidenceLevel,
    locale: input.locale,
  }, at)
  return event as QualityFeedbackEvent
}

export function summarizeQualityEvents(events: readonly QualityFeedbackEvent[]) {
  const size = events.length
  const yesRate = (key: 'vision' | 'emotion' | 'natural') => size
    ? Math.round((events.filter(event => event.properties[key] === 'yes').length / size) * 100)
    : 0
  const corrected = size ? Math.round((events.filter(event => event.properties.corrected).length / size) * 100) : 0
  const repeated = size ? Math.round((events.filter(event => event.properties.repeatDetected).length / size) * 100) : 0
  const nextExperiment = yesRate('vision') < 65
    ? 'more_evidence'
    : yesRate('emotion') < 65
      ? 'deeper_emotion'
      : yesRate('natural') < 65 || repeated >= 20
        ? 'more_variety'
        : 'keep'
  return {
    sampleSize: size,
    visionHitRate: yesRate('vision'),
    emotionHitRate: yesRate('emotion'),
    naturalRate: yesRate('natural'),
    correctionRate: corrected,
    repeatRate: repeated,
    nextExperiment,
  } as const
}
