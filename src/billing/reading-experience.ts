export type ReadingEvidence = {
  visual: string[]
  author: string[]
  uncertainty: string[]
}

export type ReadingRequest = {
  imageDataUrl: string
  story?: string
  focus?: [number, number] | null
  previousStory?: string
  corrections?: string[]
  language: 'zh' | 'en'
}

export type ReadingPass = 'observe' | 'listen' | 'connect' | 'invite'

export type ReadingPlan = {
  passes: ReadingPass[]
  minimumVisualDetails: number
  shouldAskBeforeMeaning: boolean
  reason: string
}

export function buildReadingPlan(input: Pick<ReadingRequest, 'story' | 'focus' | 'previousStory' | 'corrections'>): ReadingPlan {
  const story = input.story?.trim() ?? ''
  const hasAuthorVoice = story.length > 0
  const hasFocus = Array.isArray(input.focus)
  const hasHistory = Boolean(input.previousStory?.trim()) || (input.corrections?.length ?? 0) > 0
  const passes: ReadingPass[] = ['observe']
  if (hasAuthorVoice) passes.push('listen')
  if (hasHistory || hasFocus) passes.push('connect')
  passes.push('invite')
  return {
    passes,
    minimumVisualDetails: hasAuthorVoice ? 2 : 3,
    shouldAskBeforeMeaning: !hasAuthorVoice,
    reason: hasHistory ? 'existing_context' : hasAuthorVoice ? 'author_story_available' : 'visual_only',
  }
}

export function normalizeEvidence(input: Partial<ReadingEvidence> | null | undefined): ReadingEvidence {
  const unique = (items: unknown) => Array.from(new Set(Array.isArray(items) ? items.filter((item): item is string => typeof item === 'string' && Boolean(item.trim())).map(item => item.trim()).slice(0, 8) : []))
  return {
    visual: unique(input?.visual),
    author: unique(input?.author),
    uncertainty: unique(input?.uncertainty),
  }
}

export function evidenceScore(evidence: ReadingEvidence, plan: ReadingPlan): number {
  const visual = Math.min(1, evidence.visual.length / plan.minimumVisualDetails)
  const author = plan.passes.includes('listen') ? Math.min(1, evidence.author.length / 2) : 0
  const uncertaintyPenalty = Math.min(0.25, evidence.uncertainty.length * 0.08)
  return Math.max(0, Math.round((visual * 0.6 + author * 0.4 - uncertaintyPenalty) * 100))
}

export function shouldClarifyReading(evidence: ReadingEvidence, plan: ReadingPlan): boolean {
  return evidence.visual.length < plan.minimumVisualDetails || evidence.uncertainty.length >= 2
}
