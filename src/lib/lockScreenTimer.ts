import { isAppleMobile, shouldPublishLockScreenMediaMetadata } from './platform'
import { unlockAudio } from './whistle'

/** Long fallback for Android. iPhone uses a silent clip that matches the match length. */
const KEEP_ALIVE_SRC = '/sounds/silence-long.m4a'
const SILENCE_SAMPLE_RATE = 8000
export const LOCK_SCREEN_APP_TITLE = 'Meu Racha'

export type LockScreenStatus = 'idle' | 'running' | 'paused' | 'finished'

export type LockScreenTimerInput = {
  status: LockScreenStatus
  remainingSeconds: number
  durationSeconds: number
  /** e.g. "Time A × Time B · 2ª seguida" */
  subtitle?: string
  detail?: string
  canControl?: boolean
  onPause?: () => void
  onResume?: () => void
}

export type LockScreenLiveState = {
  /** True when we believe the OS media session / silent audio is active. */
  active: boolean
  /** True when running but keep-alive failed (needs a tap). */
  needsGesture: boolean
}

type Listener = (state: LockScreenLiveState) => void

let keepAliveAudio: HTMLAudioElement | null = null
let keepAliveUrl: string | null = null
let keepAliveDuration = 0
let handlersBound = false
let visibilityBound = false
let lastMetaKey = ''
let savedDocumentTitle: string | null = null
let lastInput: LockScreenTimerInput | null = null
let prevStatus: LockScreenStatus = 'idle'
let liveState: LockScreenLiveState = { active: false, needsGesture: false }
const listeners = new Set<Listener>()

const controls = {
  canControl: false,
  onPause: undefined as (() => void) | undefined,
  onResume: undefined as (() => void) | undefined,
}

let cachedArtwork: MediaImage[] | null = null

export function matchElapsedSeconds(
  durationSeconds: number,
  remainingSeconds: number,
): number {
  const duration = Math.max(1, durationSeconds)
  return Math.min(duration, Math.max(0, duration - Math.max(0, remainingSeconds)))
}

/** 8-bit mono silence. Midpoint 128 is true digital silence (0 would click). */
export function makeSilentWavBlob(durationSec: number): Blob {
  const sampleRate = SILENCE_SAMPLE_RATE
  const numFrames = sampleRate * Math.max(1, Math.round(durationSec))
  const dataSize = numFrames
  const buffer = new ArrayBuffer(44 + dataSize)
  const view = new DataView(buffer)
  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i))
    }
  }
  writeStr(0, 'RIFF')
  view.setUint32(4, 36 + dataSize, true)
  writeStr(8, 'WAVE')
  writeStr(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate, true)
  view.setUint16(32, 1, true)
  view.setUint16(34, 8, true)
  writeStr(36, 'data')
  view.setUint32(40, dataSize, true)
  new Uint8Array(buffer, 44).fill(128)
  return new Blob([buffer], { type: 'audio/wav' })
}

function artwork(): MediaImage[] {
  if (cachedArtwork) return cachedArtwork
  if (typeof window === 'undefined') return []
  const origin = window.location.origin
  cachedArtwork = [
    { src: `${origin}/icons/icon-192.png`, sizes: '192x192', type: 'image/png' },
    { src: `${origin}/icons/icon-512.png`, sizes: '512x512', type: 'image/png' },
  ]
  return cachedArtwork
}

function configureAudio(audio: HTMLAudioElement, loop: boolean): void {
  audio.preload = 'auto'
  audio.volume = 0.01
  audio.loop = loop
  audio.setAttribute('playsinline', 'true')
  audio.setAttribute('webkit-playsinline', 'true')
  audio.setAttribute('x-webkit-airplay', 'deny')
  if ('disableRemotePlayback' in audio) {
    audio.disableRemotePlayback = true
  }
}

function releaseKeepAlive(): void {
  if (keepAliveAudio) {
    try {
      keepAliveAudio.pause()
      keepAliveAudio.removeAttribute('src')
      keepAliveAudio.load()
    } catch {
      // ignore
    }
    keepAliveAudio = null
  }
  if (keepAliveUrl) {
    URL.revokeObjectURL(keepAliveUrl)
    keepAliveUrl = null
  }
  keepAliveDuration = 0
}

