import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const esbuild = require(require.resolve('esbuild', { paths: [require.resolve('vite')] }))
const bundled = await esbuild.build({ entryPoints: ['src/billing/correction-memory.ts'], bundle: true, format: 'esm', platform: 'neutral', write: false })
const moduleUrl = `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`
const { mergeCorrections, correctionContext } = await import(moduleUrl)

test('corrections are deduplicated and capped', () => {
  const result = mergeCorrections(['这是云'], ['这是云', '不是花', '  这是  一条线 '])
  assert.deepEqual(result, ['这是云', '不是花', '这是 一条线'])
})
test('correction context is short and localized', () => {
  assert.match(correctionContext(['不是花'], 'zh'), /不是花/)
  assert.match(correctionContext(['not a flower'], 'en'), /author corrections/) 
})
