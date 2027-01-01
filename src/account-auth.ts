import type { D1DatabaseLike } from './kernel/runtime-config'
const SESSION_COOKIE = 'tugele_account_session'
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30
const PASSWORD_ITERATIONS = 120_000

type AccountUser = { id: string; email: string; displayName: string | null; createdAt: string }
type AccountDb = D1DatabaseLike

export function accountCookieHeader(value: string, maxAge: number, url: URL) {
  const secure = url.protocol === 'https:' ? '; Secure' : ''
  return `${SESSION_COOKIE}=${value}; Max-Age=${maxAge}; Path=/; HttpOnly; SameSite=Lax${secure}`
}

export function clearAccountCookie(url: URL) {
  return accountCookieHeader('', 0, url)
}

function readCookie(request: Request, name: string) {
  const header = request.headers.get('cookie') || ''
  for (const item of header.split(';')) {
    const [key, ...parts] = item.trim().split('=')
    if (key === name) return parts.join('=')
  }
  return ''
}

function encode(bytes: Uint8Array) {
  let value = ''
  for (const byte of bytes) value += String.fromCharCode(byte)
  return btoa(value)
}

function decode(value: string) {
  const raw = atob(value)
  return Uint8Array.from(raw, char => char.charCodeAt(0))
}

async function hashPassword(password: string, salt: Uint8Array) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password).buffer as ArrayBuffer, 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: new Uint8Array(salt).buffer as ArrayBuffer, iterations: PASSWORD_ITERATIONS, hash: 'SHA-256' }, key, 256)
  return new Uint8Array(bits)
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i += 1) diff |= a[i]! ^ b[i]!
  return diff === 0
}

function normalizeEmail(value: unknown) {
  return typeof value === 'string' ? value.trim().toLowerCase() : ''
}

function isValidEmail(value: string) {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}

function userFromRow(row: Record<string, unknown> | null | undefined): AccountUser | null {
  if (!row || typeof row.id !== 'string' || typeof row.email !== 'string') return null
  return {
    id: row.id,
    email: row.email,
    displayName: typeof row.display_name === 'string' ? row.display_name : null,
    createdAt: typeof row.created_at === 'string' ? row.created_at : new Date(0).toISOString(),
  }
}

export function accountValidation(body: unknown, mode: 'login' | 'register') {
  const value = body && typeof body === 'object' ? body as Record<string, unknown> : {}
  const email = normalizeEmail(value.email)
  const password = typeof value.password === 'string' ? value.password : ''
  const displayName = typeof value.displayName === 'string' ? value.displayName.trim().slice(0, 80) : ''
  if (!isValidEmail(email)) return { error: 'email_invalid' as const }
  if (password.length < 8 || password.length > 200) return { error: 'password_invalid' as const }
  if (mode === 'register' && !displayName) return { error: 'display_name_required' as const }
  return { email, password, displayName }
}

async function createSession(db: AccountDb, userId: string, url: URL) {
  const id = crypto.randomUUID()
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000).toISOString()
  await db.prepare('INSERT INTO app_sessions (id, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
    .bind(id, userId, expiresAt, new Date().toISOString()).run()
  return { cookie: accountCookieHeader(id, SESSION_TTL_SECONDS, url), expiresAt }
}

export async function resolveAccountUser(request: Request, db?: AccountDb | null): Promise<AccountUser | null> {
  if (!db) return null
  const sessionId = readCookie(request, SESSION_COOKIE)
  if (!sessionId || sessionId.length > 100) return null
  const row = await db.prepare(`SELECT u.id, u.email, u.display_name, u.created_at
    FROM app_sessions s JOIN app_users u ON u.id = s.user_id
    WHERE s.id = ? AND s.expires_at > ?`).bind(sessionId, new Date().toISOString()).first<Record<string, unknown>>()
  return userFromRow(row)
}

export async function registerAccount(db: AccountDb, request: Request, url: URL) {
  const body = await request.json().catch(() => null)
  const parsed = accountValidation(body, 'register')
  if ('error' in parsed) return { ok: false as const, error: parsed.error }
  const existing = await db.prepare('SELECT id FROM app_users WHERE email = ?').bind(parsed.email).first<{ id: string }>()
  if (existing) return { ok: false as const, error: 'email_taken' as const }
  const userId = crypto.randomUUID()
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const hash = await hashPassword(parsed.password, salt)
  const now = new Date().toISOString()
  await db.prepare(`INSERT INTO app_users (id, email, display_name, password_hash, password_salt, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(userId, parsed.email, parsed.displayName, encode(hash), encode(salt), now, now).run()
  const session = await createSession(db, userId, url)
  return { ok: true as const, user: { id: userId, email: parsed.email, displayName: parsed.displayName, createdAt: now }, ...session }
}

export async function loginAccount(db: AccountDb, request: Request, url: URL) {
  const body = await request.json().catch(() => null)
  const parsed = accountValidation(body, 'login')
  if ('error' in parsed) return { ok: false as const, error: parsed.error }
  const row = await db.prepare('SELECT id, email, display_name, password_hash, password_salt, created_at FROM app_users WHERE email = ?')
    .bind(parsed.email).first<Record<string, unknown>>()
  const salt = typeof row?.password_salt === 'string' ? decode(row.password_salt) : null
  const expected = typeof row?.password_hash === 'string' ? decode(row.password_hash) : null
  const actual = salt ? await hashPassword(parsed.password, salt) : crypto.getRandomValues(new Uint8Array(32))
  if (!row || !salt || !expected || !constantTimeEqual(actual, expected)) return { ok: false as const, error: 'invalid_credentials' as const }
  const user = userFromRow(row)
  if (!user) return { ok: false as const, error: 'invalid_credentials' as const }
  const session = await createSession(db, user.id, url)
  return { ok: true as const, user, ...session }
}

export async function logoutAccount(db: AccountDb | null | undefined, request: Request, url: URL) {
  const sessionId = readCookie(request, SESSION_COOKIE)
  if (db && sessionId) await db.prepare('DELETE FROM app_sessions WHERE id = ?').bind(sessionId).run()
  return { cookie: clearAccountCookie(url) }
}
