import { useCallback, useEffect, useRef, useState } from 'react'

export type TimerStatus = 'idle' | 'running' | 'paused' | 'finished'

type Options = {
  durationMinutes: number
  /** When this changes, the clock resets to the full duration. */
  roundId: string | null
  /** Clock may run only while a match round is active. */
  enabled: boolean
}

export function useMatchTimer({ durationMinutes, roundId, enabled }: Options) {
  const durationSeconds = Math.max(1, durationMinutes) * 60
  const [remainingSeconds, setRemainingSeconds] = useState(durationSeconds)
  const [status, setStatus] = useState<TimerStatus>('idle')
  const endAtRef = useRef<number | null>(null)
  const durationRef = useRef(durationSeconds)
  durationRef.current = durationSeconds

  // New round begins (or match stops): sync clock from the configured duration.
  useEffect(() => {
    if (!enabled || !roundId) {
      setRemainingSeconds(durationRef.current)
      endAtRef.current = null
      setStatus('idle')
      return
    }

    setRemainingSeconds(durationRef.current)
    endAtRef.current = Date.now() + durationRef.current * 1000
    setStatus('running')
  }, [enabled, roundId])

  // Duration edits before/while paused update the shown time without forcing a run.
  useEffect(() => {
    if (status === 'idle' || status === 'paused') {
      setRemainingSeconds(durationSeconds)
      endAtRef.current = null
    }
  }, [durationSeconds, status])

  useEffect(() => {
    if (status !== 'running') return undefined

    const tick = () => {
      if (endAtRef.current == null) return
      const left = Math.max(0, Math.ceil((endAtRef.current - Date.now()) / 1000))
      setRemainingSeconds(left)
      if (left <= 0) {
        setStatus('finished')
        endAtRef.current = null
      }
    }

    tick()
    const id = window.setInterval(tick, 250)
    return () => window.clearInterval(id)
  }, [status])

  const pause = useCallback(() => {
    setStatus((current) => {
      if (current !== 'running') return current
      if (endAtRef.current != null) {
        const left = Math.max(0, Math.ceil((endAtRef.current - Date.now()) / 1000))
        setRemainingSeconds(left)
      }
      endAtRef.current = null
      return 'paused'
    })
  }, [])

  const resume = useCallback(() => {
    setStatus((current) => {
      if (current !== 'paused' && current !== 'finished') return current
      setRemainingSeconds((left) => {
        const next =
          current === 'finished' || left <= 0 ? durationRef.current : left
        endAtRef.current = Date.now() + next * 1000
        return next
      })
      return 'running'
    })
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
      const next = Math.max(0, current + deltaSeconds)
      setStatus((statusNow) => {
        if (next <= 0) {
          endAtRef.current = null
          return 'finished'
        }
        if (statusNow === 'running') {
          endAtRef.current = Date.now() + next * 1000
          return statusNow
        }
        if (statusNow === 'finished') {
          endAtRef.current = null
          return 'paused'
        }
        return statusNow
      })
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
