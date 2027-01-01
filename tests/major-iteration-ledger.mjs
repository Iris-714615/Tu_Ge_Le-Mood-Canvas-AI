import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

const ledger = await readFile('docs/ITERATION_V470_V489.md', 'utf8')

test('major breakthrough ledger contains twenty rounds from V470 through V489', () => {
  const rounds = [...ledger.matchAll(/^\|\s*(\d+)\s*\|\s*V(\d+)\s*\|/gm)].map(match => [Number(match[1]), Number(match[2])])
  assert.equal(rounds.length, 20)
  assert.deepEqual(rounds.map(item => item[0]), Array.from({ length: 20 }, (_, index) => index + 1))
  assert.deepEqual(rounds.map(item => item[1]), Array.from({ length: 20 }, (_, index) => 470 + index))
})
