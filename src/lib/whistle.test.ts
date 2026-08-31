import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { unlockAudio, playWhistle, stopWhistle } from './whistle'

const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'whistle.ts'), 'utf8')
const unlockStart = src.indexOf('export async function unlockAudio')
const playStart = src.indexOf('export async function playWhistle')
assert.ok(unlockStart >= 0 && playStart > unlockStart)
const unlockFn = src.slice(unlockStart, playStart)

assert.equal(
  unlockFn.includes('referee-full-time'),
  false,
  'unlockAudio must not load the whistle file (iOS may autoplay it on Continuar)',
)
assert.equal(unlockFn.includes('loadWhistleBuffer'), false)
assert.equal(unlockFn.includes('getWhistleElement'), false)
assert.equal(unlockFn.includes('stopWhistle'), true)
assert.equal(src.includes("createGain()"), true)

await unlockAudio()
stopWhistle()
await playWhistle()
