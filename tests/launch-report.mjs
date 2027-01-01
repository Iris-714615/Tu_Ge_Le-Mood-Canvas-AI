import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildLaunchReport } from '../src/billing/launch-report.ts'

test('launch report turns readiness into operator actions', () => {
  const report = buildLaunchReport({ version: '2.372.0', ready: false, blockers: ['account_db'], warnings: ['site_url'] })
  assert.equal(report.headline, 'release_candidate_blocked')
  assert.deepEqual(report.nextActions, ['resolve:account_db', 'review:site_url'])
})
