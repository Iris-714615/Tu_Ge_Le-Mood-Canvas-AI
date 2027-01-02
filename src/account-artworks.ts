import type { D1DatabaseLike } from './kernel/runtime-config'

type ArtworkBucket = {
  put(key: string, value: Uint8Array, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>
  get(key: string): Promise<{ body: ReadableStream<Uint8Array>; httpMetadata?: { contentType?: string }; size?: number } | null>
  delete(key: string | string[]): Promise<void>
}

type ArtworkCard = {
  id: number
  single?: boolean
  first: string
  last: string
  title?: string
  change?: string
  desc?: string
  wish?: string
  action?: string
  question?: string
  mood?: string
  note?: string
  task?: number
  seedChange?: string
  starred?: boolean
  letter?: string
  aiCorrections?: string[]
  personalMeanings?: Array<{ subject: string; meaning: string }>
}

type ArtworkRow = {
  id: string
  source_id: string
  title: string
  change_text: string
  description: string
  wish: string | null
  action_text: string | null
  question: string | null
  mood: string | null
  note: string | null
  task: number | null
  seed_change: string | null
  single_image: number
  first_type: string
  last_type: string
  starred: number
  created_at: string
  updated_at: string
}

const MAX_BATCH_CARDS = 20
const MAX_IMAGE_BYTES = 8 * 1024 * 1024
const ALLOWED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp'])
const DATA_URL = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/

function text(value: unknown, max = 2000) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function optionalText(value: unknown, max = 2000) {
  const result = text(value, max)
  return result || null
}

export function parseArtworkImage(value: unknown) {
  if (typeof value !== 'string') return { error: 'image_invalid' as const }
  const match = DATA_URL.exec(value)
  if (!match || !ALLOWED_TYPES.has(match[1]!)) return { error: 'image_invalid' as const }
  let binary: string
  try { binary = atob(match[2]!) } catch { return { error: 'image_invalid' as const } }
  if (!binary || binary.length > MAX_IMAGE_BYTES) return { error: 'image_too_large' as const }
  const bytes = Uint8Array.from(binary, character => character.charCodeAt(0))
  return { bytes, contentType: match[1]! }
}

function validCard(value: unknown): value is ArtworkCard {
  if (!value || typeof value !== 'object') return false
  const card = value as ArtworkCard
  return Number.isSafeInteger(card.id) && card.id > 0 &&
    typeof card.first === 'string' && (card.single !== false || Boolean(card.first)) && typeof card.last === 'string'
}

function normalizeCard(card: ArtworkCard) {
  return {
    id: String(card.id),
    title: text(card.title, 160) || '未命名作品',
    change: text(card.change, 2000),
    desc: text(card.desc, 3000),
    wish: optionalText(card.wish, 160),
    action: optionalText(card.action, 500),
    question: optionalText(card.question, 1000),
    mood: optionalText(card.mood, 160),
    note: optionalText(card.note, 4000),
    task: Number.isSafeInteger(card.task) ? card.task : null,
    seedChange: optionalText(card.seedChange, 2000),
    starred: card.starred === true,
    letter: optionalText(card.letter, 8000),
    aiCorrections: Array.isArray(card.aiCorrections)
      ? card.aiCorrections.filter(item => typeof item === 'string').map(item => item.trim().slice(0, 1000)).filter(Boolean).slice(0, 50)
      : [],
    personalMeanings: Array.isArray(card.personalMeanings)
      ? card.personalMeanings.filter(item => item && typeof item.subject === 'string' && typeof item.meaning === 'string')
        .map(item => ({ subject: item.subject.trim().slice(0, 160), meaning: item.meaning.trim().slice(0, 1000) }))
        .filter(item => item.subject && item.meaning).slice(0, 50)
      : [],
  }
}

function parsePersonalMeanings(value: string | null | undefined) {
  if (!value) return undefined
  try {
    const parsed: unknown = JSON.parse(value)
    return Array.isArray(parsed) ? parsed.filter(item => item && typeof item.subject === 'string' && typeof item.meaning === 'string').slice(0, 50) : undefined
  } catch {
    return undefined
  }
}

function artworkFromRow(row: ArtworkRow, origin: string, reply?: { letter: string | null; personal_meanings_json: string | null }, corrections: string[] = []) {
  return {
    id: row.id,
    sourceId: Number.isSafeInteger(Number(row.source_id)) ? Number(row.source_id) : row.source_id,
    title: row.title,
    change: row.change_text,
    desc: row.description,
    wish: row.wish ?? undefined,
    action: row.action_text ?? undefined,
    question: row.question ?? undefined,
    mood: row.mood ?? undefined,
    note: row.note ?? undefined,
    task: row.task ?? undefined,
    seedChange: row.seed_change ?? undefined,
    starred: row.starred === 1,
    single: row.single_image === 1,
    firstUrl: `${origin}/api/account/artworks/${encodeURIComponent(row.id)}/image/first`,
    lastUrl: `${origin}/api/account/artworks/${encodeURIComponent(row.id)}/image/last`,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    letter: reply?.letter ?? undefined,
    personalMeanings: parsePersonalMeanings(reply?.personal_meanings_json),
    aiCorrections: corrections.length ? corrections : undefined,
  }
}

export function artworkMigrationLimit() {
  return { maxBatchCards: MAX_BATCH_CARDS, maxImageBytes: MAX_IMAGE_BYTES }
}

export async function migrateArtworks(db: D1DatabaseLike, bucket: ArtworkBucket, userId: string, cards: unknown[]) {
  if (!Array.isArray(cards) || cards.length < 1 || cards.length > MAX_BATCH_CARDS) {
    return { ok: false as const, error: 'invalid_batch' as const }
  }
  const result = { ok: true as const, imported: 0, skipped: 0, completedSourceIds: [] as string[], failed: [] as Array<{ sourceId: string; error: string }> }
  for (const input of cards) {
    if (!validCard(input)) {
      result.failed.push({ sourceId: 'unknown', error: 'card_invalid' })
      continue
    }
    const card = normalizeCard(input)
    const existing = await db.prepare('SELECT id FROM app_artworks WHERE user_id = ? AND source_id = ?')
      .bind(userId, card.id).first<{ id: string }>()
    if (existing) {
      result.skipped++
      result.completedSourceIds.push(card.id)
      continue
    }
    const single = input.single === true || !input.first
    const last = parseArtworkImage(input.last)
    const first = single ? last : parseArtworkImage(input.first)
    if ('error' in first || 'error' in last) {
      const imageError = 'error' in first ? first.error : 'error' in last ? last.error : 'image_invalid'
      result.failed.push({ sourceId: card.id, error: imageError ?? 'image_invalid' })
      continue
    }
    const artworkId = crypto.randomUUID()
    const lastKey = `users/${userId}/artworks/${artworkId}/last`
    const firstKey = single ? lastKey : `users/${userId}/artworks/${artworkId}/first`
    const keys = single ? [lastKey] : [firstKey, lastKey]
    try {
      if (!single) await bucket.put(firstKey, first.bytes, { httpMetadata: { contentType: first.contentType } })
      await bucket.put(lastKey, last.bytes, { httpMetadata: { contentType: last.contentType } })
      const now = new Date().toISOString()
      // The unique (account, source) winner and all of its metadata commit
      // together. A losing concurrent upload cannot append to the winner.
      await db.batch([
        db.prepare(`INSERT OR IGNORE INTO app_artworks
        (id, user_id, source_id, title, change_text, description, wish, action_text, question, mood, note, task, seed_change,
         first_key, last_key, first_type, last_type, starred, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(artworkId, userId, card.id, card.title, card.change, card.desc, card.wish, card.action, card.question,
          card.mood, card.note, card.task, card.seedChange, firstKey, lastKey, first.contentType, last.contentType,
          card.starred ? 1 : 0, now, now),
        db.prepare(`INSERT INTO app_artwork_replies (id, artwork_id, letter, personal_meanings_json, created_at)
          SELECT ?, id, ?, ?, ? FROM app_artworks WHERE id = ? AND user_id = ?`)
          .bind(crypto.randomUUID(), card.letter, JSON.stringify(card.personalMeanings), now, artworkId, userId),
        ...card.aiCorrections.map((correction, position) => db.prepare(`INSERT INTO app_artwork_corrections
          (id, artwork_id, correction_text, position, created_at)
          SELECT ?, id, ?, ?, ? FROM app_artworks WHERE id = ? AND user_id = ?`)
          .bind(crypto.randomUUID(), correction, position, now, artworkId, userId)),
      ])
      const stored = await db.prepare('SELECT id FROM app_artworks WHERE user_id = ? AND source_id = ?')
        .bind(userId, card.id).first<{ id: string }>()
      if (!stored) throw new Error('artwork_insert_failed')
      if (stored.id !== artworkId) {
        await bucket.delete(keys).catch(() => {})
        result.skipped++
        result.completedSourceIds.push(card.id)
        continue
      }
      result.imported++
      result.completedSourceIds.push(card.id)
    } catch {
      // A lost acknowledgement may follow a successful commit. Never delete
      // objects referenced by a committed row, or when ownership is unknown.
      try {
        const committed = await db.prepare('SELECT id FROM app_artworks WHERE user_id = ? AND source_id = ?')
          .bind(userId, card.id).first<{ id: string }>()
        if (committed?.id === artworkId) {
          result.imported++
          result.completedSourceIds.push(card.id)
          continue
        }
        await bucket.delete(keys).catch(() => {})
      } catch { /* Leave uncertain objects for reconciliation. */ }
      result.failed.push({ sourceId: card.id, error: 'storage_failed' })
    }
  }
  return result
}

export async function listArtworks(db: D1DatabaseLike, userId: string, origin: string) {
  const rows = await db.prepare(`SELECT id, source_id, title, change_text, description, wish, action_text, question, mood, note, task,
    seed_change, first_key = last_key AS single_image, first_type, last_type, starred, created_at, updated_at
    FROM app_artworks WHERE user_id = ? ORDER BY updated_at DESC LIMIT 200`).bind(userId).all<ArtworkRow>()
  if (!rows.results.length) return []
  // Fetch metadata for this same bounded set without two queries per work.
  const ids = JSON.stringify(rows.results.map(row => row.id))
  const replies = await db.prepare(`SELECT r.artwork_id, r.letter, r.personal_meanings_json FROM app_artwork_replies r
    JOIN app_artworks a ON a.id = r.artwork_id WHERE a.user_id = ? AND a.id IN (SELECT value FROM json_each(?))
    AND r.id = (SELECT id FROM app_artwork_replies WHERE artwork_id = a.id ORDER BY created_at DESC, id DESC LIMIT 1)`)
    .bind(userId, ids).all<{ artwork_id: string; letter: string | null; personal_meanings_json: string | null }>()
  const corrections = await db.prepare(`SELECT c.artwork_id, c.correction_text FROM app_artwork_corrections c
    JOIN app_artworks a ON a.id = c.artwork_id WHERE a.user_id = ? AND a.id IN (SELECT value FROM json_each(?)) ORDER BY c.position`)
    .bind(userId, ids).all<{ artwork_id: string; correction_text: string }>()
  const byId = new Map(replies.results.map(item => [item.artwork_id, item]))
  const byWork = new Map<string, string[]>()
  for (const item of corrections.results) {
    const list = byWork.get(item.artwork_id) ?? []
    list.push(item.correction_text)
    byWork.set(item.artwork_id, list)
  }
  return rows.results.map(row => artworkFromRow(row, origin, byId.get(row.id), byWork.get(row.id)))
}

export async function readArtworkImage(db: D1DatabaseLike, bucket: ArtworkBucket, userId: string, artworkId: string, side: 'first' | 'last') {
  const row = await db.prepare(`SELECT ${side}_key AS object_key, ${side}_type AS content_type
    FROM app_artworks WHERE id = ? AND user_id = ?`).bind(artworkId, userId).first<{ object_key: string; content_type: string }>()
  if (!row) return null
  const object = await bucket.get(row.object_key)
  if (!object) return null
  return { object, contentType: row.content_type }
}
