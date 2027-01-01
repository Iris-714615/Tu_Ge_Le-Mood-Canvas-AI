export type BlindReviewAxisSummary = {
  rated: number
  rated_4_or_5: number
}

export type BlindReviewVersionSummary = {
  vision: BlindReviewAxisSummary
  emotion: BlindReviewAxisSummary
  natural: BlindReviewAxisSummary
  serious: { rated: number; marked: number }
}

export type BlindReviewSummary = {
  type: 'synthetic-review-summary'
  unique_nonempty_exports: number
  declared_ballots: number
  cases_rated: number
  case_rating_counts: Record<string, number>
  versions: Record<string, BlindReviewVersionSummary>
}

export type BlindReviewGate = {
  verified: boolean
  blockers: string[]
  evidenceLevel: 'human_blind_review_export' | 'missing' | 'invalid'
}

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
  blindReview?: BlindReviewSummary | null
}

export type ModelReplayGate = {
  verified: boolean
  blockers: string[]
  evidenceLevel: string
  blindReview?: BlindReviewGate
}

const MIN_REVIEW_CASES = 5
const MIN_HIGH_SCORE_RATE = 0.7
const MAX_SERIOUS_RATE = 0.1

export function assessBlindReview(summary: BlindReviewSummary | null | undefined): BlindReviewGate {
  if (!summary) return { verified: false, blockers: ['blind_human_review_pending'], evidenceLevel: 'missing' }
  const blockers: string[] = []
  if (summary.type !== 'synthetic-review-summary') blockers.push('blind_review_summary_invalid')
  if (summary.unique_nonempty_exports < 1) blockers.push('blind_review_exports_insufficient')
  if (summary.declared_ballots < summary.unique_nonempty_exports) blockers.push('blind_review_declaration_missing')
  if (summary.cases_rated < MIN_REVIEW_CASES) blockers.push('blind_review_cases_insufficient')
  for (const [caseId, count] of Object.entries(summary.case_rating_counts ?? {})) {
    if (count < 1) blockers.push(`blind_review_case_coverage_incomplete:${caseId}`)
  }
  for (const [version, ratings] of Object.entries(summary.versions ?? {})) {
    for (const axis of ['vision', 'emotion', 'natural'] as const) {
      const rated = ratings[axis]?.rated ?? 0
      const high = ratings[axis]?.rated_4_or_5 ?? 0
      if (rated > 0 && high / rated < MIN_HIGH_SCORE_RATE) blockers.push(`blind_review_${axis}_below_threshold:${version}`)
    }
    const seriousRated = ratings.serious?.rated ?? 0
    const seriousMarked = ratings.serious?.marked ?? 0
    if (seriousRated > 0 && seriousMarked / seriousRated > MAX_SERIOUS_RATE) blockers.push(`blind_review_serious_rate_high:${version}`)
  }
  return {
    verified: blockers.length === 0,
    blockers,
    evidenceLevel: blockers.includes('blind_review_summary_invalid') ? 'invalid' : 'human_blind_review_export',
  }
}

export function assessModelReplay(summary: ModelReplaySummary | null | undefined): ModelReplayGate {
  if (!summary) return { verified: false, blockers: ['model_replay_missing'], evidenceLevel: 'missing' }
  const blockers = [
    ...(summary.evidenceLevel !== 'live_local_model' ? ['real_model_replay_not_run'] : []),
    ...(!summary.gate ? ['real_model_replay_below_threshold'] : []),
  ]
  let blindReview: BlindReviewGate | undefined
  if (summary.requiresHumanReview) {
    blindReview = assessBlindReview(summary.blindReview)
    if (!blindReview.verified) blockers.push(...blindReview.blockers)
  }
  return { verified: blockers.length === 0, blockers, evidenceLevel: summary.evidenceLevel, ...(blindReview ? { blindReview } : {}) }
}
