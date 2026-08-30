import { memo, useEffect, useState } from 'react'
import {
  DEFAULT_MATCH_MINUTES,
  MAX_MATCH_MINUTES,
  MIN_MATCH_MINUTES,
  formatClock,
} from '../lib/racha'
import { useMatchTimer, type TimerStatus } from '../hooks/useMatchTimer'
import { unlockAudio } from '../lib/whistle'
import {
  getLockScreenLiveState,
  reactivateLockScreenTimer,
  stopLockScreenTimer,
  subscribeLockScreenLiveState,
  syncLockScreenTimer,
} from '../lib/lockScreenTimer'
import {
  isTimerNotificationPreferred,
  requestTimerNotificationPermission,
  syncTimerNotification,
  timerNotificationPermission,
} from '../lib/timerNotification'
import type { MatchClock } from '../types'

type Props = {
  durationMinutes: number
  clock: MatchClock | null
  playing: boolean
  readOnly?: boolean
  /** Shown on the lock-screen media card, e.g. "Time A × Time B". */
  matchLabel?: string
  /** Extra line for album/detail, e.g. streak. */
  matchDetail?: string
  onDurationChange: (minutes: number) => void
  onPause: () => void
  onResume: () => void
  onReset: () => void
  onAdjust: (deltaSeconds: number) => void
  onStatusChange?: (status: TimerStatus) => void
}

