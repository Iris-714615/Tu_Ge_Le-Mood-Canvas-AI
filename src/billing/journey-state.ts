export type JourneyStage = 'welcome' | 'draw' | 'story' | 'read' | 'continue' | 'save'

export type JourneyState = {
  stage: JourneyStage
  completed: JourneyStage[]
  firstValueSeen: boolean
  lastChangedAt: number
}

export function createJourney(now = Date.now()): JourneyState {
  return { stage: 'welcome', completed: [], firstValueSeen: false, lastChangedAt: now }
}

export function advanceJourney(state: JourneyState, event: 'started' | 'marked' | 'wrote' | 'read' | 'continued' | 'saved', now = Date.now()): JourneyState {
  const next: Record<typeof event, JourneyStage> = { started: 'draw', marked: 'story', wrote: 'read', read: 'continue', continued: 'save', saved: 'save' }
  const stage = next[event]
  const completed = Array.from(new Set([...state.completed, state.stage, ...(event === 'read' ? ['read' as const] : [])]))
  return { stage, completed, firstValueSeen: state.firstValueSeen || event === 'read', lastChangedAt: now }
}

export function journeyProgress(state: JourneyState): number {
  const order: JourneyStage[] = ['welcome', 'draw', 'story', 'read', 'continue', 'save']
  const index = Math.max(0, order.indexOf(state.stage))
  return Math.round((index / (order.length - 1)) * 100)
}

export function shouldInviteSignIn(state: JourneyState, signedIn: boolean): boolean {
  return !signedIn && state.firstValueSeen && (state.stage === 'continue' || state.stage === 'save')
}
