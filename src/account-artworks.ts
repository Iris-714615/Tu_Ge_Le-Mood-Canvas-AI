import type { D1DatabaseLike } from './kernel/runtime-config'

type ArtworkBucket = {
  put(key: string, value: Uint8Array, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>
  get(key: string): Promise<{ body: ReadableStream<Uint8Array>; httpMetadata?: { contentType?: string }; size?: number } | null>
  delete(key: string | string[]): Promise<void>
}

type ArtworkCard = {
  id: number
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
    typeof card.first === 'string' && typeof card.last === 'string'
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
    const first = parseArtworkImage(input.first)
    const last = parseArtworkImage(input.last)
    if ('error' in first || 'error' in last) {
      const imageError = 'error' in first ? first.error : 'error' in last ? last.error : 'image_invalid'
      result.failed.push({ sourceId: card.id, error: imageError ?? 'image_invalid' })
      continue
    }
    const artworkId = crypto.randomUUID()
    const firstKey = `users/${userId}/artworks/${artworkId}/first`
    const lastKey = `users/${userId}/artworks/${artworkId}/last`
    try {
      await bucket.put(firstKey, first.bytes, { httpMetadata: { contentType: first.contentType } })
      try {
        await bucket.put(lastKey, last.bytes, { httpMetadata: { contentType: last.contentType } })
      } catch (error) {
        await bucket.delete(firstKey).catch(() => {})
        throw error
      }
      const now = new Date().toISOString()
      await db.prepare(`INSERT OR IGNORE INTO app_artworks
        (id, user_id, source_id, title, change_text, description, wish, action_text, question, mood, note, task, seed_change,
         first_key, last_key, first_type, last_type, starred, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)` )
        .bind(artworkId, userId, card.id, card.title, card.change, card.desc, card.wish, card.action, card.question,
          card.mood, card.note, card.task, card.seedChange, firstKey, lastKey, first.contentType, last.contentType,
          card.starred ? 1 : 0, now, now).run()
      const stored = await db.prepare('SELECT id FROM app_artworks WHERE user_id = ? AND source_id = ?')
        .bind(userId, card.id).first<{ id: string }>()
      if (!stored) throw new Error('artwork_insert_failed')
      if (stored.id !== artworkId) {
        await bucket.delete([firstKey, lastKey]).catch(() => {})
        result.skipped++
        result.completedSourceIds.push(card.id)
        continue
      }
      try {
        await db.batch([
          db.prepare(`INSERT INTO app_artwork_replies
            (id, artwork_id, letter, personal_meanings_json, created_at) VALUES (?, ?, ?, ?, ?)` )
            .bind(crypto.randomUUID(), artworkId, card.letter, JSON.stringify(card.personalMeanings), now),
          ...card.aiCorrections.map((correction, position) => db.prepare(`INSERT INTO app_artwork_corrections
            (id, artwork_id, correction_text, position, created_at) VALUES (?, ?, ?, ?, ?)` )
            .bind(crypto.randomUUID(), artworkId, correction, position, now)),
        ])
      } catch (error) {
        await db.batch([
          db.prepare('DELETE FROM app_artwork_corrections WHERE artwork_id = ?').bind(artworkId),
          db.prepare('DELETE FROM app_artwork_replies WHERE artwork_id = ?').bind(artworkId),
          db.prepare('DELETE FROM app_artworks WHERE id = ?').bind(artworkId),
        ]).catch(() => {})
        throw error
      }
      result.imported++
      result.completedSourceIds.push(card.id)
    } catch (error) {
      await bucket.delete([firstKey, lastKey]).catch(() => {})
      result.failed.push({ sourceId: card.id, error: error instanceof Error && error.message === 'artwork_insert_failed' ? 'storage_failed' : 'storage_failed' })
    }
  }
  return result
}

export async function listArtworks(db: D1DatabaseLike, userId: string, origin: string) {
  const rows = await db.prepare(`SELECT id, source_id, title, change_text, description, wish, action_text, question, mood, note, task,
    seed_change, first_type, last_type, starred, created_at, updated_at
    FROM app_artworks WHERE user_id = ? ORDER BY updated_at DESC LIMIT 200`).bind(userId).all<ArtworkRow>()
  const result = []
  for (const row of rows.results) {
    const reply = await db.prepare(`SELECT letter, personal_meanings_json FROM app_artwork_replies
      WHERE artwork_id = ? ORDER BY created_at DESC LIMIT 1`).bind(row.id).first<{ letter: string | null; personal_meanings_json: string | null }>()
    const correctionRows = await db.prepare(`SELECT correction_text FROM app_artwork_corrections
      WHERE artwork_id = ? ORDER BY position ASC`).bind(row.id).all<{ correction_text: string }>()
    result.push(artworkFromRow(row, origin, reply ?? undefined, correctionRows.results.map(item => item.correction_text)))
  }
  return result
}

export async function readArtworkImage(db: D1DatabaseLike, bucket: ArtworkBucket, userId: string, artworkId: string, side: 'first' | 'last') {
  const row = await db.prepare(`SELECT ${side}_key AS object_key, ${side}_type AS content_type
    FROM app_artworks WHERE id = ? AND user_id = ?`).bind(artworkId, userId).first<{ object_key: string; content_type: string }>()
  if (!row) return null
  const object = await bucket.get(row.object_key)
  if (!object) return null
  return { object, contentType: row.content_type }
}
