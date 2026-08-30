import { isAppleMobile, shouldPublishLockScreenMediaMetadata } from './platform'
import { formatClock } from './racha'
import { unlockAudio } from './whistle'

/** One hour of digital silence — long enough that iOS never restarts the track mid-match. */
const KEEP_ALIVE_SRC = '/sounds/silence-long.m4a'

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

function getKeepAliveAudio(): HTMLAudioElement | null {
  if (typeof window === 'undefined') return null
  if (keepAliveAudio) return keepAliveAudio

  const audio = new Audio(KEEP_ALIVE_SRC)
  audio.preload = 'auto'
  audio.volume = 0.01
  audio.setAttribute('playsinline', 'true')
  audio.setAttribute('webkit-playsinline', 'true')
  audio.setAttribute('x-webkit-airplay', 'deny')
  if ('disableRemotePlayback' in audio) {
    audio.disableRemotePlayback = true
  }

  // A 2s looping clip made iOS post a new Now Playing banner on every restart.
  // Use a 60-minute file instead. On iPhone, never set loop — iOS treats a
  // loop wrap as a new track. Restart only if the hour actually ends.
  audio.loop = !isAppleMobile()
  audio.addEventListener('ended', () => {
    if (!lastInput || lastInput.status !== 'running') return
    try {
      audio.currentTime = 0
      void audio.play()
    } catch {
      // ignore
    }
  })

  keepAliveAudio = audio
  return keepAliveAudio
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

async function startKeepAlive(): Promise<boolean> {
  const audio = getKeepAliveAudio()
  if (!audio) return false
  try {
    if (audio.paused) {
      audio.currentTime = 0
      await audio.play()
    }
    return !audio.paused
  } catch {
    return false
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

function applyMetadata(input: LockScreenTimerInput): void {
  const clock = formatClock(input.remainingSeconds)
  if (savedDocumentTitle === null) savedDocumentTitle = document.title
  document.title = `${clock} · Meu Racha`

  // On iPhone, the page title is what Now Playing uses to stay tied to this
  // PWA. Publishing MediaMetadata makes iOS forget the source and open
  // another home-screen web app when the lock-screen card is tapped.
  if (!shouldPublishLockScreenMediaMetadata(isAppleMobile())) return

  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return

  ensureHandlers()

  const title =
    input.status === 'finished'
      ? 'Tempo esgotado'
      : input.status === 'paused'
        ? `${clock} (pausado)`
        : clock
  const artist = input.subtitle?.trim() || 'Partida em andamento'
  const album = input.detail?.trim() || 'Meu Racha'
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
    const elapsed = Math.min(
      duration,
      Math.max(0, duration - Math.max(0, input.remainingSeconds)),
    )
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
    clearMediaSession()
    restoreDocumentTitle()
    lastMetaKey = ''
    setLiveState({ active: false, needsGesture: false })
    return
  }

  if (input.status === 'running') {
    const ok = await startKeepAlive()
    applyMetadata(input)
    setLiveState({
      active: ok || isKeepAlivePlaying(),
      needsGesture: !ok && !isKeepAlivePlaying(),
    })
    return
  }

  // Paused: keep metadata, stop keep-alive so the OS shows paused.
  stopKeepAlive()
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
  clearMediaSession()
  restoreDocumentTitle()
  lastMetaKey = ''
  setLiveState({ active: false, needsGesture: false })
}
