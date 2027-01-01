import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const esbuild = require(require.resolve('esbuild', { paths: [require.resolve('vite')] }))
const bundled = await esbuild.build({ entryPoints: ['src/billing/onboarding.ts'], bundle: true, format: 'esm', platform: 'neutral', write: false })
const moduleUrl = `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`
const { resolveOnboardingStage, onboardingLabel } = await import(moduleUrl)

test('first-use stages follow the real product journey', () => {
  assert.equal(resolveOnboardingStage({ hasDrawn: false, hasReading: false, signedIn: false }), 'welcome')
  assert.equal(resolveOnboardingStage({ hasDrawn: true, hasReading: false, signedIn: false }), 'reflection')
  assert.equal(resolveOnboardingStage({ hasDrawn: true, hasReading: true, signedIn: true }), 'reading')
})

test('onboarding labels are bilingual and action-oriented', () => {
  assert.equal(onboardingLabel('welcome', 'zh'), '从这里开始')
  assert.equal(onboardingLabel('reading', 'en'), 'Read your drawing')
})
