import { creditsForPeriod, planById, TRIAL_DAYS } from '../account-entitlements'
import type { D1DatabaseLike } from '../kernel/runtime-config'
import { ensureAccountTrial, readAccountEntitlement } from '../account-entitlements-server'

export function reversalKey(key: string) {
  return key.startsWith('billing-grant:') ? `billing-revoke:${key.slice('billing-grant:'.length)}` : `billing-revoke:${key}`
}

// Only the statement that inserted this unique event ID can change the balance.
// D1 executes the batch in one transaction, including on parallel delivery.
export async function grantAccountEntitlementForBillingCycle(db: D1DatabaseLike, input: {
  userId: string
  planId: string
  idempotencyKey: string
  subscriptionId?: string | null
  cadence?: 'monthly' | 'annual'
  confirmed?: boolean
  activeUntil?: number | null
  now?: number
}) {
  const { userId, idempotencyKey: key, subscriptionId, now = Date.now() } = input
  const plan = planById(input.planId)
  if (plan.id === 'free' || plan.id !== input.planId) throw new Error('paid_plan_required')
  if (!await ensureAccountTrial(db, userId, now)) throw new Error('entitlement_unavailable')
  const units = creditsForPeriod(plan, input.cadence ?? 'monthly')
  const until = new Date(input.activeUntil ?? now + (input.cadence === 'annual' ? 365 : 31) * 86_400_000).toISOString()
  const updated = new Date(now).toISOString()
  const id = crypto.randomUUID()
  await db.batch([
    db.prepare(`INSERT INTO app_credit_events (id, user_id, idempotency_key, kind, units, balance_after, created_at)
      SELECT ?, user_id, ?, 'grant', ?, credits + ?, ? FROM app_entitlements WHERE user_id = ?
      AND NOT EXISTS (SELECT 1 FROM app_credit_events WHERE user_id = ? AND kind = 'revoke' AND idempotency_key IN (?, ?))
      ON CONFLICT(user_id, idempotency_key) DO NOTHING`)
      .bind(id, key, units, units, updated, userId, userId, reversalKey(key), subscriptionId ? `billing-subscription-revoke:${subscriptionId}` : null),
    db.prepare(`INSERT INTO app_credit_lots (grant_id, user_id, subscription_id, plan_id, remaining, valid_until, confirmed)
      SELECT id, user_id, ?, ?, units, ?, ? FROM app_credit_events WHERE id = ?`)
      .bind(subscriptionId ?? null, plan.id, until, Number(Boolean(input.confirmed)), id),
    // A later invoice can correct the estimated checkout expiry, but a replay
    // must never change a confirmed date, add units or resurrect a revoked lot.
    db.prepare(`UPDATE app_credit_lots SET valid_until = ?, confirmed = 1 WHERE ? = 1 AND confirmed = 0
      AND revoked_by IS NULL AND user_id = ? AND subscription_id IS ? AND plan_id = ?
      AND grant_id = (SELECT id FROM app_credit_events WHERE user_id = ? AND idempotency_key = ? AND units = ?)`)
      .bind(until, Number(Boolean(input.confirmed)), userId, subscriptionId ?? null, plan.id, userId, key, units),
    db.prepare(`UPDATE app_entitlements SET credits = credits + g.units, granted_credits = granted_credits + g.units,
      trial_ends_at = NULL, updated_at = ? FROM app_credit_events g WHERE app_entitlements.user_id = ? AND g.id = ?`)
      .bind(updated, userId, id),
    db.prepare(`UPDATE app_entitlements SET plan_id = l.plan_id, active_until = l.valid_until FROM
      (SELECT plan_id, valid_until FROM app_credit_lots WHERE user_id = ? AND revoked_by IS NULL
        ORDER BY valid_until DESC, grant_id DESC LIMIT 1) l
      WHERE user_id = ? AND EXISTS (SELECT 1 FROM app_credit_events g JOIN app_credit_lots lot ON lot.grant_id = g.id
        WHERE g.user_id = ? AND g.idempotency_key = ? AND lot.revoked_by IS NULL)`)
      .bind(userId, userId, userId, key),
  ])
  const row = await db.prepare(`SELECT g.id, g.units FROM app_credit_events g JOIN app_credit_lots l ON g.id = l.grant_id
    WHERE g.user_id = ? AND g.idempotency_key = ? AND g.kind = 'grant' AND l.plan_id = ? AND l.subscription_id IS ? AND g.units = ?`).bind(userId, key, plan.id, subscriptionId ?? null, units).first<{ id: string; units: number }>()
  if (!row) throw new Error('grant_blocked_or_unavailable')
  return { entitlement: await readAccountEntitlement(db, userId), replayed: row.id !== id, granted: row.id === id, units: row.units }
}

export async function grantAccountEntitlementForOrder(db: D1DatabaseLike, input: {
  userId: string
  orderId: string
  planId: string
  cadence: 'monthly' | 'annual'
  subscriptionId?: string | null
  now?: number
}) {
  const now = input.now ?? Date.now()
  return grantAccountEntitlementForBillingCycle(db, {
    ...input, idempotencyKey: `billing-grant:${input.orderId}`,
    activeUntil: now + (input.cadence === 'annual' ? 365 : 31) * 86_400_000, now,
  })
}

