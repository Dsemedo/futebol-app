import assert from 'node:assert/strict'
import {
  LOCK_SCREEN_APP_TITLE,
  keepAliveSrcForDuration,
  matchElapsedSeconds,
} from './lockScreenTimer'

assert.equal(matchElapsedSeconds(7 * 60, 7 * 60), 0)
assert.equal(matchElapsedSeconds(7 * 60, 5 * 60), 2 * 60)
assert.equal(matchElapsedSeconds(7 * 60, 0), 7 * 60)
assert.equal(matchElapsedSeconds(7 * 60, -3), 7 * 60)
assert.equal(LOCK_SCREEN_APP_TITLE, 'Meu Racha')
assert.equal(LOCK_SCREEN_APP_TITLE.includes(':'), false)

assert.equal(keepAliveSrcForDuration(7 * 60), '/sounds/silence-7m.m4a')
assert.equal(keepAliveSrcForDuration(60), '/sounds/silence-1m.m4a')
assert.equal(keepAliveSrcForDuration(30 * 60), '/sounds/silence-30m.m4a')
assert.equal(keepAliveSrcForDuration(0), '/sounds/silence-1m.m4a')
assert.equal(
  keepAliveSrcForDuration(7 * 60).startsWith('blob:'),
  false,
  'iOS must use a same-origin file, not a blob URL',
)
