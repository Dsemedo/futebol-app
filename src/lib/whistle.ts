let audioCtx: AudioContext | null = null
let whistleEl: HTMLAudioElement | null = null
let whistleUnlocked = false

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AudioCtx) return null
  if (!audioCtx) audioCtx = new AudioCtx()
  return audioCtx
}

function getWhistleElement(): HTMLAudioElement | null {
  if (typeof window === 'undefined') return null
  if (!whistleEl) {
    // Real referee end-of-match style: three short whistle blasts.
    whistleEl = new Audio('/sounds/referee-full-time.mp3')
    whistleEl.preload = 'auto'
  }
  return whistleEl
}

/** Call after a user tap so mobile browsers allow sound later. */
export async function unlockAudio(): Promise<void> {
  const ctx = getContext()
  if (ctx?.state === 'suspended') {
    try {
      await ctx.resume()
    } catch {
      // Ignore unlock failures.
    }
  }

  const audio = getWhistleElement()
  if (!audio || whistleUnlocked) return
  try {
    audio.muted = true
    audio.currentTime = 0
    await audio.play()
    audio.pause()
    audio.currentTime = 0
    audio.muted = false
    whistleUnlocked = true
  } catch {
    // Ignore unlock failures (will retry on next tap).
  }
}

/** Three referee whistle blasts for full time. */
export async function playWhistle(): Promise<void> {
  const audio = getWhistleElement()
  if (!audio) return

  try {
    audio.pause()
    audio.currentTime = 0
    audio.muted = false
    audio.volume = 1
    await audio.play()
  } catch {
    // If autoplay is blocked, unlock on the next user tap.
  }
}
