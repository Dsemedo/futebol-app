import assert from 'node:assert/strict'
import { shouldPlayFullTimeWhistle } from './useMatchTimer'

assert.equal(shouldPlayFullTimeWhistle('running', 'finished', 0, true), true)

assert.equal(shouldPlayFullTimeWhistle('idle', 'finished', 0, true), false)
assert.equal(shouldPlayFullTimeWhistle('paused', 'finished', 0, true), false)
assert.equal(shouldPlayFullTimeWhistle('finished', 'finished', 0, true), false)
assert.equal(shouldPlayFullTimeWhistle('running', 'paused', 400, true), false)
assert.equal(shouldPlayFullTimeWhistle('paused', 'running', 400, true), false)
assert.equal(shouldPlayFullTimeWhistle('idle', 'running', 400, true), false)
assert.equal(shouldPlayFullTimeWhistle('finished', 'running', 420, true), false)

// Refresh while paused, then Continuar — never a full-time blast.
assert.equal(shouldPlayFullTimeWhistle('paused', 'running', 400, false), false)
assert.equal(shouldPlayFullTimeWhistle('paused', 'running', 400, true), false)

// Do not fire until this tab actually ran with time left (armed).
assert.equal(shouldPlayFullTimeWhistle('running', 'finished', 0, false), false)

// Remaining must be zero — a running clock with time left is not full time.
assert.equal(shouldPlayFullTimeWhistle('running', 'finished', 400, true), false)
