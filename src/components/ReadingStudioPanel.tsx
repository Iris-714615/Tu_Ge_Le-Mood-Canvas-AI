import { useMemo } from 'react'
import type { ProductLocale } from '../product-locale'
import { buildReadingPlan, evidenceScore, normalizeEvidence } from '../billing/reading-experience'
import { inferEmotionNeed } from '../billing/emotion-needs'
import { chooseReplyAngle, type ReplyAngle } from '../billing/reply-variation'

type PanelReply = {
  seen?: string
  story?: string
  observationBasis?: 'model' | 'pixels' | 'author'
  qualitySignals?: { visualDetails?: { text: string; mentioned?: boolean }[]; emotionCoverage?: number; visualGrounded?: boolean }
  replyAngle?: string
}

type ReadingStudioPanelProps = {
  locale: ProductLocale
  reply: PanelReply
  recentAngles?: ReplyAngle[]
  onChoose?: (angle: ReplyAngle) => void
}

const angleLabels = {
  zh: { evidence: '画面证据', story: '你的原话', emotion: '情绪需要', agency: '下一步选择', play: '轻一点玩' },
  en: { evidence: 'Visual evidence', story: 'Your words', emotion: 'Emotional need', agency: 'Next choice', play: 'A lighter way in' },
} as const

export function ReadingStudioPanel({ locale, reply, recentAngles = [], onChoose }: ReadingStudioPanelProps) {
  const view = useMemo(() => {
    const visual = reply.qualitySignals?.visualDetails?.filter(item => item.mentioned).map(item => item.text) ?? []
    const evidence = normalizeEvidence({ visual, author: reply.story ? [reply.story] : [], uncertainty: reply.qualitySignals?.visualGrounded === false ? ['low_visual_grounding'] : [] })
    const plan = buildReadingPlan({ story: reply.story, corrections: [] })
    const score = evidenceScore(evidence, plan)
    const need = inferEmotionNeed(reply.story ? [{ label: reply.story, intensity: 1, source: 'author' }] : [], locale)
    const angle = chooseReplyAngle({ recentAngles, hasVisualEvidence: evidence.visual.length > 0, hasStory: Boolean(reply.story), needsChoice: true })
    return { evidence, plan, score, need, angle }
  }, [locale, recentAngles, reply])
  const copy = locale === 'en'
    ? { title: 'Reading studio', subtitle: 'A transparent map of what the reply used', observed: 'Observed', need: 'What you may need', next: 'Choose where to go next', confidence: 'grounding', clarify: 'I will ask before I interpret meaning.' }
    : { title: '读画工作台', subtitle: '把这封回信用到的依据摊开给你看', observed: '我核对到的', need: '你可能需要的', next: '接下来你想往哪里走', confidence: '依据度', clarify: '我会先确认，再解释含义。' }
  return <section className="reading-studio" aria-label={copy.title}>
    <div className="reading-studio-head"><div><span>{copy.title}</span><small>{copy.subtitle}</small></div><strong>{view.score}% <em>{copy.confidence}</em></strong></div>
    <div className="reading-studio-grid">
      <div className="reading-studio-block"><small>{copy.observed}</small>{view.evidence.visual.length ? <ul>{view.evidence.visual.slice(0, 3).map(item => <li key={item}>{item}</li>)}</ul> : <p>{copy.clarify}</p>}</div>
      <div className="reading-studio-block"><small>{copy.need}</small><strong>{view.need.label}</strong><p>{view.need.action}</p></div>
    </div>
    <div className="reading-studio-next"><small>{copy.next}</small><div>{(['evidence', 'story', 'emotion', 'agency', 'play'] as ReplyAngle[]).map(angle => <button type="button" key={angle} className={angle === view.angle ? 'is-suggested' : ''} onClick={() => onChoose?.(angle)}>{angleLabels[locale][angle]}</button>)}</div></div>
  </section>
}

