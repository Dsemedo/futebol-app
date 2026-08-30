import assert from 'node:assert/strict'
import {
  LOCK_SCREEN_APP_TITLE,
  makeSilentWavBlob,
  matchElapsedSeconds,
} from './lockScreenTimer'

assert.equal(matchElapsedSeconds(7 * 60, 7 * 60), 0)
assert.equal(matchElapsedSeconds(7 * 60, 5 * 60), 2 * 60)
assert.equal(matchElapsedSeconds(7 * 60, 0), 7 * 60)
assert.equal(matchElapsedSeconds(7 * 60, -3), 7 * 60)
assert.equal(LOCK_SCREEN_APP_TITLE, 'Meu Racha')
assert.equal(LOCK_SCREEN_APP_TITLE.includes(':'), false, 'app title must not be a ticking clock')

const oneSecond = makeSilentWavBlob(1)
assert.equal(oneSecond.type, 'audio/wav')
assert.equal(oneSecond.size, 44 + 8000)

const sevenMinutes = makeSilentWavBlob(7 * 60)
assert.equal(sevenMinutes.size, 44 + 8000 * 7 * 60)
