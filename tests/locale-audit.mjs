import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const esbuild = require(require.resolve('esbuild', { paths: [require.resolve('vite')] }))
const bundled = await esbuild.build({ entryPoints: ['src/billing/locale-audit.ts'], bundle: true, format: 'esm', platform: 'neutral', write: false })
const moduleUrl = `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`
const { auditProductCopy } = await import(moduleUrl)

test('product copy has complete bilingual keys', () => {
  const audit = auditProductCopy()
  assert.deepEqual(audit.missing.zh, [])
  assert.deepEqual(audit.missing.en, [])
  assert.deepEqual(audit.mixedEnglish, [])
})
