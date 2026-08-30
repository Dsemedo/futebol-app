import { useEffect, useRef, useState } from 'react'
import { playWhistle } from '../lib/whistle'
import type { MatchClock } from '../types'

export type TimerStatus = 'idle' | 'running' | 'paused' | 'finished'

/** Full-time blast only when a live countdown just hit zero — not on load, pause, or remount. */
export function shouldPlayFullTimeWhistle(
  previous: TimerStatus,
  next: TimerStatus,
): boolean {
  return previous === 'running' && next === 'finished'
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
  const prevStatusRef = useRef<TimerStatus>('idle')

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

  // Whistle only on a live running → finished transition, never when a tab
  // opens onto an already-expired clock.
  useEffect(() => {
    const prev = prevStatusRef.current
    prevStatusRef.current = view.status
    if (shouldPlayFullTimeWhistle(prev, view.status)) {
      void playWhistle()
    }
  }, [view.status])

  return view
}
