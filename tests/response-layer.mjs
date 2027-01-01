import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const esbuild = require(require.resolve('esbuild', { paths: [require.resolve('vite')] }))
const bundled = await esbuild.build({ entryPoints: ['src/billing/response-layer.ts'], bundle: true, format: 'esm', platform: 'neutral', write: false })
const moduleUrl = `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`
const { classifyResponseLayer } = await import(moduleUrl)

test('response layers keep evidence ahead of interpretation', () => {
  assert.equal(classifyResponseLayer({ observationBasis: 'pixels', visualGrounded: true, emotionCoverage: 1 }), 'mixed')
  assert.equal(classifyResponseLayer({ observationBasis: 'pixels', visualGrounded: true }), 'evidence')
})
test('uncertain replies are explicitly classified as clarification', () => {
  assert.equal(classifyResponseLayer({ clarify: true, observationBasis: 'model', emotionCoverage: 2 }), 'clarify')
})
