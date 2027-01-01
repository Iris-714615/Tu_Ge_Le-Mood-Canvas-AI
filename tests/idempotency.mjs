import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const esbuild = require(require.resolve('esbuild', { paths: [require.resolve('vite')] }))
const bundled = await esbuild.build({ entryPoints: ['src/billing/idempotency.ts'], bundle: true, format: 'esm', platform: 'neutral', write: false })
const moduleUrl = `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`
const { normalizeIdempotencyKey, membershipInterestKey, hasSameIntent } = await import(moduleUrl)

test('idempotency keys accept safe client keys and use deterministic fallback', () => {
  assert.equal(normalizeIdempotencyKey(' checkout-42 ', 'fallback'), 'checkout-42')
  assert.equal(normalizeIdempotencyKey('bad key', 'fallback'), 'fallback')
  assert.equal(membershipInterestKey('u1', 'deep', 'annual'), 'membership:u1:deep:annual')
})

test('same membership intent is safe to replay', () => {
  assert.equal(hasSameIntent({ plan_id: 'deep', cadence: 'annual' }, 'deep', 'annual'), true)
  assert.equal(hasSameIntent({ plan_id: 'gentle', cadence: 'annual' }, 'deep', 'annual'), false)
})
