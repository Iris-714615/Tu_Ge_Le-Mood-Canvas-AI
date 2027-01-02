import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const esbuild = require(require.resolve('esbuild', { paths: [require.resolve('vite')] }))
const bundled = await esbuild.build({ entryPoints: ['src/billing/launch-readiness.ts'], bundle: true, format: 'esm', platform: 'neutral', write: false })
const moduleUrl = `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`
const { evaluateLaunchReadiness } = await import(moduleUrl)

test('launch readiness blocks missing billing and persistence', () => {
  const result = evaluateLaunchReadiness({ accountDb: true, commerceDb: false, webhookSecret: false, siteUrl: true, sessionSecret: true, artworkBucket: true, migrationsReady: true, livePayment: true, publicReading: true })
  assert.equal(result.ready, false)
  assert.equal(result.checks.find(check => check.key === 'commerceDb')?.severity, 'blocker')
})
test('warnings do not hide a fully configured launch', () => {
  const result = evaluateLaunchReadiness({ accountDb: true, commerceDb: true, webhookSecret: true, siteUrl: false, sessionSecret: true, artworkBucket: false, migrationsReady: true, livePayment: true, publicReading: true })
  assert.equal(result.ready, true)
})
