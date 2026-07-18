let audioCtx: AudioContext | null = null

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AudioCtx) return null
  if (!audioCtx) audioCtx = new AudioCtx()
  return audioCtx
}

/** Call after a user tap so mobile browsers allow sound later. */
export async function unlockAudio(): Promise<void> {
  const ctx = getContext()
  if (!ctx) return
  if (ctx.state === 'suspended') {
    try {
      await ctx.resume()
    } catch {
      // Ignore unlock failures.
    }
  }
}

function blast(
  ctx: AudioContext,
  startAt: number,
  duration: number,
  fromHz: number,
  toHz: number,
  peakGain: number,
) {
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = 'sine'
  osc.frequency.setValueAtTime(fromHz, startAt)
  osc.frequency.exponentialRampToValueAtTime(Math.max(1, toHz), startAt + duration)

  gain.gain.setValueAtTime(0.0001, startAt)
  gain.gain.exponentialRampToValueAtTime(peakGain, startAt + 0.02)
  gain.gain.exponentialRampToValueAtTime(peakGain * 0.7, startAt + duration * 0.55)
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration)

  osc.connect(gain)
  gain.connect(ctx.destination)
  osc.start(startAt)
  osc.stop(startAt + duration + 0.02)
}

/** Referee-style double whistle when the match clock hits zero. */
export async function playWhistle(): Promise<void> {
  const ctx = getContext()
  if (!ctx) return

  try {
    if (ctx.state === 'suspended') await ctx.resume()
  } catch {
    return
  }

  const t = ctx.currentTime
  // Two sharp rising blasts.
  blast(ctx, t, 0.22, 1400, 2200, 0.28)
  blast(ctx, t + 0.28, 0.32, 1500, 2400, 0.32)
}
