import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const esbuild = require(require.resolve('esbuild', { paths: [require.resolve('vite')] }))
const bundled = await esbuild.build({ entryPoints: ['src/billing/account-snapshot.ts'], bundle: true, format: 'esm', platform: 'neutral', write: false })
const moduleUrl = `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`
const { createAccountSnapshot } = await import(moduleUrl)

test('account snapshot gives a first-use action for a signed-out visitor', () => {
  const snapshot = createAccountSnapshot({ signedIn: false, credits: 0, trialActive: false })
  assert.equal(snapshot.nextAction, 'sign_in')
  assert.equal(snapshot.status, 'expired')
})

test('active trial with credits keeps the user in the drawing loop', () => {
  const snapshot = createAccountSnapshot({ signedIn: true, planId: 'free', credits: 4, consumedCredits: 8, trialActive: true })
  assert.equal(snapshot.nextAction, 'draw')
  assert.equal(snapshot.status, 'trial')
})

test('paid account with no balance points to renewal', () => {
  const snapshot = createAccountSnapshot({ signedIn: true, planId: 'deep', credits: 0, trialActive: false })
  assert.equal(snapshot.nextAction, 'renew')
})
