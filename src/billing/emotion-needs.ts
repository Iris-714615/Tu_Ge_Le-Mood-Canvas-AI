export type EmotionNeed = 'rest' | 'companionship' | 'clarity' | 'agency' | 'play' | 'witness'

export type EmotionSignal = {
  label: string
  intensity: number
  source: 'author' | 'choice' | 'model'
}

const needs: Record<EmotionNeed, { zh: string; en: string; actionZh: string; actionEn: string }> = {
  rest: { zh: '先松一口气', en: 'a little rest', actionZh: '让回应先变得轻一点，不急着解释。', actionEn: 'Let the response become lighter before explaining anything.' },
  companionship: { zh: '被陪着看见', en: 'to feel accompanied', actionZh: '先回应你正在经历的事，再问是否愿意继续。', actionEn: 'Acknowledge what you are living through before inviting more.' },
  clarity: { zh: '把混乱理出一条线', en: 'a clearer thread', actionZh: '把画面事实、你的原话和我的猜测分开。', actionEn: 'Separate visual facts, your words and my guesses.' },
  agency: { zh: '重新拿回一点选择', en: 'a sense of choice', actionZh: '给你两个可选方向，由你决定继续哪个。', actionEn: 'Offer two directions and let you choose where to go.' },
  play: { zh: '留一点玩心', en: 'a little play', actionZh: '邀请一个没有正确答案的小动作。', actionEn: 'Offer one small action with no right answer.' },
  witness: { zh: '有人认真听见', en: 'to be witnessed', actionZh: '复述你说过的具体词，不用更大的结论盖住它。', actionEn: 'Reflect the exact words you used without covering them with a bigger conclusion.' },
}

const aliases: Array<[RegExp, EmotionNeed]> = [
  [/疲惫|累|撑不住|筋疲力尽|exhausted|tired|drained/i, 'rest'],
  [/孤单|想念|一个人|陪|lonely|miss|alone/i, 'companionship'],
  [/迷茫|乱|不知道|纠结|confused|lost|unclear/i, 'clarity'],
  [/无力|被推着|没得选|stuck|powerless|choice/i, 'agency'],
  [/开心|好玩|轻松|惊喜|playful|fun|joy/i, 'play'],
]

export function inferEmotionNeed(signals: EmotionSignal[], language: 'zh' | 'en' = 'zh'): { need: EmotionNeed; label: string; action: string; confidence: number } {
  const scores = new Map<EmotionNeed, number>()
  for (const signal of signals) {
    const match = aliases.find(([pattern]) => pattern.test(signal.label))
    const need = match?.[1] ?? (signal.source === 'author' ? 'witness' : 'clarity')
    scores.set(need, (scores.get(need) ?? 0) + Math.max(0.1, Math.min(1, signal.intensity)))
  }
  const winner = [...scores.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'witness'
  const total = [...scores.values()].reduce((sum, value) => sum + value, 0) || 1
  const item = needs[winner]
  return { need: winner, label: language === 'en' ? item.en : item.zh, action: language === 'en' ? item.actionEn : item.actionZh, confidence: Math.round(((scores.get(winner) ?? 0) / total) * 100) }
}

export function needsForFeeling(feeling: string, language: 'zh' | 'en' = 'zh') {
  return inferEmotionNeed([{ label: feeling, intensity: 1, source: 'choice' }], language)
}
