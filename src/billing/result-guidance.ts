export type ResultNudgeInput = {
  clarify?: boolean
  visualDetailCount?: number
  emotionCoverage?: number
  correctionCount?: number
}

export function resultNudge(input: ResultNudgeInput, locale: 'zh' | 'en'): string {
  if (input.clarify) return locale === 'en' ? 'Tell me one detail you want me to notice, and I will look again.' : '告诉我一个你希望我留意的细节，我会重新看。'
  if ((input.visualDetailCount ?? 0) < 1) return locale === 'en' ? 'What is the one mark you most want me to notice?' : '这幅画里，你最希望我先看见哪一笔？'
  if ((input.emotionCoverage ?? 0) < 1) return locale === 'en' ? 'What feeling was closest while you were drawing this?' : '画这幅画时，哪一种感受离你最近？'
  if ((input.correctionCount ?? 0) > 0) return locale === 'en' ? 'You can add one more correction, and I will keep that meaning with this drawing.' : '你还可以补充一条更正，我会把这个含义和这幅画一起记住。'
  return locale === 'en' ? 'If you want, add one small detail and let us stay with it.' : '如果你愿意，再添一个小细节，我们继续从这里聊。'
}
