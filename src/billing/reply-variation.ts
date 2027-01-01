export type ReplyAngle = 'evidence' | 'story' | 'emotion' | 'agency' | 'play'

export type ReplyCandidate = { text: string; angle: ReplyAngle; score: number }

const stopWords = new Set(['的', '了', '是', '我', '你', '这', '那', 'and', 'the', 'to', 'of'])

function tokens(text: string) {
  return text.toLowerCase().split(/[^\p{L}\p{N}\u4e00-\u9fff]+/u).flatMap(part => [...part]).filter(token => token && !stopWords.has(token))
}

export function similarity(a: string, b: string): number {
  const left = new Set(tokens(a))
  const right = new Set(tokens(b))
  if (!left.size || !right.size) return 0
  const shared = [...left].filter(token => right.has(token)).length
  return shared / Math.max(1, Math.min(left.size, right.size))
}

export function isTemplateRepeat(candidate: string, recent: string[], threshold = 0.62): boolean {
  return recent.some(previous => similarity(candidate, previous) >= threshold)
}

export function chooseReplyAngle(input: { recentAngles?: ReplyAngle[]; hasVisualEvidence: boolean; hasStory: boolean; needsChoice: boolean }): ReplyAngle {
  const available: ReplyAngle[] = [
    ...(input.hasVisualEvidence ? ['evidence' as const] : []),
    ...(input.hasStory ? ['story' as const, 'emotion' as const] : []),
    ...(input.needsChoice ? ['agency' as const] : []),
    'play',
  ]
  const recent = new Set(input.recentAngles ?? [])
  return available.find(angle => !recent.has(angle)) ?? available[0] ?? 'evidence'
}

export function rotateReplyCandidates(candidates: ReplyCandidate[], recent: string[]): ReplyCandidate[] {
  return candidates
    .map(candidate => ({ ...candidate, score: candidate.score - (isTemplateRepeat(candidate.text, recent) ? 100 : 0) }))
    .sort((a, b) => b.score - a.score)
}
