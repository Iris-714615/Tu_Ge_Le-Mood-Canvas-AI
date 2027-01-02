import type { ProductLocale } from '../product-locale'

type PanelReply = {
  story: string
  paused?: boolean
  observationOnly?: boolean
  qualitySignals?: { emotionClauseMap?: { term: string; degree: string; clause: string }[] }
}

// The user can inspect the original clauses. No inferred need or numerical confidence.
export function ReadingStudioPanel({ locale, reply }: { locale: ProductLocale; reply: PanelReply }) {
  if (!reply.story || reply.paused || reply.observationOnly) return null
  const clauses = [...new Set((reply.qualitySignals?.emotionClauseMap ?? [])
    .filter(item => item.term && item.clause.includes(item.degree + item.term) && reply.story.includes(item.clause))
    .map(item => item.clause))].slice(0, 3)
  if (!clauses.length) return null
  return <details className="reading-studio reading-sources">
    <summary>{locale === 'en' ? 'Feelings in your own words' : '你亲口说出的感受'} · {clauses.length}</summary>
    {clauses.map(clause => <q key={clause}>{clause}</q>)}
    <small>{locale === 'en' ? 'Taken from this message only. Colors and shapes do not tell me how you feel.' : '只摘自你刚才写的话。颜色和形状本身无法说明你的心情。'}</small>
  </details>
}
