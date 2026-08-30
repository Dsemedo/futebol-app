let audioCtx: AudioContext | null = null
let whistleBuffer: AudioBuffer | null = null
let whistleEl: HTMLAudioElement | null = null

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AudioCtx) return null
  if (!audioCtx) audioCtx = new AudioCtx()
  return audioCtx
}

async function loadWhistleBuffer(ctx: AudioContext): Promise<AudioBuffer | null> {
  if (whistleBuffer) return whistleBuffer
  try {
    const res = await fetch('/sounds/referee-full-time.mp3')
    if (!res.ok) return null
    const data = await res.arrayBuffer()
    whistleBuffer = await ctx.decodeAudioData(data.slice(0))
    return whistleBuffer
  } catch {
    return null
  }
}

function getWhistleElement(): HTMLAudioElement | null {
  if (typeof window === 'undefined') return null
  if (!whistleEl) {
    whistleEl = new Audio('/sounds/referee-full-time.mp3')
    whistleEl.preload = 'auto'
  }
  return whistleEl
}

/** Resume the audio context on a user tap. Does not play the whistle. */
export async function unlockAudio(): Promise<void> {
  const ctx = getContext()
  if (ctx?.state === 'suspended') {
    try {
      await ctx.resume()
    } catch {
      // Ignore unlock failures.
    }
  }
  if (ctx) void loadWhistleBuffer(ctx)
}

/** Three referee whistle blasts — only call when a live match hits full time. */
export async function playWhistle(): Promise<void> {
  const ctx = getContext()
  if (ctx) {
    try {
      if (ctx.state === 'suspended') await ctx.resume()
      const buffer = await loadWhistleBuffer(ctx)
      if (buffer) {
        const source = ctx.createBufferSource()
        source.buffer = buffer
        source.connect(ctx.destination)
        source.start(0)
        return
      }
    } catch {
      // fall through to element playback
    }
  }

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
