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
  const replay = await db.prepare('SELECT balance_after FROM app_credit_events WHERE user_id = ? AND idempotency_key = ?').bind(userId, idempotencyKey).first<{ balance_after?: number }>()
  if (replay && typeof replay.balance_after === 'number') return { entitlement: await readAccountEntitlement(db, userId), replayed: true, insufficient: false }
  const current = await ensureAccountTrial(db, userId, now)
  if (!current || current.credits < units) return { entitlement: current, replayed: false, insufficient: true }
  const nextBalance = current.credits - units
  const updated = new Date(now).toISOString()
  const result = await db.prepare('UPDATE app_entitlements SET credits = ?, consumed_credits = consumed_credits + ?, updated_at = ? WHERE user_id = ? AND credits >= ?')
    .bind(nextBalance, units, updated, userId, units).run() as { meta?: { changes?: number } }
  if ((result.meta?.changes ?? 0) < 1) return { entitlement: await readAccountEntitlement(db, userId), replayed: false, insufficient: true }
  await db.prepare('INSERT INTO app_credit_events (id, user_id, idempotency_key, kind, units, balance_after, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), userId, idempotencyKey, 'consume', units, nextBalance, updated).run()
  return { entitlement: await readAccountEntitlement(db, userId), replayed: false, insufficient: false }
}


/**
 * Releases a reading reservation after a provider, transport, or response-contract failure.
 * The original consume event stays in the ledger and a unique release event makes retries safe.
 */
export async function releaseAccountCredits(db: D1DatabaseLike, userId: string, units: number, idempotencyKey: string, now = Date.now()) {
  const releaseKey = `${idempotencyKey}:release`
  const replay = await db.prepare('SELECT balance_after FROM app_credit_events WHERE user_id = ? AND idempotency_key = ?').bind(userId, releaseKey).first<{ balance_after?: number }>()
  if (replay && typeof replay.balance_after === 'number') return { entitlement: await readAccountEntitlement(db, userId), replayed: true, released: true }
  const consumed = await db.prepare('SELECT units FROM app_credit_events WHERE user_id = ? AND idempotency_key = ? AND kind = ?').bind(userId, idempotencyKey, 'consume').first<{ units?: number }>()
  if (!consumed || typeof consumed.units !== 'number' || consumed.units < units) return { entitlement: await readAccountEntitlement(db, userId), replayed: false, released: false }
  const current = await ensureAccountTrial(db, userId, now)
  if (!current) return { entitlement: null, replayed: false, released: false }
  const updated = new Date(now).toISOString()
  const nextBalance = current.credits + units
  const result = await db.prepare('UPDATE app_entitlements SET credits = ?, consumed_credits = MAX(0, consumed_credits - ?), updated_at = ? WHERE user_id = ?')
    .bind(nextBalance, units, updated, userId).run() as { meta?: { changes?: number } }
  if ((result.meta?.changes ?? 0) < 1) return { entitlement: await readAccountEntitlement(db, userId), replayed: false, released: false }
  await db.prepare('INSERT INTO app_credit_events (id, user_id, idempotency_key, kind, units, balance_after, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), userId, releaseKey, 'release', units, nextBalance, updated).run()
  return { entitlement: await readAccountEntitlement(db, userId), replayed: false, released: true }
}