export const MatchTimer = memo(function MatchTimer({
  durationMinutes,
  clock,
  playing,
  readOnly = false,
  matchLabel,
  matchDetail,
  onDurationChange,
  onPause,
  onResume,
  onReset,
  onAdjust,
  onStatusChange,
}: Props) {
  const timer = useMatchTimer({
    durationMinutes,
    clock,
    enabled: playing,
  })
  const [lockLive, setLockLive] = useState(getLockScreenLiveState)
  const [notifPref, setNotifPref] = useState(() => isTimerNotificationPreferred())
  const [notifBusy, setNotifBusy] = useState(false)

  useEffect(() => {
    onStatusChange?.(timer.status)
  }, [timer.status, onStatusChange])

  useEffect(() => subscribeLockScreenLiveState(setLockLive), [])

  // Lock screen / Control Center: show countdown while the match clock is live.
  useEffect(() => {
    void syncLockScreenTimer({
      status: playing ? timer.status : 'idle',
      remainingSeconds: timer.remainingSeconds,
      durationSeconds: Math.max(1, durationMinutes) * 60,
      subtitle: matchLabel,
      detail: matchDetail,
      canControl: !readOnly,
      onPause,
      onResume,
    })
  }, [
    playing,
    timer.status,
    timer.remainingSeconds,
    durationMinutes,
    matchLabel,
    matchDetail,
    readOnly,
    onPause,
    onResume,
  ])

  useEffect(() => {
    void syncTimerNotification({
      status: playing ? timer.status : 'idle',
      remainingSeconds: timer.remainingSeconds,
      subtitle: matchLabel,
    })
  }, [playing, timer.status, timer.remainingSeconds, matchLabel, notifPref])

  useEffect(() => {
    return () => {
      stopLockScreenTimer()
    }
  }, [])

  // Viewers (and cold resumes) need one tap so the OS allows the silent keep-alive.
  useEffect(() => {
    if (!playing || timer.status !== 'running') return
    const arm = () => {
      void reactivateLockScreenTimer()
    }
    window.addEventListener('pointerdown', arm, { once: true })
    return () => window.removeEventListener('pointerdown', arm)
  }, [playing, timer.status])

  const urgent = timer.remainingSeconds <= 30
  const finished = timer.status === 'finished'
  const atFullTime = timer.remainingSeconds === durationMinutes * 60
  const showLockBanner =
    playing && timer.status === 'running' && lockLive.needsGesture
  const notifPermission = timerNotificationPermission()
  const showNotifOffer =
    playing &&
    !readOnly &&
    notifPermission !== 'unsupported' &&
    notifPermission !== 'denied' &&
    !notifPref

  async function handleEnableNotifications() {
    setNotifBusy(true)
    try {
      const result = await requestTimerNotificationPermission()
      setNotifPref(result === 'granted' || isTimerNotificationPreferred())
      if (result === 'granted') {
        await syncTimerNotification({
          status: timer.status,
          remainingSeconds: timer.remainingSeconds,
          subtitle: matchLabel,
        })
      }
    } finally {
      setNotifBusy(false)
    }
  }

  async function handleReactivateLock() {
    await unlockAudio()
    await reactivateLockScreenTimer()
  }

  return (
    <div className={`match-timer ${finished ? 'is-finished' : ''} ${urgent ? 'is-urgent' : ''}`}>
      <div className="timer-head">
        <h3>Cronômetro</h3>
        <p>
          {playing
            ? finished
              ? 'Tempo esgotado — marca o vencedor'
              : timer.status === 'paused'
                ? atFullTime
                  ? 'Próxima partida pronta — aperte Começar pra soltar o cronômetro'
                  : 'Pausado — escolha fila/sair do racha, depois Entrar (só este jogo ou sai do time)'
                : lockLive.active
                  ? 'Partida em andamento — tempo na tela de bloqueio'
                  : 'Partida em andamento'
            : readOnly
              ? 'Aguardando o organizador começar'
              : 'Define o tempo e começa quando estiver pronto'}
        </p>
      </div>

      {showLockBanner ? (
        <div className="timer-lock-banner" role="status">
          <p>Tela de bloqueio pausada pelo celular. Toque para reativar o cronômetro lá fora.</p>
          <button type="button" className="btn btn-accent" onClick={() => void handleReactivateLock()}>
            Reativar
          </button>
        </div>
      ) : null}

      {showNotifOffer ? (
        <div className="timer-lock-banner is-soft" role="status">
          <p>No Android, dá pra mostrar o tempo também como notificação.</p>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={notifBusy}
            onClick={() => void handleEnableNotifications()}
          >
            {notifBusy ? 'Pedindo…' : 'Ativar notificação'}
          </button>
        </div>
      ) : null}

      <div className="timer-display" aria-live="polite">
        <span className="timer-digits">{formatClock(timer.remainingSeconds)}</span>
        <span className="timer-cap">{durationMinutes} min</span>
      </div>

      {!readOnly ? (
        <div className="timer-duration">
          <span>Duração</span>
          <div className="stepper">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => onDurationChange(durationMinutes - 1)}
              disabled={durationMinutes <= MIN_MATCH_MINUTES}
              aria-label="Diminuir duração"
            >
              −
            </button>
            <input
              type="number"
              min={MIN_MATCH_MINUTES}
              max={MAX_MATCH_MINUTES}
              value={durationMinutes}
              onChange={(event) =>
                onDurationChange(Number(event.target.value) || DEFAULT_MATCH_MINUTES)
              }
              aria-label="Minutos por partida"
            />
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => onDurationChange(durationMinutes + 1)}
              disabled={durationMinutes >= MAX_MATCH_MINUTES}
              aria-label="Aumentar duração"
            >
              +
            </button>
          </div>
        </div>
      ) : null}

      <div className="timer-controls">
        {!readOnly && playing ? (
          <>
            {timer.status === 'running' ? (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  void unlockAudio()
                  onPause()
                }}
              >
                Pausar
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  void unlockAudio()
                  onResume()
                }}
              >
                {finished ? 'Recomeçar' : atFullTime ? 'Começar' : 'Continuar'}
              </button>
            )}
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                void unlockAudio()
                onReset()
              }}
            >
              Reiniciar
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => onAdjust(60)}
            >
              +1 min
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => onAdjust(-60)}
              disabled={timer.remainingSeconds <= 0}
            >
              −1 min
            </button>
          </>
        ) : readOnly ? (
          <p className="hint">Só o organizador controla o cronômetro. Toque na tela pra ver o tempo na bloqueio.</p>
        ) : (
          <p className="hint">
            O cronômetro começa ao tocar em “Começar racha”. No fim do tempo, o apito toca.
          </p>
        )}
      </div>
    </div>
  )
})
