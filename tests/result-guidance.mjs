import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const esbuild = require(require.resolve('esbuild', { paths: [require.resolve('vite')] }))
const bundled = await esbuild.build({ entryPoints: ['src/billing/result-guidance.ts'], bundle: true, format: 'esm', platform: 'neutral', write: false })
const moduleUrl = `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`
const { resultNudge } = await import(moduleUrl)

test('low visual evidence asks for a checkable detail', () => {
  assert.match(resultNudge({ visualDetailCount: 0, emotionCoverage: 1 }, 'zh'), /哪一笔/)
})
test('low emotion coverage asks without diagnosing the author', () => {
  assert.match(resultNudge({ visualDetailCount: 2, emotionCoverage: 0 }, 'en'), /feeling/) 
})
test('corrections are acknowledged as continuity', () => {
  assert.match(resultNudge({ visualDetailCount: 2, emotionCoverage: 2, correctionCount: 1 }, 'zh'), /更正/) 
})
