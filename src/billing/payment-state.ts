export type PaymentState = 'created' | 'pending' | 'paid' | 'failed' | 'refunded' | 'canceled'
export type PaymentEventKind = 'checkout_created' | 'payment_pending' | 'payment_succeeded' | 'payment_failed' | 'payment_refunded' | 'checkout_canceled'

export type PaymentRecord = {
  id: string
  accountId: string
  state: PaymentState
  amountCents: number
  currency: string
  provider: string
  providerRef: string | null
  occurredAt: number
  updatedAt: number
}

export type PaymentEvent = {
  id: string
  paymentId: string
  kind: PaymentEventKind
  occurredAt: number
  providerRef?: string | null
}

const targetByEvent: Record<PaymentEventKind, PaymentState> = {
  checkout_created: 'created',
  payment_pending: 'pending',
  payment_succeeded: 'paid',
  payment_failed: 'failed',
  payment_refunded: 'refunded',
  checkout_canceled: 'canceled',
}

const transitions: Record<PaymentState, ReadonlySet<PaymentState>> = {
  created: new Set(['created', 'pending', 'paid', 'failed', 'canceled']),
  pending: new Set(['pending', 'paid', 'failed', 'canceled']),
  paid: new Set(['paid', 'refunded']),
  failed: new Set(['failed', 'paid']),
  refunded: new Set(['refunded']),
  canceled: new Set(['canceled']),
}

export function applyPaymentEvent(record: PaymentRecord, event: PaymentEvent, now = Date.now()): { record: PaymentRecord; applied: boolean; reason?: string } {
  if (event.paymentId !== record.id) return { record, applied: false, reason: 'payment_mismatch' }
  if (event.occurredAt < record.occurredAt) return { record, applied: false, reason: 'stale_event' }
  const target = targetByEvent[event.kind]
  if (!transitions[record.state].has(target)) return { record, applied: false, reason: 'invalid_transition' }
  return {
    record: {
      ...record,
      state: target,
      providerRef: event.providerRef ?? record.providerRef,
      occurredAt: event.occurredAt,
      updatedAt: now,
    },
    applied: true,
  }
}
