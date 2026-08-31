import { useEffect, useRef, useState } from 'react'
import { playWhistle } from '../lib/whistle'
import type { MatchClock } from '../types'

export type TimerStatus = 'idle' | 'running' | 'paused' | 'finished'

/**
 * Full-time blast only when a live countdown just hit zero.
 * Never on load, pause, remount, or Continuar from a paused clock.
 */
export function shouldPlayFullTimeWhistle(
  previous: TimerStatus,
  next: TimerStatus,
  remainingSeconds = 0,
  armed = true,
): boolean {
  return (
    armed &&
    previous === 'running' &&
    next === 'finished' &&
    remainingSeconds === 0
  )
}

type Options = {
  durationMinutes: number
  /**
   * Wall-clock anchored state (persisted/synced). While running it stores the
   * end timestamp, so elapsed time survives closing the tab.
   */
  clock: MatchClock | null
  /** Clock is meaningful only while a match is being played. */
  enabled: boolean
}

function secondsLeft(endAt: number, now = Date.now()): number {
  return Math.max(0, Math.ceil((endAt - now) / 1000))
}

type TimerView = { status: TimerStatus; remainingSeconds: number }

function deriveView(
  clock: MatchClock | null,
  enabled: boolean,
  fullSeconds: number,
): TimerView {
  if (!enabled || !clock) {
    return { status: 'idle', remainingSeconds: fullSeconds }
  }
  if (clock.status === 'paused') {
    const remaining = Math.max(0, clock.remainingSeconds)
    return { status: remaining <= 0 ? 'finished' : 'paused', remainingSeconds: remaining }
  }
  const remaining = secondsLeft(clock.endAt)
  return { status: remaining <= 0 ? 'finished' : 'running', remainingSeconds: remaining }
}

/** Read-only ticking view over the persisted match clock. */
export function useMatchTimer({ durationMinutes, clock, enabled }: Options) {
  const fullSeconds = Math.max(1, durationMinutes) * 60
  const [view, setView] = useState<TimerView>(() =>
    deriveView(clock, enabled, fullSeconds),
  )
  const prevStatusRef = useRef<TimerStatus | null>(null)
  const armedRef = useRef(false)

  useEffect(() => {
    const update = () => {
      const next = deriveView(clock, enabled, fullSeconds)
      setView((prev) =>
        prev.status === next.status && prev.remainingSeconds === next.remainingSeconds
          ? prev
          : next,
      )
      return next.status
    }

    const status = update()
    if (status !== 'running') return undefined

    const id = window.setInterval(() => {
      if (update() !== 'running') window.clearInterval(id)
    }, 100)
    return () => window.clearInterval(id)
  }, [clock, enabled, fullSeconds])

  useEffect(() => {
    if (view.status === 'running' && view.remainingSeconds > 0) {
      armedRef.current = true
    }
    if (view.status === 'idle') {
      armedRef.current = false
    }

    const prev = prevStatusRef.current
    prevStatusRef.current = view.status
    // First paint after mount/refresh must never whistle (paused, finished, or expired).
    if (prev === null) return
    if (
      shouldPlayFullTimeWhistle(
        prev,
        view.status,
        view.remainingSeconds,
        armedRef.current,
      )
    ) {
      void playWhistle()
    }
  }, [view.status, view.remainingSeconds])

  return view
}
