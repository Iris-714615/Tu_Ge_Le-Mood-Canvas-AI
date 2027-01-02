// One accepted initial observation includes the first message for the same owner
// and drawing. The component owns the session. Never persist a free allowance.
export type ReadingSession = { owner: string; artwork: number; included: boolean }
export type ReadingCharge = 'reserve' | 'included' | 'rewrite'

export function readingCharge(session: ReadingSession | null, owner: string, artwork: number, words: string, rewrite: boolean): ReadingCharge {
  const current = session?.owner === owner && session.artwork === artwork
  if (current && rewrite) return 'rewrite'
  if (current && session.included && words.trim()) return 'included'
  return 'reserve'
}

// Call only after the reply passed validation, cancellation and deduplication.
export function acceptedReading(session: ReadingSession | null, owner: string, artwork: number, words: string, charge: ReadingCharge): ReadingSession {
  const first = session?.owner !== owner || session.artwork !== artwork
  return { owner, artwork, included: first ? charge === 'reserve' && !words.trim() : session.included && charge !== 'included' }
}
