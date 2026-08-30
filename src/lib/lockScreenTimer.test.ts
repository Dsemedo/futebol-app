import assert from 'node:assert/strict'
import {
  LOCK_SCREEN_APP_TITLE,
  keepAliveSeekTarget,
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

assert.equal(keepAliveSeekTarget(10, 12, true), null, 'do not seek on a 2s tick drift')
assert.equal(keepAliveSeekTarget(10, 11, true), null)
assert.equal(keepAliveSeekTarget(70, 10, true), 10, 'seek once when user jumps remaining')
assert.equal(keepAliveSeekTarget(0, 30, false), 30)
assert.equal(keepAliveSeekTarget(3, 3.2, false), null)
