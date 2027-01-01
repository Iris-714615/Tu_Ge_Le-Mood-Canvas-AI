import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const esbuild = require(require.resolve('esbuild', { paths: [require.resolve('vite')] }))
const bundled = await esbuild.build({ entryPoints: ['src/billing/webhook.ts'], bundle: true, format: 'esm', platform: 'neutral', write: false })
const moduleUrl = `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`
const { parseWebhookEnvelope, webhookDisposition, verifyWebhookSignature } = await import(moduleUrl)

test('webhook envelope rejects unbounded or malformed input', () => {
  assert.equal(parseWebhookEnvelope({ eventId: 'e1', eventType: 'payment.succeeded', occurredAt: 1, payload: {} })?.eventId, 'e1')
  assert.equal(parseWebhookEnvelope({ eventId: '', eventType: 'payment.succeeded', occurredAt: 1, payload: {} }), null)
})

test('duplicate webhook delivery is a replay', () => {
  assert.equal(webhookDisposition(['e1', 'e2'], 'e1'), 'replay')
  assert.equal(webhookDisposition(['e1', 'e2'], 'e3'), 'apply')
})

test('webhook signature is verified with HMAC', async () => {
  const body = '{"eventId":"e1"}'
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode('secret'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const digest = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)))
  let binary = ''
  for (const byte of digest) binary += String.fromCharCode(byte)
  const signature = btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
  assert.equal(await verifyWebhookSignature(body, signature, 'secret'), true)
  assert.equal(await verifyWebhookSignature(body, 'bad', 'secret'), false)
})
