import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyPrivacyChoice, canSendToServer, defaultPrivacySettings, exportableData } from '../src/billing/privacy-controls.ts'

test('local-first privacy is the safe default', () => {
  assert.equal(canSendToServer(defaultPrivacySettings, 'artwork'), false)
  assert.deepEqual(exportableData(defaultPrivacySettings), ['drawings', 'letters', 'settings'])
})

test('account sync is explicit and reversible', () => {
  const synced = applyPrivacyChoice(defaultPrivacySettings, 'account_sync')
  assert.equal(canSendToServer(synced, 'correction'), true)
  const local = applyPrivacyChoice(synced, 'local_only')
  assert.equal(local.syncArtworks, false)
  assert.equal(local.analytics, false)
})
