export type ArtworkSnapshot = {
  id: number
  title: string
  mood?: string
  palette?: { name: string; share: number }[]
  description?: string
  note?: string
  createdAt?: number
}

export type ArtworkDelta = {
  fromId: number
  toId: number
  moodChanged: boolean
  paletteShift: string[]
  storyShift: 'deeper' | 'lighter' | 'different' | 'unknown'
  prompt: string
}

export function compareArtworkSnapshots(from: ArtworkSnapshot, to: ArtworkSnapshot, language: 'zh' | 'en' = 'zh'): ArtworkDelta {
  const oldPalette = new Map((from.palette ?? []).map(item => [item.name, item.share]))
  const paletteShift = (to.palette ?? []).filter(item => Math.abs(item.share - (oldPalette.get(item.name) ?? 0)) >= 8).map(item => item.name).slice(0, 4)
  const oldText = `${from.mood ?? ''} ${from.note ?? ''}`.length
  const newText = `${to.mood ?? ''} ${to.note ?? ''}`.length
  const storyShift: ArtworkDelta['storyShift'] = !from.note && to.note ? 'deeper' : oldText && newText < oldText ? 'lighter' : from.mood !== to.mood ? 'different' : 'unknown'
  const prompt = language === 'en'
    ? storyShift === 'deeper' ? 'What became easier to say in this drawing?' : 'What changed for you between these two drawings?'
    : storyShift === 'deeper' ? '这一次，哪句话比上一次更容易说出口？' : '从上一幅到这一幅，你觉得自己变了哪一点？'
  return { fromId: from.id, toId: to.id, moodChanged: from.mood !== to.mood, paletteShift, storyShift, prompt }
}

export function buildArtworkTimeline(cards: ArtworkSnapshot[], limit = 12) {
  return [...cards].sort((a, b) => (a.createdAt ?? a.id) - (b.createdAt ?? b.id)).slice(-limit)
}
