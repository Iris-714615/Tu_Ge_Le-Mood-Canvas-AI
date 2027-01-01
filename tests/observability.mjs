import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const esbuild = require(require.resolve('esbuild', { paths: [require.resolve('vite')] }))
const bundled = await esbuild.build({ entryPoints: ['src/billing/observability.ts'], bundle: true, format: 'esm', platform: 'neutral', write: false })
const moduleUrl = `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`
const { createProductEvent } = await import(moduleUrl)

test('product events keep analytics useful without collecting drawing content or PII', () => {
  const event = createProductEvent('reading_completed', { planId: 'deep', letter: 'private text', email: 'a@example.com', credits: 3, locale: 'zh' }, 123)
  assert.deepEqual(event, { name: 'reading_completed', at: 123, properties: { planId: 'deep', credits: 3, locale: 'zh' } })
})
