import assert from 'node:assert/strict'
import { LOCK_SCREEN_APP_TITLE, matchElapsedSeconds } from './lockScreenTimer'

assert.equal(matchElapsedSeconds(7 * 60, 7 * 60), 0)
assert.equal(matchElapsedSeconds(7 * 60, 5 * 60), 2 * 60)
assert.equal(matchElapsedSeconds(7 * 60, 0), 7 * 60)
assert.equal(matchElapsedSeconds(7 * 60, -3), 7 * 60)
assert.equal(LOCK_SCREEN_APP_TITLE, 'Meu Racha')
assert.equal(LOCK_SCREEN_APP_TITLE.includes(':'), false)