function claimAudioSession(): void {
  const session = (
    navigator as Navigator & { audioSession?: { type: string } }
  ).audioSession
  if (!session) return
  try {
    session.type = 'playback'
  } catch {
    // ignore
  }
}

function getKeepAliveAudio(durationSeconds: number): HTMLAudioElement | null {
  if (typeof window === 'undefined') return null

  const duration = Math.max(1, Math.round(durationSeconds))
  const exact = isAppleMobile()
  if (keepAliveAudio && keepAliveDuration === duration) return keepAliveAudio

  releaseKeepAlive()

  const audio = new Audio()
  if (exact) {
    // Exact-length silence: iOS shows this file's native progress as the
    // match clock. No title/metadata updates, so the card does not blink
    // and Now Playing stays tied to this PWA — not Arena Ops / another icon.
    const blob = makeSilentWavBlob(duration)
    keepAliveUrl = URL.createObjectURL(blob)
    audio.src = keepAliveUrl
    configureAudio(audio, false)
  } else {
    audio.src = KEEP_ALIVE_SRC
    configureAudio(audio, true)
  }

  keepAliveAudio = audio
  keepAliveDuration = duration
  return audio
}

function setLiveState(next: LockScreenLiveState): void {
  if (liveState.active === next.active && liveState.needsGesture === next.needsGesture) {
    return
  }
  liveState = next
  for (const listener of listeners) listener(liveState)
}

export function getLockScreenLiveState(): LockScreenLiveState {
  return liveState
}

export function subscribeLockScreenLiveState(listener: Listener): () => void {
  listeners.add(listener)
  listener(liveState)
  return () => {
    listeners.delete(listener)
  }
}

async function startKeepAlive(input: LockScreenTimerInput): Promise<boolean> {
  const audio = getKeepAliveAudio(input.durationSeconds)
  if (!audio) return false
  claimAudioSession()

  const elapsed = matchElapsedSeconds(input.durationSeconds, input.remainingSeconds)
  const exact = isAppleMobile()

  try {
    if (audio.paused) {
      if (exact && Math.abs(audio.currentTime - elapsed) > 0.5) {
        audio.currentTime = elapsed
      }
      await audio.play()
      return !audio.paused
    }

    // Already playing: only seek on a real jump (pause/resume, +1 min, sync).
    // Seeking every tick makes the lock-screen card blink.
    if (exact && Math.abs(audio.currentTime - elapsed) > 2) {
      audio.currentTime = elapsed
    }
    return true
  } catch {
    return false
  }
}

function pauseKeepAlive(): void {
  if (!keepAliveAudio) return
  try {
    keepAliveAudio.pause()
  } catch {
    // ignore
  }
}

function stopKeepAlive(): void {
  if (!keepAliveAudio) return
  try {
    keepAliveAudio.pause()
    keepAliveAudio.currentTime = 0
  } catch {
    // ignore
  }
}

function isKeepAlivePlaying(): boolean {
  return Boolean(keepAliveAudio && !keepAliveAudio.paused)
}

function clearMediaSession(): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return
  try {
    navigator.mediaSession.metadata = null
    navigator.mediaSession.playbackState = 'none'
    if ('setPositionState' in navigator.mediaSession) {
      navigator.mediaSession.setPositionState()
    }
  } catch {
    // ignore
  }
}

function restoreDocumentTitle(): void {
  if (savedDocumentTitle !== null) {
    document.title = savedDocumentTitle
    savedDocumentTitle = null
  }
}

function ensureHandlers(): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return
  if (handlersBound) return
  handlersBound = true

  try {
    navigator.mediaSession.setActionHandler('play', () => {
      if (controls.canControl) controls.onResume?.()
    })
    navigator.mediaSession.setActionHandler('pause', () => {
      if (controls.canControl) controls.onPause?.()
    })
  } catch {
    // Some browsers reject handlers.
  }
}

