export type ClarifyDecision = { ask: boolean; reason: 'missing_evidence' | 'conflicting_signal' | 'author_correction' | 'none'; prompt: string }

export function clarificationDecision(input: { visualGrounded?: boolean; visualDetailCount?: number; candidate?: string; correctionCount?: number; confidence?: number }, locale: 'zh' | 'en'): ClarifyDecision {
  if ((input.correctionCount ?? 0) > 0 && (input.visualDetailCount ?? 0) === 0) return {
    ask: true,
    reason: 'author_correction',
    prompt: locale === 'en' ? 'I want to follow your correction. Which part should I look at first?' : '我想先按你的更正来理解。你希望我先看哪一处？',
  }
  if (input.visualGrounded !== true && (input.visualDetailCount ?? 0) < 1) return {
    ask: true,
    reason: 'missing_evidence',
    prompt: locale === 'en' ? 'I do not have a reliable visual detail yet. What should I notice?' : '我还没有足够可靠的画面细节。你希望我先留意什么？',
  }
  if ((input.confidence ?? 1) < 0.4 && input.candidate) return {
    ask: true,
    reason: 'conflicting_signal',
    prompt: locale === 'en' ? `Could you name what “${input.candidate}” is in your words?` : `你愿意用自己的话说说「${input.candidate}」是什么吗？`,
  }
  return { ask: false, reason: 'none', prompt: '' }
}
