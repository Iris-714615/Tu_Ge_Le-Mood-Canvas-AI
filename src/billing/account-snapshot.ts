export type AccountSnapshot = {
  signedIn: boolean
  planId: string
  credits: number
  consumedCredits: number
  trialActive: boolean
  status: 'trial' | 'paid' | 'expired'
  nextAction: 'draw' | 'sign_in' | 'choose_plan' | 'renew'
}

export function createAccountSnapshot(input: {
  signedIn: boolean
  planId?: string | null
  credits?: number | null
  consumedCredits?: number | null
  trialActive?: boolean
  now?: number
}): AccountSnapshot {
  const planId = input.planId || 'free'
  const credits = Math.max(0, Number.isFinite(input.credits) ? Number(input.credits) : 0)
  const consumedCredits = Math.max(0, Number.isFinite(input.consumedCredits) ? Number(input.consumedCredits) : 0)
  const trialActive = Boolean(input.trialActive)
  const paid = planId !== 'free'
  const status = paid ? 'paid' : trialActive ? 'trial' : 'expired'
  const nextAction = credits > 0 ? 'draw' : !input.signedIn ? 'sign_in' : paid ? 'renew' : 'choose_plan'
  return { signedIn: input.signedIn, planId, credits, consumedCredits, trialActive, status, nextAction }
}
