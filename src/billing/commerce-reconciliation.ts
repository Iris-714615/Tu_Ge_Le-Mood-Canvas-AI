export type CommerceEvent = {
  id: string
  checkoutKey: string
  type: 'payment_succeeded' | 'payment_failed' | 'refund_issued' | 'subscription_cancelled'
  amountCents: number
  createdAt: number
}

export type ReconciledCommerce = {
  paid: boolean
  refunded: boolean
  cancelled: boolean
  netCents: number
  appliedEventIds: string[]
}

export function reconcileCommerce(events: CommerceEvent[]): ReconciledCommerce {
  const seen = new Set<string>()
  const applied = events.filter(event => {
    if (seen.has(event.id)) return false
    seen.add(event.id)
    return true
  }).sort((a, b) => a.createdAt - b.createdAt)
  return {
    paid: applied.some(event => event.type === 'payment_succeeded'),
    refunded: applied.some(event => event.type === 'refund_issued'),
    cancelled: applied.some(event => event.type === 'subscription_cancelled'),
    netCents: applied.reduce((sum, event) => sum + (event.type === 'payment_succeeded' ? event.amountCents : event.type === 'refund_issued' ? -event.amountCents : 0), 0),
    appliedEventIds: applied.map(event => event.id),
  }
}