function ensureVisibilityResume(): void {
  if (typeof document === 'undefined' || visibilityBound) return
  visibilityBound = true

  const resume = () => {
    if (document.visibilityState !== 'visible') return
    if (!lastInput || lastInput.status !== 'running') return
    void unlockAudio()
    void syncLockScreenTimer(lastInput)
  }

  document.addEventListener('visibilitychange', resume)
  window.addEventListener('pageshow', resume)
  window.addEventListener('focus', resume)
}

function applyPageTitle(): void {
  if (typeof document === 'undefined') return
  if (savedDocumentTitle === null) savedDocumentTitle = document.title
  if (document.title !== LOCK_SCREEN_APP_TITLE) {
    document.title = LOCK_SCREEN_APP_TITLE
  }
}

function applyMetadata(input: LockScreenTimerInput): void {
  applyPageTitle()

  // iPhone: leave Media Session alone. Rewriting title/metadata every tick
  // blinks the lock-screen card and makes iOS open another PWA (Arena Ops).
  if (!shouldPublishLockScreenMediaMetadata(isAppleMobile())) return

  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return

  ensureHandlers()

  const title =
    input.status === 'finished'
      ? 'Tempo esgotado'
      : input.status === 'paused'
        ? 'Pausado'
        : LOCK_SCREEN_APP_TITLE
  const artist = input.subtitle?.trim() || 'Partida em andamento'
  const album = input.detail?.trim() || LOCK_SCREEN_APP_TITLE
  const metaKey = `${title}|${artist}|${album}|${input.status}`

  try {
    const session = navigator.mediaSession
    if (metaKey !== lastMetaKey || !session.metadata) {
      lastMetaKey = metaKey
      session.metadata = new MediaMetadata({
        title,
        artist,
        album,
        artwork: artwork(),
      })
    }

    navigator.mediaSession.playbackState =
      input.status === 'running' ? 'playing' : 'paused'

    const duration = Math.max(1, input.durationSeconds)
    const elapsed = matchElapsedSeconds(duration, input.remainingSeconds)
    if ('setPositionState' in navigator.mediaSession) {
      navigator.mediaSession.setPositionState({
        duration,
        playbackRate: 1,
        position: elapsed,
      })
    }
  } catch {
    // ignore metadata failures
  }
}

/**
 * Keeps a Media Session alive so Android/iOS can show the match clock on the
 * lock screen / Control Center while the countdown is running.
 */
export async function syncLockScreenTimer(input: LockScreenTimerInput): Promise<void> {
  if (typeof window === 'undefined') return

  lastInput = input
  controls.canControl = Boolean(input.canControl)
  controls.onPause = input.onPause
  controls.onResume = input.onResume
  ensureVisibilityResume()

  const becameFinished = input.status === 'finished' && prevStatus === 'running'
  prevStatus = input.status

  if (becameFinished) {
    stopKeepAlive()
    applyMetadata(input)
    setLiveState({ active: false, needsGesture: false })
    // Whistle stays in useMatchTimer to avoid double blasts.
    return
  }

  const active = input.status === 'running' || input.status === 'paused'
  if (!active) {
    stopKeepAlive()
    releaseKeepAlive()
    clearMediaSession()
    restoreDocumentTitle()
    lastMetaKey = ''
    setLiveState({ active: false, needsGesture: false })
    return
  }

  if (input.status === 'running') {
    const ok = await startKeepAlive(input)
    applyMetadata(input)
    setLiveState({
      active: ok || isKeepAlivePlaying(),
      needsGesture: !ok && !isKeepAlivePlaying(),
    })
    return
  }

  pauseKeepAlive()
  applyMetadata(input)
  setLiveState({ active: true, needsGesture: false })
}

/** Call from a user tap to re-arm lock-screen playback. */
export async function reactivateLockScreenTimer(): Promise<boolean> {
  await unlockAudio()
  if (!lastInput || (lastInput.status !== 'running' && lastInput.status !== 'paused')) {
    return false
  }
  await syncLockScreenTimer(lastInput)
  return isKeepAlivePlaying() || lastInput.status === 'paused'
}

export function stopLockScreenTimer(): void {
  lastInput = null
  prevStatus = 'idle'
  stopKeepAlive()
  releaseKeepAlive()
  clearMediaSession()
  restoreDocumentTitle()
  lastMetaKey = ''
  setLiveState({ active: false, needsGesture: false })
}
