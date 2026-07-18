let audioCtx: AudioContext | null = null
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

function getWhistleElement(): HTMLAudioElement | null {
  if (typeof window === 'undefined') return null
  if (!whistleEl) {
    whistleEl = new Audio('/sounds/full-time-whistle.wav')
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
  if (!audio) return
  try {
    audio.muted = true
    audio.currentTime = 0
    await audio.play()
    audio.pause()
    audio.currentTime = 0
    audio.muted = false
  } catch {
    // Ignore unlock failures (will retry on next tap).
  }
}

function playSynthFallback(ctx: AudioContext) {
  const t = ctx.currentTime
  const duration = 1.35
  const master = ctx.createGain()
  master.gain.setValueAtTime(0.0001, t)
  master.gain.exponentialRampToValueAtTime(0.55, t + 0.03)
  master.gain.setValueAtTime(0.55, t + duration - 0.22)
  master.gain.exponentialRampToValueAtTime(0.0001, t + duration)
  master.connect(ctx.destination)

  // Piercing carrier + harmonic (pea whistle character).
  for (const [freq, level] of [
    [2650, 0.55],
    [3180, 0.32],
    [3950, 0.12],
  ] as const) {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    const lfo = ctx.createOscillator()
    const lfoGain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(freq, t)
    lfo.frequency.setValueAtTime(30, t)
    lfoGain.gain.setValueAtTime(freq * 0.012, t)
    lfo.connect(lfoGain)
    lfoGain.connect(osc.frequency)
    gain.gain.value = level
    osc.connect(gain)
    gain.connect(master)
    osc.start(t)
    lfo.start(t)
    osc.stop(t + duration + 0.02)
    lfo.stop(t + duration + 0.02)
  }

  // Breath / air noise through a tight band around the whistle.
  const noiseDuration = duration
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * noiseDuration), ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1
  const noise = ctx.createBufferSource()
  noise.buffer = buffer
  const filter = ctx.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.value = 2900
  filter.Q.value = 6
  const noiseGain = ctx.createGain()
  noiseGain.gain.value = 0.22
  noise.connect(filter)
  filter.connect(noiseGain)
  noiseGain.connect(master)
  noise.start(t)
  noise.stop(t + noiseDuration)
}

/** Long referee full-time whistle when the match clock hits zero. */
export async function playWhistle(): Promise<void> {
  const audio = getWhistleElement()
  if (audio) {
    try {
      audio.pause()
      audio.currentTime = 0
      audio.muted = false
      audio.volume = 1
      await audio.play()
      return
    } catch {
      // Fall through to synthesized whistle.
    }
  }

  const ctx = getContext()
  if (!ctx) return
  try {
    if (ctx.state === 'suspended') await ctx.resume()
  } catch {
    return
  }
  playSynthFallback(ctx)
}
