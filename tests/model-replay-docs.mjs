import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

const doc = await readFile('docs/ITERATION_V490_MODEL_REPLAY.md', 'utf8')
const release = await readFile('docs/RELEASE_CANDIDATE_2.392.md', 'utf8')

test('V490 documents the live model replay boundary', () => {
  assert.match(doc, /真实模型回放基准/)
  assert.match(doc, /evidenceLevel=live_local_model/)
  assert.match(doc, /仍需人工盲评/)
})

test('V2.392 release candidate keeps offline and live evidence separate', () => {
  assert.match(release, /V2\.392\.0/)
  assert.match(release, /离线回放只证明评分器和样本契约稳定/)
  assert.match(release, /真实支付 provider/)
})
