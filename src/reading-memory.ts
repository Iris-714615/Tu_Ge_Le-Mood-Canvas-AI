import type { Card, PersonalMeaning } from './archive'

export type MeaningChoice = { key: string; title: string; value: PersonalMeaning; match: boolean }

// Match only user-authored associations on this device. Do not search notes or letters.
export function meaningChoices(cards: readonly Card[], story: string): MeaningChoice[] {
  const normalized = story.normalize('NFKC').toLowerCase()
  const seen = new Set<string>()
  return cards.flatMap(card => (card.personalMeanings ?? []).flatMap(({ subject, meaning }, index) => {
    if (!subject.trim() || !meaning.trim() || subject.length > 24 || meaning.length > 100) return []
    const identity = JSON.stringify([subject, meaning])
    if (seen.has(identity)) return []
    seen.add(identity)
    const term = subject.trim().normalize('NFKC').toLowerCase()
    const match = term.length >= 2 && (/^[a-z0-9 ]+$/.test(term)
      ? new RegExp(`\\b${term}\\b`).test(normalized)
      : normalized.includes(term))
    return [{ key: `${card.id}-${index}`, title: card.title, value: { subject, meaning }, match }]
  })).sort((a, b) => Number(b.match) - Number(a.match))
}

export function selectedMeaning(choices: readonly MeaningChoice[], selection: MeaningChoice | null, story: string, correcting: boolean) {
  if (!selection || correcting || !story.trim()) return null
  return choices.find(item => item.key === selection.key && item.value.subject === selection.value.subject && item.value.meaning === selection.value.meaning)?.value ?? null
}
