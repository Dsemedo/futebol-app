import assert from 'node:assert/strict'
import { shouldPlayFullTimeWhistle } from './useMatchTimer'

assert.equal(shouldPlayFullTimeWhistle('running', 'finished'), true)
assert.equal(shouldPlayFullTimeWhistle('idle', 'finished'), false)
assert.equal(shouldPlayFullTimeWhistle('paused', 'finished'), false)
assert.equal(shouldPlayFullTimeWhistle('finished', 'finished'), false)
assert.equal(shouldPlayFullTimeWhistle('running', 'paused'), false)
assert.equal(shouldPlayFullTimeWhistle('paused', 'running'), false)
assert.equal(shouldPlayFullTimeWhistle('idle', 'running'), false)
assert.equal(shouldPlayFullTimeWhistle('finished', 'running'), false)
