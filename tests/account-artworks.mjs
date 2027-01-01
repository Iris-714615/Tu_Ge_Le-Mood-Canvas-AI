import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const esbuild = require(require.resolve('esbuild', { paths: [require.resolve('vite')] }))
const bundled = await esbuild.build({
  entryPoints: ['src/account-artworks.ts'],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  write: false,
})
const moduleUrl = `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`
const { migrateArtworks, parseArtworkImage } = await import(moduleUrl)

const png = 'data:image/png;base64,' + Buffer.from('tiny-png-payload').toString('base64')

function fakeStorage() {
  const artworks = new Map()
  const objects = new Map()
  const statements = []
  const db = {
    prepare(sql) {
      return {
        sql,
        params: [],
        bind(...params) { this.params = params; return this },
        async first() {
          if (sql.startsWith('SELECT id FROM app_artworks WHERE')) {
            const [userId, sourceId] = this.params
            const row = [...artworks.values()].find(item => item.userId === userId && item.sourceId === sourceId)
            return row ? { id: row.id } : null
          }
          if (sql.startsWith('SELECT id, source_id')) return null
          return null
        },
        async all() { return { results: [] } },
        async run() {
          if (sql.startsWith('INSERT OR IGNORE INTO app_artworks')) {
            const [id, userId, sourceId, title] = this.params
            if (!artworks.has(`${userId}:${sourceId}`)) artworks.set(`${userId}:${sourceId}`, { id, userId, sourceId, title })
          }
          return { meta: { changes: 1 } }
        },
      }
    },
    async batch(items) {
      const artwork = items[0]
      const [id, userId, sourceId, title] = artwork.params
      if (!artworks.has(`${userId}:${sourceId}`)) artworks.set(`${userId}:${sourceId}`, { id, userId, sourceId, title })
      statements.push(items)
      return []
    },
  }
  const bucket = {
    async put(key, value) { objects.set(key, value) },
    async delete(keys) { for (const key of Array.isArray(keys) ? keys : [keys]) objects.delete(key) },
    async get() { return null },
  }
  return { db, bucket, artworks, objects, statements }
}

test('artwork image validation rejects unsupported and oversized payloads', () => {
  assert.equal(parseArtworkImage('data:image/svg+xml;base64,AA==').error, 'image_invalid')
  assert.equal(parseArtworkImage('data:image/png;base64,').error, 'image_invalid')
  const oversized = 'data:image/png;base64,' + Buffer.alloc(8 * 1024 * 1024 + 1, 1).toString('base64')
  assert.equal(parseArtworkImage(oversized).error, 'image_too_large')
  assert.equal(parseArtworkImage(png).contentType, 'image/png')
})

test('artwork migration is idempotent by account and local source id', async () => {
  const store = fakeStorage()
  const card = { id: 42, first: png, last: png, title: '星星', change: '添了一颗星', desc: '蓝色背景' }
  const first = await migrateArtworks(store.db, store.bucket, 'user-1', [card])
  assert.equal(first.imported, 1)
  assert.deepEqual(first.completedSourceIds, ['42'])
  assert.equal(store.objects.size, 2)
  const second = await migrateArtworks(store.db, store.bucket, 'user-1', [card])
  assert.equal(second.imported, 0)
  assert.equal(second.skipped, 1)
  assert.deepEqual(second.completedSourceIds, ['42'])
  assert.equal(store.objects.size, 2)
})

test('artwork migration cleans the first object when the second upload fails', async () => {
  const store = fakeStorage()
  let puts = 0
  const bucket = {
    ...store.bucket,
    async put(key, value) {
      puts += 1
      if (puts === 2) throw new Error('temporary r2 failure')
      store.objects.set(key, value)
    },
  }
  const result = await migrateArtworks(store.db, bucket, 'user-2', [{ id: 7, first: png, last: png }])
  assert.equal(result.imported, 0)
  assert.equal(result.failed[0].sourceId, '7')
  assert.equal(store.objects.size, 0)
})
