export type ReplyFeedback = {
  vision?: 'yes' | 'no'
  emotion?: 'yes' | 'no'
  natural?: 'yes' | 'no'
  corrected?: boolean
}

export type QualitySnapshot = {
  sampleSize: number
  visionHitRate: number
  emotionHitRate: number
  naturalRate: number
  correctionRate: number
  nextExperiment: 'more_evidence' | 'deeper_emotion' | 'more_variety' | 'keep'
}

export function summarizeReplyFeedback(items: ReplyFeedback[]): QualitySnapshot {
  const size = items.length
  const rate = (key: keyof ReplyFeedback) => size ? Math.round((items.filter(item => item[key] === 'yes').length / size) * 100) : 0
  const correctionRate = size ? Math.round((items.filter(item => item.corrected).length / size) * 100) : 0
  const visionHitRate = rate('vision')
  const emotionHitRate = rate('emotion')
  const naturalRate = rate('natural')
  const nextExperiment = visionHitRate < 65 ? 'more_evidence' : emotionHitRate < 65 ? 'deeper_emotion' : naturalRate < 65 ? 'more_variety' : 'keep'
  return { sampleSize: size, visionHitRate, emotionHitRate, naturalRate, correctionRate, nextExperiment }
}
