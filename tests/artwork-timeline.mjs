import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildArtworkTimeline, compareArtworkSnapshots } from '../src/billing/artwork-timeline.ts'

test('compares two drawings by palette and story depth', () => {
  const delta = compareArtworkSnapshots({ id: 1, title: 'first', mood: '紧张', palette: [{ name: '蓝', share: 20 }] }, { id: 2, title: 'second', mood: '平静', palette: [{ name: '蓝', share: 40 }], note: '这次我愿意停一下' })
  assert.equal(delta.moodChanged, true)
  assert.deepEqual(delta.paletteShift, ['蓝'])
  assert.equal(delta.storyShift, 'deeper')
  assert.match(delta.prompt, /哪句话/)
})

test('timeline is ordered and bounded', () => {
  assert.deepEqual(buildArtworkTimeline([{ id: 3, title: 'c' }, { id: 1, title: 'a' }, { id: 2, title: 'b' }], 2).map(item => item.id), [2, 3])
})
