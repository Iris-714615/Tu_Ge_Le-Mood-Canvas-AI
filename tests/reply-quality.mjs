import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const esbuild = require(require.resolve('esbuild', { paths: [require.resolve('vite')] }))
const bundled = await esbuild.build({ entryPoints: ['src/billing/reply-quality.ts'], bundle: true, format: 'esm', platform: 'neutral', write: false })
const moduleUrl = `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`
const { assessReplyQuality, replySimilarity } = await import(moduleUrl)

test('near-identical replies are flagged as repeated', () => {
  assert.equal(assessReplyQuality('我看见一条向上的线，像在寻找出口。', ['我看见一条向上的线，像在寻找出口。']), 'repeated')
  assert.ok(replySimilarity('今天的线条很轻', '今天的线条很轻。') > 0.8)
})
test('short boilerplate is flagged as generic', () => {
  assert.equal(assessReplyQuality('你可以继续画。', []), 'generic')
})
test('specific unseen language remains fresh', () => {
  assert.equal(assessReplyQuality('右下角的橙色短线把留白切成了两个呼吸区。', []), 'fresh')
})
