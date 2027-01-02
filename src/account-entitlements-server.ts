import { TRIAL_CREDITS, TRIAL_DAYS, type ProductEntitlement, type ProductPlanId } from './account-entitlements'
import type { D1DatabaseLike } from './kernel/runtime-config'

type EntitlementRow = Record<string, unknown>

function epoch(value: unknown) {
  if (typeof value !== 'string') return null
  const time = Date.parse(value)
  return Number.isFinite(time) ? time : null
}

function mapRow(row: EntitlementRow | null, ownerId: string): ProductEntitlement | null {
  if (!row) return null
  return {
    ownerId,
    planId: (typeof row.plan_id === 'string' ? row.plan_id : 'free') as ProductPlanId,
    credits: Number(row.credits ?? 0),
    grantedCredits: Number(row.granted_credits ?? 0),
    consumedCredits: Number(row.consumed_credits ?? 0),
    trialStartedAt: epoch(row.trial_started_at),
    trialEndsAt: epoch(row.trial_ends_at),
    activeUntil: epoch(row.active_until),
    updatedAt: epoch(row.updated_at) ?? Date.now(),
    version: 1,
  }
}

export async function readAccountEntitlement(db: D1DatabaseLike, userId: string) {
  const row = await db.prepare('SELECT user_id, plan_id, credits, granted_credits, consumed_credits, trial_started_at, trial_ends_at, active_until, updated_at FROM app_entitlements WHERE user_id = ?').bind(userId).first<EntitlementRow>()
  return mapRow(row, userId)
}

export async function ensureAccountTrial(db: D1DatabaseLike, userId: string, now = Date.now()) {
  const existing = await readAccountEntitlement(db, userId)
  if (existing) return existing
  const started = new Date(now).toISOString()
  const ends = new Date(now + TRIAL_DAYS * 86_400_000).toISOString()
  await db.prepare(`INSERT OR IGNORE INTO app_entitlements
    (user_id, plan_id, credits, granted_credits, consumed_credits, trial_started_at, trial_ends_at, active_until, created_at, updated_at)
    VALUES (?, 'free', ?, ?, 0, ?, ?, ?, ?, ?)`)
    .bind(userId, TRIAL_CREDITS, TRIAL_CREDITS, started, ends, ends, started, started).run()
  return (await readAccountEntitlement(db, userId)) ?? null
}

export async function consumeAccountCredits(db: D1DatabaseLike, userId: string, units: number, idempotencyKey: string, now = Date.now()) {
  if (!Number.isSafeInteger(units) || units < 1 || !idempotencyKey || idempotencyKey.startsWith('billing-') || idempotencyKey.endsWith(':release')) throw new Error('invalid_reservation')
  await ensureAccountTrial(db, userId, now)
  const id = crypto.randomUUID()
  const updated = new Date(now).toISOString()
  await db.batch([
    db.prepare(`INSERT INTO app_credit_events (id, user_id, idempotency_key, kind, units, balance_after, created_at)
      SELECT ?, user_id, ?, 'consume', ?, credits - ?, ? FROM app_entitlements
      WHERE user_id = ? AND credits >= ? AND active_until > ?
      ON CONFLICT(user_id, idempotency_key) DO NOTHING`).bind(id, idempotencyKey, units, units, updated, userId, units, updated),
    // Allocate paid credits by earliest expiry. Any unallocated remainder is
    // the trial or legacy balance and is never reclaimed by a new refund.
    db.prepare(`INSERT INTO app_credit_allocations (consume_id, grant_id, units)
      SELECT ?, grant_id, MIN(remaining, ? - prior) FROM (
        SELECT grant_id, remaining, SUM(remaining) OVER (ORDER BY valid_until, grant_id) - remaining AS prior
        FROM app_credit_lots WHERE user_id = ? AND revoked_by IS NULL AND remaining > 0
      ) WHERE prior < ? AND EXISTS (SELECT 1 FROM app_credit_events WHERE id = ?)`)
      .bind(id, units, userId, units, id),
    db.prepare(`UPDATE app_credit_lots SET remaining = remaining - a.units FROM app_credit_allocations a
      WHERE a.grant_id = app_credit_lots.grant_id AND a.consume_id = ?`).bind(id),
    db.prepare(`UPDATE app_entitlements SET credits = credits - ?, consumed_credits = consumed_credits + ?, updated_at = ?
      WHERE user_id = ? AND EXISTS (SELECT 1 FROM app_credit_events WHERE id = ?)`)
      .bind(units, units, updated, userId, id),
  ])
  const event = await db.prepare(`SELECT id FROM app_credit_events WHERE user_id = ? AND idempotency_key = ? AND kind = 'consume' AND units = ?
    AND NOT EXISTS (SELECT 1 FROM app_credit_events WHERE user_id = ? AND idempotency_key = ? AND kind = 'release')`)
    .bind(userId, idempotencyKey, units, userId, `${idempotencyKey}:release`).first<{ id: string }>()
  return { entitlement: await readAccountEntitlement(db, userId), replayed: Boolean(event && event.id !== id), insufficient: !event }
}

export async function releaseAccountCredits(db: D1DatabaseLike, userId: string, units: number, idempotencyKey: string, now = Date.now()) {
  const id = crypto.randomUUID()
  const key = `${idempotencyKey}:release`
  const updated = new Date(now).toISOString()
  await db.batch([
    db.prepare(`INSERT INTO app_credit_events (id, user_id, idempotency_key, kind, units, balance_after, created_at)
      SELECT ?, e.user_id, ?, 'release', c.units, e.credits + c.units - COALESCE((
        SELECT SUM(a.units) FROM app_credit_allocations a JOIN app_credit_lots l ON l.grant_id = a.grant_id
        WHERE a.consume_id = c.id AND l.revoked_by IS NOT NULL), 0), ? FROM app_entitlements e
      JOIN app_credit_events c ON e.user_id = c.user_id WHERE e.user_id = ? AND c.idempotency_key = ? AND c.kind = 'consume' AND c.units = ?
      ON CONFLICT(user_id, idempotency_key) DO NOTHING`).bind(id, key, updated, userId, idempotencyKey, units),
    db.prepare(`UPDATE app_credit_lots SET remaining = remaining + a.units FROM app_credit_allocations a
      WHERE a.grant_id = app_credit_lots.grant_id AND revoked_by IS NULL
        AND a.consume_id = (SELECT id FROM app_credit_events WHERE user_id = ? AND idempotency_key = ?)
        AND EXISTS (SELECT 1 FROM app_credit_events WHERE id = ?)`)
      .bind(userId, idempotencyKey, id),
    db.prepare(`UPDATE app_entitlements SET credits = r.balance_after,
      granted_credits = granted_credits - (credits + r.units - r.balance_after),
      consumed_credits = MAX(0, consumed_credits - r.units), updated_at = ?
      FROM app_credit_events r WHERE app_entitlements.user_id = ? AND r.id = ?`)
      .bind(updated, userId, id),
  ])
  const event = await db.prepare("SELECT id FROM app_credit_events WHERE user_id = ? AND idempotency_key = ? AND kind = 'release' AND units = ?")
    .bind(userId, key, units).first<{ id: string }>()
  return { entitlement: await readAccountEntitlement(db, userId), replayed: Boolean(event && event.id !== id), released: Boolean(event) }
}
