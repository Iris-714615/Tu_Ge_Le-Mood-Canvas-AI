import { planById, type ProductPlanId } from '../account-entitlements'
import type { D1DatabaseLike } from '../kernel/runtime-config'
import { ensureAccountTrial, readAccountEntitlement } from '../account-entitlements-server'

export async function grantAccountEntitlementForBillingCycle(db: D1DatabaseLike, input: {
  userId: string
  planId: string
  idempotencyKey: string
  activeUntil?: number | null
  now?: number
}) {
  const now = input.now ?? Date.now()
  const replay = await db.prepare('SELECT balance_after, units FROM app_credit_events WHERE user_id = ? AND idempotency_key = ? AND kind = ?').bind(input.userId, input.idempotencyKey, 'grant').first<{ balance_after?: number; units?: number }>()
  if (replay && typeof replay.balance_after === 'number') return { entitlement: await readAccountEntitlement(db, input.userId), replayed: true, granted: false, units: Number(replay.units ?? 0) }
  const plan = planById(input.planId) as { id: ProductPlanId; monthlyCredits: number }
  if (plan.id === 'free') throw new Error('paid_plan_required')
  const current = await ensureAccountTrial(db, input.userId, now)
  if (!current) throw new Error('entitlement_unavailable')
  const grant = plan.monthlyCredits
  const nextBalance = current.credits + grant
  const activeUntil = input.activeUntil ?? (now + 31 * 86_400_000)
  const updated = new Date(now).toISOString()
  const result = await db.prepare(`UPDATE app_entitlements
    SET plan_id = ?, credits = ?, granted_credits = granted_credits + ?, trial_ends_at = NULL, active_until = ?, updated_at = ?
    WHERE user_id = ?`).bind(plan.id, nextBalance, grant, new Date(activeUntil).toISOString(), updated, input.userId).run() as { meta?: { changes?: number } }
  if ((result.meta?.changes ?? 0) < 1) throw new Error('entitlement_update_failed')
  try {
    await db.prepare('INSERT INTO app_credit_events (id, user_id, idempotency_key, kind, units, balance_after, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(crypto.randomUUID(), input.userId, input.idempotencyKey, 'grant', grant, nextBalance, updated).run()
  } catch (error) {
    const winner = await db.prepare('SELECT balance_after, units FROM app_credit_events WHERE user_id = ? AND idempotency_key = ? AND kind = ?').bind(input.userId, input.idempotencyKey, 'grant').first<{ balance_after?: number; units?: number }>()
    if (!winner || typeof winner.balance_after !== 'number') throw error
    await db.prepare(`UPDATE app_entitlements
      SET credits = MAX(0, credits - ?), granted_credits = MAX(0, granted_credits - ?), updated_at = ?
      WHERE user_id = ? AND credits >= ?`).bind(grant, grant, updated, input.userId, grant).run()
    return { entitlement: await readAccountEntitlement(db, input.userId), replayed: true, granted: false, units: Number(winner.units ?? grant) }
  }
  return { entitlement: await readAccountEntitlement(db, input.userId), replayed: false, granted: true, units: grant }
}

export async function grantAccountEntitlementForOrder(db: D1DatabaseLike, input: {
  userId: string
  orderId: string
  planId: string
  cadence: 'monthly' | 'annual'
  now?: number
}) {
  const now = input.now ?? Date.now()
  const activeUntil = now + (input.cadence === 'annual' ? 365 : 31) * 86_400_000
  return grantAccountEntitlementForBillingCycle(db, {
    userId: input.userId,
    planId: input.planId,
    idempotencyKey: `billing-grant:${input.orderId}`,
    activeUntil,
    now,
  })
}

/**
 * Refunds only the unused portion of the grant created by this order.
 * Consumed credits are preserved so a refund can never make the balance negative.
 */
export async function revokeAccountEntitlementForOrder(db: D1DatabaseLike, input: {
  userId: string
  orderId: string
  now?: number
}) {
  const now = input.now ?? Date.now()
  const grantKey = `billing-grant:${input.orderId}`
  const revokeKey = `billing-revoke:${input.orderId}`
  const replay = await db.prepare('SELECT balance_after FROM app_credit_events WHERE user_id = ? AND idempotency_key = ? AND kind = ?').bind(input.userId, revokeKey, 'revoke').first<{ balance_after?: number }>()
  if (replay && typeof replay.balance_after === 'number') return { entitlement: await readAccountEntitlement(db, input.userId), replayed: true, revoked: false, units: 0 }
  const grant = await db.prepare('SELECT units FROM app_credit_events WHERE user_id = ? AND idempotency_key = ? AND kind = ?').bind(input.userId, grantKey, 'grant').first<{ units?: number }>()
  if (!grant || typeof grant.units !== 'number' || grant.units < 0) return { entitlement: await readAccountEntitlement(db, input.userId), replayed: false, revoked: false, units: 0 }
  const current = await ensureAccountTrial(db, input.userId, now)
  if (!current) throw new Error('entitlement_unavailable')
  const units = Math.min(grant.units, Math.max(0, current.credits))
  const nextBalance = current.credits - units
  const updated = new Date(now).toISOString()
  const result = await db.prepare(`UPDATE app_entitlements
    SET credits = ?, granted_credits = MAX(0, granted_credits - ?), updated_at = ?
    WHERE user_id = ? AND credits >= ?`).bind(nextBalance, units, updated, input.userId, units).run() as { meta?: { changes?: number } }
  if ((result.meta?.changes ?? 0) < 1) throw new Error('entitlement_revoke_failed')
  await db.prepare('INSERT INTO app_credit_events (id, user_id, idempotency_key, kind, units, balance_after, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), input.userId, revokeKey, 'revoke', units, nextBalance, updated).run()
  return { entitlement: await readAccountEntitlement(db, input.userId), replayed: false, revoked: true, units }
}

export async function revokeAccountEntitlementForSubscription(db: D1DatabaseLike, input: {
  userId: string
  subscriptionId: string
  orderId?: string | null
  now?: number
}) {
  const now = input.now ?? Date.now()
  const revokeKey = `billing-subscription-revoke:${input.subscriptionId}`
  const replay = await db.prepare('SELECT balance_after FROM app_credit_events WHERE user_id = ? AND idempotency_key = ? AND kind = ?').bind(input.userId, revokeKey, 'revoke').first<{ balance_after?: number }>()
  if (replay && typeof replay.balance_after === 'number') return { entitlement: await readAccountEntitlement(db, input.userId), replayed: true, revoked: false, units: 0 }
  const current = await ensureAccountTrial(db, input.userId, now)
  if (!current) throw new Error('entitlement_unavailable')
  const cyclePattern = `billing-cycle:%:${input.subscriptionId}:%`
  const cycleRows = await db.prepare('SELECT COALESCE(SUM(units), 0) AS units FROM app_credit_events WHERE user_id = ? AND kind = ? AND idempotency_key LIKE ?').bind(input.userId, 'grant', cyclePattern).first<{ units?: number }>()
  const initialGrant = input.orderId ? await db.prepare('SELECT COALESCE(SUM(units), 0) AS units FROM app_credit_events WHERE user_id = ? AND kind = ? AND idempotency_key = ?').bind(input.userId, 'grant', `billing-grant:${input.orderId}`).first<{ units?: number }>() : null
  const units = Math.max(0, Number(cycleRows?.units ?? 0) + Number(initialGrant?.units ?? 0))
  const revokeUnits = Math.min(units, Math.max(0, current.credits))
  const nextBalance = current.credits - revokeUnits
  const updated = new Date(now).toISOString()
  const result = await db.prepare(`UPDATE app_entitlements
    SET plan_id = 'free', credits = ?, granted_credits = MAX(0, granted_credits - ?), active_until = ?, updated_at = ?
    WHERE user_id = ? AND credits >= ?`).bind(nextBalance, revokeUnits, updated, updated, input.userId, revokeUnits).run() as { meta?: { changes?: number } }
  if ((result.meta?.changes ?? 0) < 1) throw new Error('subscription_revoke_failed')
  await db.prepare('INSERT INTO app_credit_events (id, user_id, idempotency_key, kind, units, balance_after, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), input.userId, revokeKey, 'revoke', revokeUnits, nextBalance, updated).run()
  return { entitlement: await readAccountEntitlement(db, input.userId), replayed: false, revoked: true, units: revokeUnits }
}
