import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

const ledger = await readFile('docs/ITERATION_20_LEDGER.md', 'utf8')

test('the iteration ledger contains all 20 planned rounds', () => {
  const rounds = [...ledger.matchAll(/^\|\s*(\d+)\s*\|\s*V(\d+)\s*\|/gm)].map(match => [Number(match[1]), Number(match[2])])
  assert.equal(rounds.length, 20)
  assert.deepEqual(rounds.map(item => item[0]), Array.from({ length: 20 }, (_, index) => index + 1))
  assert.deepEqual(rounds.map(item => item[1]), Array.from({ length: 20 }, (_, index) => 450 + index))
})
