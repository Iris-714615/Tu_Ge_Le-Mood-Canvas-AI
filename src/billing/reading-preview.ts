import { resolveAccountUser } from '../account-auth'
import { consumeAccountCredits, releaseAccountCredits } from '../account-entitlements-server'
import type { D1DatabaseLike } from '../kernel/runtime-config'
import { json, withRequestBodyLimit } from '../request'
import { checkRateLimit, rateLimitResponse, type RateLimitEnv } from '../rate-limit'

// Private service binding only. No client-chosen URL, credentials or automatic
// fallback from the on-device reader. No production binding is provisioned.
export type ReadingEnv = RateLimitEnv & {
  ACCOUNT_DB?: D1DatabaseLike
  READING_ENGINE?: { fetch(request: Request): Promise<Response> }
  READING_PREVIEW?: string
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const prefix = 'reading:'
const deadline = 90000
const conflict = () => json({ error: 'reading_conflict' }, 409)
const unavailable = () => json({ error: 'reading_unavailable' }, 503)

async function recover(db: D1DatabaseLike, user: string, id: string) {
  const attempt = await db.prepare(`UPDATE app_reading_attempts SET state='returning'
    WHERE user_id=? AND attempt_id=? AND state IN ('pending','returning') RETURNING parent_id`)
    .bind(user, id).first<{parent_id: string | null}>()
  if (!attempt) return
  if (!attempt.parent_id) {
    await releaseAccountCredits(db, user, 1, prefix + id)
  }
  await db.prepare("UPDATE app_reading_attempts SET state='failed' WHERE user_id=? AND attempt_id=? AND state='returning'").bind(user, id).run()
}

async function runReading(request: Request, db: D1DatabaseLike, engine: NonNullable<ReadingEnv['READING_ENGINE']>, user: string, timeout: number) {
  const data: Record<string, unknown> | null = await request.json().catch(() => null)
  if (data?.consent !== true || typeof data.image !== 'string' || data.image.length > 1300000 ||
    !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(data.image) ||
    typeof data.story !== 'string' || data.story.length > 220 || typeof data.id !== 'string' || !uuid.test(data.id) ||
    (data.parent != null && (typeof data.parent !== 'string' || !uuid.test(data.parent) || !data.story.trim()))) return json({ error: 'invalid_reading' }, 400)
  const { id, image } = data
  const story = data.story.trim()
  const parent = typeof data.parent === 'string' ? data.parent : null
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${user}:${parent ?? id}:${image}`))
  const imageKey = btoa(String.fromCharCode(...new Uint8Array(digest)))
  const now = Date.now()
  const stale = await db.prepare(`SELECT attempt_id FROM app_reading_attempts WHERE user_id=? AND
    (state='returning' OR (state='pending' AND started_at < ?))`).bind(user, now - 2 * deadline).first<{attempt_id: string}>()
  if (stale) await recover(db, user, stale.attempt_id)
  // An included follow-up requires an accepted image-only opening from the
  // same account and identical image. Never silently charge for a stale link.
  const claimed = await db.prepare(`INSERT OR IGNORE INTO app_reading_attempts
    (user_id,attempt_id,image_key,parent_id,opening,state,started_at)
    SELECT ?,?,?,?,?, 'pending',? WHERE ? IS NULL OR EXISTS (
      SELECT 1 FROM app_reading_attempts WHERE user_id=? AND attempt_id=? AND image_key=?
      AND opening=1 AND state='complete' AND started_at>=?) RETURNING attempt_id`)
    .bind(user, id, imageKey, parent, story ? 0 : 1, now, parent, user, parent, imageKey, now - 3600000).first()
  if (!claimed) return conflict()
  let complete = false
  try {
    if (!parent) {
      const balance = await consumeAccountCredits(db, user, 1, prefix + id)
      if (balance.insufficient) {
        // No reservation was made. Do not grow an audit row for every empty-balance retry.
        await db.prepare("DELETE FROM app_reading_attempts WHERE user_id=? AND attempt_id=? AND state='pending'").bind(user, id).run()
        return json({ error: 'insufficient_credits' }, 402)
      }
      if (balance.replayed) return conflict()
    }
    const controller = new AbortController()
    const abort = () => controller.abort()
    const timer = setTimeout(abort, timeout)
    request.signal.addEventListener('abort', abort, { once: true })
    try {
      if (request.signal.aborted) return unavailable()
      const signal = controller.signal
      const work = async () => {
        const response = await engine.fetch(new Request('https://reading.internal/read', {
          method: 'POST', headers: { 'content-type': 'application/json' }, redirect: 'error', signal,
          body: JSON.stringify({ image, story, mode: 'listen' }),
        }))
        if (!response.ok) return null
        return response.json() as Promise<Record<string, unknown>>
      }
      const reply = await Promise.race([work(), new Promise<null>(resolve => signal.addEventListener('abort', () => resolve(null), { once: true }))])
      if (signal.aborted || !reply) return unavailable()
      if (reply.clarify || reply.paused || reply.support) return json({ clarify: !!reply.clarify, paused: !!reply.paused, support: !!reply.support, charged: 0 })
      const { seen, letter } = reply
      if (typeof seen !== 'string' || !seen.trim() || seen.length > 500 || typeof letter !== 'string' || !letter.trim() || letter.length > 500) return unavailable()
      const record = await db.prepare(`UPDATE app_reading_attempts SET state='complete' WHERE user_id=? AND attempt_id=? AND state='pending' RETURNING attempt_id`).bind(user, id).first()
      if (!record) return conflict()
      complete = true
      return json({ id, seen, letter, charged: parent ? 0 : 1, includedUntil: story ? null : now + 3600000 })
    } finally {
      clearTimeout(timer)
      request.signal.removeEventListener('abort', abort)
    }
  } finally {
    if (!complete) await recover(db, user, id)
  }
}

export async function readingPreview(request: Request, env: ReadingEnv, timeout = deadline) {
  if (request.method !== 'POST' || request.headers.get('Origin') !== new URL(request.url).origin) return json({ error: 'forbidden' }, 403)
  const { ACCOUNT_DB: db, READING_ENGINE: engine } = env
  if (!db || !engine || env.READING_PREVIEW !== 'enabled') return unavailable()
  try {
    const user = await resolveAccountUser(request, db)
    if (!user) return json({ error: 'sign_in_required' }, 401)
    const limit = await checkRateLimit(request, 'media_api', env, { scope: `reading:${user.id}` })
    if (!limit.allowed) return rateLimitResponse(limit)
    if (limit.source === 'memory') return unavailable()
    if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') return json({ error: 'invalid_reading' }, 400)
    return await withRequestBodyLimit(request, 1310720, bounded => runReading(bounded, db, engine, user.id, timeout))
  } catch { return unavailable() }
}
