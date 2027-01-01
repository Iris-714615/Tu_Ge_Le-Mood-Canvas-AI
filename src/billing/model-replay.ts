export type ModelReplaySummary = {
  mode: string
  evidenceLevel: string
  total: number
  passRate: number
  factCoverage: number
  authorCoverage: number
  emotionCoverage: number
  forbiddenCaseCount: number
  repeatSimilarityMax: number
  gate: boolean
  requiresHumanReview: boolean
}

export type ModelReplayGate = {
  verified: boolean
  blockers: string[]
  evidenceLevel: string
}

export function assessModelReplay(summary: ModelReplaySummary | null | undefined): ModelReplayGate {
  if (!summary) return { verified: false, blockers: ['model_replay_missing'], evidenceLevel: 'missing' }
  const blockers = [
    ...(summary.evidenceLevel !== 'live_local_model' ? ['real_model_replay_not_run'] : []),
    ...(!summary.gate ? ['real_model_replay_below_threshold'] : []),
    ...(summary.requiresHumanReview ? ['blind_human_review_pending'] : []),
  ]
  return { verified: blockers.length === 0, blockers, evidenceLevel: summary.evidenceLevel }
}
