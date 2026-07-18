import { useCallback, useEffect, useRef, useState } from 'react'
import { playWhistle } from '../lib/whistle'

export type TimerStatus = 'idle' | 'running' | 'paused' | 'finished'

type Options = {
  durationMinutes: number
  /** When this changes, the clock resets to the full duration. */
  roundId: string | null
  /** Clock may run only while a match round is active. */
  enabled: boolean
}

function secondsLeft(endAt: number, now = Date.now()): number {
  return Math.max(0, Math.ceil((endAt - now) / 1000))
}

export function useMatchTimer({ durationMinutes, roundId, enabled }: Options) {
  const durationSeconds = Math.max(1, durationMinutes) * 60
  const [remainingSeconds, setRemainingSeconds] = useState(durationSeconds)
  const [status, setStatus] = useState<TimerStatus>('idle')
  const endAtRef = useRef<number | null>(null)
  const durationRef = useRef(durationSeconds)
  const statusRef = useRef<TimerStatus>('idle')
  const prevDurationRef = useRef(durationSeconds)
  const prevStatusRef = useRef<TimerStatus>('idle')
  const whistleForRoundRef = useRef<string | null>(null)

  durationRef.current = durationSeconds
  statusRef.current = status

  // Only round changes / match stop start or stop the clock.
  // Adding players must never enter this path.
  useEffect(() => {
    if (!enabled || !roundId) {
      endAtRef.current = null
      setRemainingSeconds(durationRef.current)
      setStatus('idle')
      whistleForRoundRef.current = null
      return
    }

    const full = durationRef.current
    endAtRef.current = Date.now() + full * 1000
    setRemainingSeconds(full)
    setStatus('running')
    whistleForRoundRef.current = null
  }, [enabled, roundId])

  // Whistle once when the clock hits finished for this round.
  useEffect(() => {
    const wasFinished = prevStatusRef.current === 'finished'
    prevStatusRef.current = status
    if (status !== 'finished' || wasFinished || !roundId) return
    if (whistleForRoundRef.current === roundId) return
    whistleForRoundRef.current = roundId
    void playWhistle()
  }, [status, roundId])

  // Duration setting changes apply only when the clock is idle (not mid-match),
  // or when the user explicitly changes minutes while paused — never on pause itself.
  useEffect(() => {
    if (prevDurationRef.current === durationSeconds) return
    prevDurationRef.current = durationSeconds

    if (statusRef.current === 'idle') {
      setRemainingSeconds(durationSeconds)
      endAtRef.current = null
    } else if (statusRef.current === 'paused') {
      setRemainingSeconds(durationSeconds)
      endAtRef.current = null
    }
    // While running/finished, keep the live remaining time; duration is for the next round.
  }, [durationSeconds])

  useEffect(() => {
    if (status !== 'running') return undefined

    const tick = () => {
      const endAt = endAtRef.current
      if (endAt == null) return
      const left = secondsLeft(endAt)
      setRemainingSeconds(left)
      if (left <= 0) {
        endAtRef.current = null
        setStatus('finished')
      }
    }

    tick()
    const id = window.setInterval(tick, 100)
    return () => window.clearInterval(id)
  }, [status])

  const pause = useCallback(() => {
    if (statusRef.current !== 'running') return
    const endAt = endAtRef.current
    const left = endAt == null ? remainingSeconds : secondsLeft(endAt)
    endAtRef.current = null
    setRemainingSeconds(left)
    setStatus(left <= 0 ? 'finished' : 'paused')
  }, [remainingSeconds])

  const resume = useCallback(() => {
    if (statusRef.current !== 'paused' && statusRef.current !== 'finished') return
    setRemainingSeconds((left) => {
      const next =
        statusRef.current === 'finished' || left <= 0 ? durationRef.current : left
      endAtRef.current = Date.now() + next * 1000
      return next
    })
    setStatus('running')
  }, [])

  const reset = useCallback(() => {
    const full = durationRef.current
    setRemainingSeconds(full)
    if (enabled && roundId) {
      endAtRef.current = Date.now() + full * 1000
      setStatus('running')
    } else {
      endAtRef.current = null
      setStatus('idle')
    }
  }, [enabled, roundId])

  const adjustRemaining = useCallback((deltaSeconds: number) => {
    setRemainingSeconds((current) => {
      const base =
        statusRef.current === 'running' && endAtRef.current != null
          ? secondsLeft(endAtRef.current)
          : current
      const next = Math.max(0, base + deltaSeconds)

      if (next <= 0) {
        endAtRef.current = null
        setStatus('finished')
        return 0
      }

      if (statusRef.current === 'running') {
        endAtRef.current = Date.now() + next * 1000
      } else if (statusRef.current === 'finished') {
        endAtRef.current = null
        setStatus('paused')
      }
      return next
    })
  }, [])

  return {
    remainingSeconds,
    status,
    pause,
    resume,
    reset,
    adjustRemaining,
  }
}
