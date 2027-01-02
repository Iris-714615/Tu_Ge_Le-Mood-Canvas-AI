import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadBilling } from './billing-sqlite.mjs'
const { meaningChoices, selectedMeaning } = await loadBilling('../reading-memory')
const { redundantRewrite } = await loadBilling('reply-quality')
const saved = { subject: '蓝线', meaning: '回家的小路' }
const cards = [{ id: 17, title: '那天', note: '不要发送', personalMeanings: [{ subject: 'rain', meaning: '音乐' }, saved, saved] }]

test('a matching meaning stays detached until selected and cannot migrate to another meaning', () => {
  const choices = meaningChoices(cards, '画了蓝线')
  assert.equal(choices.length, 2)
  assert.equal(choices[0].match, true)
  assert.ok(!JSON.stringify(choices).includes('不要发送'))
  assert.ok(!choices[0].key.includes(saved.meaning))
  assert.equal(selectedMeaning(choices, null, '蓝线', false), null)
  assert.deepEqual(selectedMeaning(choices, choices[0], '蓝线', false), saved)
  assert.equal(selectedMeaning(choices, choices[0], '  ', false), null)
  assert.equal(selectedMeaning(choices, choices[0], '我说错了', true), null)
  assert.equal(selectedMeaning([{ ...choices[0], value: { ...saved, meaning: '别的事' } }], choices[0], '蓝线', false), null)
})
test('a substring inside an English word does not trigger a suggestion', () => {
  assert.ok(!meaningChoices(cards, 'train').some(item => item.match))
  assert.equal(meaningChoices(cards, 'RAIN.')[0].value.subject, 'rain')
})
test('new facts, reversed roles and corrections are retained even for very similar replies', () => {
  const text = '你今天陪她一起沿着这条有蓝色小点的路慢慢散步，一直走到右边的那个路口才停下。'
  assert.equal(redundantRewrite(text.replace('。', '！'), [text]), true)
  for (const edit of ['她今天陪你','你昨天陪她','你今天没陪她']) assert.equal(redundantRewrite(text.replace('你今天陪她',edit), [text], true), false)
  assert.equal(redundantRewrite(text.replace('路口', '门口'), [text]), false)
  assert.equal(redundantRewrite(text.replace('一起', '一同'), [text], true), true)
})
