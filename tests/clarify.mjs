import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const esbuild = require(require.resolve('esbuild', { paths: [require.resolve('vite')] }))
const bundled = await esbuild.build({ entryPoints: ['src/billing/clarify.ts'], bundle: true, format: 'esm', platform: 'neutral', write: false })
const moduleUrl = `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`
const { clarificationDecision } = await import(moduleUrl)

test('missing evidence triggers a concrete clarification', () => {
  const result = clarificationDecision({ visualGrounded: false, visualDetailCount: 0 }, 'zh')
  assert.equal(result.ask, true)
  assert.equal(result.reason, 'missing_evidence')
  assert.match(result.prompt, /留意/) 
})
test('author correction has priority over a model guess', () => {
  const result = clarificationDecision({ visualDetailCount: 0, correctionCount: 1, candidate: '花' }, 'en')
  assert.equal(result.reason, 'author_correction')
})
test('grounded evidence avoids unnecessary questioning', () => {
  assert.equal(clarificationDecision({ visualGrounded: true, visualDetailCount: 2 }, 'en').ask, false)
})
