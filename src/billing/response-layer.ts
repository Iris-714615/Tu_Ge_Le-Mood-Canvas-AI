export type ResponseLayer = 'clarify' | 'evidence' | 'author' | 'emotion' | 'mixed'

export function classifyResponseLayer(input: {
  clarify?: boolean
  observationBasis?: 'model' | 'pixels' | 'author'
  visualGrounded?: boolean
  factCoverage?: number
  emotionCoverage?: number
}): ResponseLayer {
  if (input.clarify) return 'clarify'
  const visual = input.visualGrounded === true || input.observationBasis === 'pixels' || (input.factCoverage ?? 0) > 0
  const emotion = (input.emotionCoverage ?? 0) > 0
  if (visual && emotion) return 'mixed'
  if (visual) return 'evidence'
  if (input.observationBasis === 'author') return 'author'
  if (emotion) return 'emotion'
  return 'clarify'
}
