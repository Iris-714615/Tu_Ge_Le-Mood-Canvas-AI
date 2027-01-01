import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkInteractionContract, interactionReady } from '../src/billing/accessibility-contract.ts'

test('interaction contract reports user-facing blockers', () => {
  const checks = checkInteractionContract({ hasMainCta: true, ctaHasLabel: true, dialogsHaveClose: true, focusReturn: false, keyboardCanvas: true, reducedMotionHonored: true })
  assert.equal(interactionReady(checks), false)
  assert.equal(checks.find(check => check.key === 'focus_return')?.pass, false)
})

test('fully specified interaction path is ready', () => {
  assert.equal(interactionReady(checkInteractionContract({ hasMainCta: true, ctaHasLabel: true, dialogsHaveClose: true, focusReturn: true, keyboardCanvas: true, reducedMotionHonored: true })), true)
})
