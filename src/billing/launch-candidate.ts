export type LaunchDimension = 'value' | 'ai_quality' | 'commercial' | 'reliability' | 'experience'

export type LaunchScore = {
  score: number
  grade: 'hold' | 'candidate' | 'ready'
  blockers: string[]
  dimensions: Record<LaunchDimension, number>
}

export function scoreLaunch(input: { firstValue: number; aiQuality: number; commercial: number; reliability: number; experience: number; realPaymentConfigured: boolean; realModelVerified: boolean; mobileVerified: boolean }): LaunchScore {
  const dimensions = { value: input.firstValue, ai_quality: input.aiQuality, commercial: input.commercial, reliability: input.reliability, experience: input.experience }
  const score = Math.round(Object.values(dimensions).reduce((sum, value) => sum + Math.max(0, Math.min(100, value)), 0) / 5)
  const blockers = [
    ...(!input.realPaymentConfigured ? ['real_payment_missing'] : []),
    ...(!input.realModelVerified ? ['real_model_quality_unverified'] : []),
    ...(!input.mobileVerified ? ['mobile_acceptance_missing'] : []),
  ]
  const grade = blockers.length || score < 80 ? 'hold' : score < 92 ? 'candidate' : 'ready'
  return { score, grade, blockers, dimensions }
}
