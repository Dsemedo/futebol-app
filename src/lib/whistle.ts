let audioCtx: AudioContext | null = null
let whistleBuffer: AudioBuffer | null = null
let whistleEl: HTMLAudioElement | null = null
const activeSources: AudioBufferSourceNode[] = []

const WHISTLE_SRC = '/sounds/referee-full-time.mp3'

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
    const res = await fetch(WHISTLE_SRC)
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
    whistleEl = new Audio(WHISTLE_SRC)
    whistleEl.preload = 'auto'
  }
  return whistleEl
}

/** Stop any in-flight whistle so resume/unlock cannot continue a leftover blast. */
export function stopWhistle(): void {
  while (activeSources.length > 0) {
    const source = activeSources.pop()
    if (!source) break
    try {
      source.stop()
    } catch {
      // Already stopped.
    }
    try {
      source.disconnect()
    } catch {
      // Already disconnected.
    }
  }
  if (whistleEl) {
    try {
      whistleEl.pause()
      whistleEl.currentTime = 0
    } catch {
      // Ignore.
    }
  }
}

function playSilentTap(ctx: AudioContext): void {
  const gain = ctx.createGain()
  gain.gain.value = 0
  const osc = ctx.createOscillator()
  osc.connect(gain)
  gain.connect(ctx.destination)
  osc.start()
  osc.stop(ctx.currentTime + 0.05)
}

/**
 * Resume the audio context on a user tap so a later full-time whistle can play.
 * Must never load or play the whistle file — iOS treats a media fetch during a
 * tap as permission to start that file (the Continuar-after-refresh bug).
 */
export async function unlockAudio(): Promise<void> {
  stopWhistle()
  const ctx = getContext()
  if (!ctx) return
  if (ctx.state === 'suspended') {
    try {
      await ctx.resume()
    } catch {
      // Ignore unlock failures.
    }
  }
  try {
    playSilentTap(ctx)
  } catch {
    // Oscillator unlock is best-effort.
  }
}

/** Three referee whistle blasts — only call when a live match hits full time. */
export async function playWhistle(): Promise<void> {
  stopWhistle()
  const ctx = getContext()
  if (ctx) {
    try {
      if (ctx.state === 'suspended') await ctx.resume()
      const buffer = await loadWhistleBuffer(ctx)
      if (buffer) {
        const source = ctx.createBufferSource()
        source.buffer = buffer
        source.connect(ctx.destination)
        activeSources.push(source)
        source.onended = () => {
          const i = activeSources.indexOf(source)
          if (i >= 0) activeSources.splice(i, 1)
          try {
            source.disconnect()
          } catch {
            // Already disconnected.
          }
        }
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
