import assert from 'node:assert/strict'
import { test } from 'node:test'
import { revokeOtherDevices, summarizeDevices } from '../src/billing/account-devices.ts'

test('account center can explain device continuity', () => {
  const now = 1_000_000
  const devices = [{ id: 'a', label: 'Mac', lastSeenAt: now, current: true, trusted: true }, { id: 'b', label: 'Phone', lastSeenAt: now - 40 * 24 * 60 * 60 * 1000, current: false, trusted: true }]
  assert.deepEqual(summarizeDevices(devices, now), { total: 2, active: 1, current: 'Mac', trusted: 2 })
})

test('revoking other devices preserves the current device', () => {
  const devices = revokeOtherDevices([{ id: 'a', label: 'Mac', lastSeenAt: 1, current: true, trusted: true }, { id: 'b', label: 'Phone', lastSeenAt: 1, current: false, trusted: true }], 'a')
  assert.equal(devices[0]?.trusted, true)
  assert.equal(devices[1]?.trusted, false)
})