// Refunds and cancellation share a ledger. Exclude already reversed grants,
// and leave a zero-unit marker if the refund wins the race with settlement.
async function reverseGrants(db: D1DatabaseLike, input: {
  userId: string; grantKey: string | null; subscriptionId?: string | null; endSubscription?: boolean; provider?: string; now?: number
}) {
  const { userId, grantKey, subscriptionId, endSubscription = false, now = Date.now() } = input
  if (!await ensureAccountTrial(db, userId, now)) throw new Error('entitlement_unavailable')
  const id = crypto.randomUUID()
  const updated = new Date(now).toISOString()
  const stopKey = subscriptionId ? `billing-subscription-revoke:${subscriptionId}` : null
  const key = endSubscription && stopKey ? stopKey : reversalKey(grantKey ?? '')
  const prefix = endSubscription ? `billing-cycle:${input.provider ?? 'stripe'}:${subscriptionId}:` : null
  const unmapped = await db.prepare(`SELECT 1 FROM app_credit_events g WHERE g.user_id = ? AND g.kind = 'grant'
    AND (g.idempotency_key = ? OR instr(g.idempotency_key, ?) = 1)
    AND NOT EXISTS (SELECT 1 FROM app_credit_lots l WHERE l.grant_id = g.id) LIMIT 1`)
    .bind(userId, grantKey, prefix).first()
  if (unmapped) throw new Error('legacy_grant_requires_reconciliation')
  await db.batch([
    db.prepare(`INSERT INTO app_credit_events (id, user_id, idempotency_key, kind, units, balance_after, created_at)
      SELECT ?, user_id, ?, 'revoke', delta, credits - delta, ? FROM (
        SELECT user_id, credits, COALESCE((SELECT SUM(l.remaining) FROM app_credit_lots l
          JOIN app_credit_events g ON g.id = l.grant_id WHERE l.user_id = e.user_id AND l.revoked_by IS NULL
          AND (g.idempotency_key = ? OR instr(g.idempotency_key, ?) = 1)), 0) AS delta
        FROM app_entitlements e WHERE user_id = ?
      ) WHERE credits >= delta ON CONFLICT(user_id, idempotency_key) DO NOTHING`)
      .bind(id, key, updated, grantKey, prefix, userId),
    db.prepare(`UPDATE app_credit_lots SET revoked_by = ?, remaining = 0 WHERE user_id = ? AND revoked_by IS NULL
      AND grant_id IN (SELECT id FROM app_credit_events WHERE user_id = ? AND kind = 'grant'
        AND (idempotency_key = ? OR instr(idempotency_key, ?) = 1))
      AND EXISTS (SELECT 1 FROM app_credit_events WHERE id = ?)`)
      .bind(id, userId, userId, grantKey, prefix, id),
    db.prepare(`UPDATE app_entitlements SET credits = r.balance_after, granted_credits = granted_credits - r.units,
      updated_at = ? FROM app_credit_events r WHERE app_entitlements.user_id = ? AND r.id = ?`)
      .bind(updated, userId, id),
    db.prepare(`UPDATE app_entitlements SET (plan_id, active_until, trial_ends_at) = (
      SELECT COALESCE(l.plan_id, 'free'), COALESCE(l.valid_until, t.ends), CASE WHEN l.plan_id IS NULL THEN t.ends END
      FROM (SELECT strftime('%Y-%m-%dT%H:%M:%fZ', trial_started_at, ?) AS ends) t
      LEFT JOIN (SELECT plan_id, valid_until FROM app_credit_lots WHERE user_id = ? AND revoked_by IS NULL
        ORDER BY valid_until DESC, grant_id DESC LIMIT 1) l ON 1 = 1)
      WHERE user_id = ? AND EXISTS (SELECT 1 FROM app_credit_lots WHERE revoked_by = ?)`)
      .bind(`+${TRIAL_DAYS} days`, userId, userId, id),
  ])
  const row = await db.prepare("SELECT id, units FROM app_credit_events WHERE user_id = ? AND idempotency_key = ? AND kind = 'revoke'").bind(userId, key).first<{ id: string; units: number }>()
  if (!row) throw new Error('entitlement_revoke_failed')
  return { entitlement: await readAccountEntitlement(db, userId), replayed: row.id !== id, revoked: row.id === id && row.units > 0, units: row.id === id ? row.units : 0 }
}

export function revokeAccountEntitlementForOrder(db: D1DatabaseLike, input: {
  userId: string; orderId: string; subscriptionId?: string | null; now?: number
}) {
  return reverseGrants(db, { ...input, grantKey: `billing-grant:${input.orderId}` })
}

export function revokeAccountEntitlementForCycle(db: D1DatabaseLike, input: {
  userId: string; grantKey: string; subscriptionId: string; now?: number
}) {
  return reverseGrants(db, input)
}

export function revokeAccountEntitlementForSubscription(db: D1DatabaseLike, input: {
  userId: string; subscriptionId: string; provider?: string; orderId?: string | null; now?: number
}) {
  return reverseGrants(db, { ...input, grantKey: input.orderId ? `billing-grant:${input.orderId}` : null, endSubscription: true })
}
