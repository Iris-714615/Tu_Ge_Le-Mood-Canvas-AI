import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const esbuild = require(require.resolve('esbuild', { paths: [require.resolve('vite')] }))
const bundled = await esbuild.build({ entryPoints: ['src/billing/trial-conversion.ts'], bundle: true, format: 'esm', platform: 'neutral', write: false })
const moduleUrl = `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`
const { trialConversionMessage } = await import(moduleUrl)
const base = { ownerId: 'u1', planId: 'free', credits: 4, grantedCredits: 12, consumedCredits: 8, trialStartedAt: 0, trialEndsAt: 86_400_000, activeUntil: 86_400_000, updatedAt: 0, version: 1 }

test('conversion prompt appears only near trial end', () => {
  assert.match(trialConversionMessage(base, 'zh', 0)?.title ?? '', /明天|快结束/)
  assert.equal(trialConversionMessage(base, 'zh', -2 * 86_400_000), null)
})
test('conversion copy stays optional and credit-aware', () => {
  assert.match(trialConversionMessage(base, 'en', 86_400_000 - 1)?.body ?? '', /4 reading/) 
  assert.match(trialConversionMessage(base, 'en', 86_400_000 + 1)?.body ?? '', /^$/)
})
