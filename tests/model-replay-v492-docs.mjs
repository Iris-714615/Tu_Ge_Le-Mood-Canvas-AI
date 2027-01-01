import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

const doc = await readFile('docs/ITERATION_V492_LIVE_MODEL_GATE.md', 'utf8')
const release = await readFile('docs/RELEASE_CANDIDATE_2.394.md', 'utf8')

test('V492 records the real local model gate result', () => {
  assert.match(doc, /7 个固定样本全部通过/)
  assert.match(doc, /live_local_model/)
  assert.match(doc, /人工盲评要求/)
})

test('V2.394 release candidate reports live evidence without overstating launch', () => {
  assert.match(release, /7\/7/)
  assert.match(release, /0\.964/)
  assert.match(release, /真实支付 provider/)
})
