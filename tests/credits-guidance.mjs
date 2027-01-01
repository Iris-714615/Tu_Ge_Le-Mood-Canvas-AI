import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const esbuild = require(require.resolve('esbuild', { paths: [require.resolve('vite')] }))
const bundled = await esbuild.build({ entryPoints: ['src/billing/credits-guidance.ts'], bundle: true, format: 'esm', platform: 'neutral', write: false })
const moduleUrl = `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`
const { creditsGuidance } = await import(moduleUrl)

test('credit guidance keeps the next action visible', () => {
  assert.match(creditsGuidance(8, 'zh', true), /8/)
  assert.match(creditsGuidance(1, 'en', true), /save/) 
})
test('empty anonymous balance points to retention rather than payment pressure', () => {
  assert.match(creditsGuidance(0, 'zh', false), /登录/) 
})
