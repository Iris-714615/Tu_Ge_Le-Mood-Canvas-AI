export type CheckoutState = 'idle' | 'started' | 'awaiting_payment' | 'succeeded' | 'failed' | 'cancelled'

export type CheckoutAttempt = {
  idempotencyKey: string
  planId: string
  cadence: 'monthly' | 'annual'
  state: CheckoutState
  attempts: number
  lastError?: string
  updatedAt: number
}

const transitions: Record<CheckoutState, CheckoutState[]> = {
  idle: ['started'],
  started: ['awaiting_payment', 'failed', 'cancelled'],
  awaiting_payment: ['succeeded', 'failed', 'cancelled'],
  succeeded: [],
  failed: ['started', 'cancelled'],
  cancelled: ['started'],
}

export function beginCheckout(planId: string, cadence: 'monthly' | 'annual', idempotencyKey: string, now = Date.now()): CheckoutAttempt {
  return { idempotencyKey, planId, cadence, state: 'started', attempts: 1, updatedAt: now }
}

export function transitionCheckout(attempt: CheckoutAttempt, next: CheckoutState, now = Date.now(), error?: string): CheckoutAttempt {
  if (!transitions[attempt.state].includes(next)) throw new Error(`invalid_checkout_transition:${attempt.state}->${next}`)
  return { ...attempt, state: next, attempts: attempt.attempts + (next === 'started' ? 1 : 0), lastError: error, updatedAt: now }
}

export function retryableCheckout(attempt: CheckoutAttempt): boolean {
  return attempt.state === 'failed' && attempt.attempts < 4
}
