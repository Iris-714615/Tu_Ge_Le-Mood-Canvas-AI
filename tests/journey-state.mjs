import assert from 'node:assert/strict'
import { test } from 'node:test'
import { advanceJourney, createJourney, journeyProgress, shouldInviteSignIn } from '../src/billing/journey-state.ts'

test('journey gives a first value before asking for an account', () => {
  let state = createJourney(1)
  state = advanceJourney(state, 'started', 2)
  state = advanceJourney(state, 'marked', 3)
  state = advanceJourney(state, 'wrote', 4)
  state = advanceJourney(state, 'read', 5)
  assert.equal(state.firstValueSeen, true)
  assert.equal(journeyProgress(state), 80)
  assert.equal(shouldInviteSignIn(state, false), true)
})

test('saving remains the terminal stage and signed-in users are not interrupted', () => {
  const state = advanceJourney(advanceJourney(createJourney(), 'started'), 'saved')
  assert.equal(state.stage, 'save')
  assert.equal(shouldInviteSignIn(state, true), false)
})
