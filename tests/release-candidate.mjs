import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildReleaseCandidate } from '../src/billing/release-candidate.ts'

test('release candidate states its evidence boundary', () => {
  const candidate = buildReleaseCandidate({ version: '2.391.0', gitSha: 'abc', completedRounds: 20, automatedChecks: ['typecheck', 'typecheck'], realWorldGates: [{ name: 'real_payment', verified: false }, { name: 'real_model', verified: false }] })
  assert.equal(candidate.status, 'candidate')
  assert.deepEqual(candidate.automatedChecks, ['typecheck'])
  assert.deepEqual(candidate.unverified, ['real_payment', 'real_model'])
})
