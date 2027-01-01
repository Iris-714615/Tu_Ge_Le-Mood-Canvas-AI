import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const esbuild = require(require.resolve('esbuild', { paths: [require.resolve('vite')] }))
const bundled = await esbuild.build({ entryPoints: ['src/billing/trial-migration.ts'], bundle: true, format: 'esm', platform: 'neutral', write: false })
const moduleUrl = `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`
const { mergeTrialCredits, isMigratableTrial } = await import(moduleUrl)
const account = { ownerId: 'user-1', planId: 'free', credits: 12, grantedCredits: 12, consumedCredits: 0, trialStartedAt: 1, trialEndsAt: 10, activeUntil: 10, updatedAt: 1, version: 1 }

test('anonymous trial can be migrated only from the guest owner', () => {
  assert.equal(isMigratableTrial({ ...account, ownerId: 'guest' }), true)
  assert.equal(isMigratableTrial({ ...account, ownerId: 'other' }), false)
})

test('migration preserves anonymous consumption without granting a second trial', () => {
  const result = mergeTrialCredits(account, { ...account, ownerId: 'guest', credits: 9, consumedCredits: 3 })
  assert.equal(result.migrated, true)
  assert.equal(result.credits, 9)
  assert.equal(result.consumedCredits, 3)
})

test('migration is monotonic when the account already consumed more', () => {
  const result = mergeTrialCredits({ ...account, consumedCredits: 5, credits: 7 }, { ...account, ownerId: 'guest', credits: 9, consumedCredits: 3 })
  assert.equal(result.credits, 7)
  assert.equal(result.consumedCredits, 5)
})
