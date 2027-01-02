import type { ProductPlanId } from '../account-entitlements'

export type PendingCheckoutCadence = 'monthly' | 'annual'
export type PendingCheckout = {
  version: 1
  planId: Exclude<ProductPlanId, 'free'>
  cadence: PendingCheckoutCadence
  state: 'awaiting_account' | 'ready_to_resume'
  createdAt: number
  updatedAt: number
  requestId?: string
}

export const PENDING_CHECKOUT_STORAGE_KEY = 'tugele-pending-checkout-v1'
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000
const paidPlans = new Set<ProductPlanId>(['gentle', 'deep'])

export function createPendingCheckout(planId: string, cadence: string, now = Date.now()): PendingCheckout | null {
  if (!paidPlans.has(planId as ProductPlanId)) return null
  return {
    version: 1,
    planId: planId as Exclude<ProductPlanId, 'free'>,
    cadence: cadence === 'annual' ? 'annual' : 'monthly',
    state: 'awaiting_account',
    createdAt: now,
    updatedAt: now,
    requestId: crypto.randomUUID(),
  }
}

export function savePendingCheckout(value: PendingCheckout, storage?: Storage | null) {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : null)
  if (!target) return
  target.setItem(PENDING_CHECKOUT_STORAGE_KEY, JSON.stringify(value))
}

export function readPendingCheckout(storage?: Storage | null, now = Date.now()): PendingCheckout | null {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : null)
  if (!target) return null
  try {
    const value = JSON.parse(target.getItem(PENDING_CHECKOUT_STORAGE_KEY) || 'null') as Partial<PendingCheckout> | null
    if (
      value?.version !== 1 || !paidPlans.has(value.planId as ProductPlanId) ||
      (value.cadence !== 'monthly' && value.cadence !== 'annual') ||
      (value.state !== 'awaiting_account' && value.state !== 'ready_to_resume') ||
      !Number.isFinite(value.createdAt) || !Number.isFinite(value.updatedAt)
    ) return null
    if (now - Number(value.updatedAt) > MAX_AGE_MS) {
      target.removeItem(PENDING_CHECKOUT_STORAGE_KEY)
      return null
    }
    return value as PendingCheckout
  } catch {
    return null
  }
}

export function ensurePendingCheckoutRequestId(value: PendingCheckout, now = Date.now()): PendingCheckout {
  if (value.requestId) return value
  return { ...value, requestId: crypto.randomUUID(), updatedAt: now }
}

export function markPendingCheckoutReady(storage?: Storage | null, now = Date.now()): PendingCheckout | null {
  const current = readPendingCheckout(storage, now)
  if (!current) return null
  const next: PendingCheckout = { ...ensurePendingCheckoutRequestId(current, now), state: 'ready_to_resume', updatedAt: now }
  savePendingCheckout(next, storage)
  return next
}

export function clearPendingCheckout(storage?: Storage | null) {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : null)
  target?.removeItem(PENDING_CHECKOUT_STORAGE_KEY)
}
