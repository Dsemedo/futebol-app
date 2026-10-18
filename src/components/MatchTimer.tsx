import { memo, useEffect, useState, type ReactNode } from 'react'
import {
  DEFAULT_MATCH_MINUTES,
  MAX_MATCH_MINUTES,
  MIN_MATCH_MINUTES,
  formatClock,
} from '../lib/racha'
import { useMatchTimer, type TimerStatus } from '../hooks/useMatchTimer'
import { unlockAudio } from '../lib/whistle'
import { isAppleMobile } from '../lib/platform'
import {
  getLockScreenLiveState,
  reactivateLockScreenTimer,
  stopLockScreenTimer,
  subscribeLockScreenLiveState,
  syncLockScreenTimer,
} from '../lib/lockScreenTimer'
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
  /** Left side of the scoreboard row (team A). */
  sideA?: ReactNode
  /** Right side of the scoreboard row (team B). */
  sideB?: ReactNode
  /** Shown as a pill only while the clock is stopped. */
  onSubstitute?: () => void
  substituteOpen?: boolean
  onDurationChange: (minutes: number) => void
  onPause: () => void
  onResume: () => void
  onReset: () => void
  onAdjust: (deltaSeconds: number) => void
  onStatusChange?: (status: TimerStatus) => void
}

const CLOCK_ADJUST_SECONDS = 30

export const MatchTimer = memo(function MatchTimer({
  durationMinutes,
  clock,
  playing,
  readOnly = false,
  matchLabel,
  matchDetail,
  sideA,
  sideB,
  onSubstitute,
  substituteOpen = false,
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
  const onIphone = isAppleMobile()
  const [lockLive, setLockLive] = useState(getLockScreenLiveState)

  useEffect(() => {
    onStatusChange?.(timer.status)
  }, [timer.status, onStatusChange])

  useEffect(() => {
    if (onIphone) return undefined
    return subscribeLockScreenLiveState(setLockLive)
  }, [onIphone])

  useEffect(() => {
    if (onIphone) {
      stopLockScreenTimer()
      return undefined
    }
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
    onIphone,
  ])

  useEffect(() => {
    if (onIphone) return undefined
    return () => {
      stopLockScreenTimer()
    }
  }, [onIphone])

  useEffect(() => {
    if (onIphone || !playing || timer.status !== 'running') return
    const arm = () => {
      void reactivateLockScreenTimer()
    }
    window.addEventListener('pointerdown', arm, { once: true })
    return () => window.removeEventListener('pointerdown', arm)
  }, [onIphone, playing, timer.status])

  const urgent = timer.remainingSeconds <= 30
  const finished = timer.status === 'finished'
  const atFullTime = timer.remainingSeconds === durationMinutes * 60
  const showLockBanner =
    !onIphone && playing && timer.status === 'running' && lockLive.needsGesture

  async function handleReactivateLock() {
    await unlockAudio()
    await reactivateLockScreenTimer()
  }

  const progress = Math.min(
    1,
    Math.max(0, timer.remainingSeconds / (Math.max(1, durationMinutes) * 60)),
  )

  return (
    <div
      className={`match-timer scoreboard ${finished ? 'is-finished' : ''} ${urgent ? 'is-urgent' : ''}`}
    >
      <h3 className="sr-only">Cronômetro</h3>
      <div className="score-row">
        {sideA ? <div className="score-side side-a">{sideA}</div> : null}
        <div className="timer-display" aria-live="polite">
          <span className="timer-digits">{formatClock(timer.remainingSeconds)}</span>
          <span className="timer-cap">de {durationMinutes} min</span>
        </div>
        {sideB ? <div className="score-side side-b">{sideB}</div> : null}
      </div>
      <div className="timer-progress" aria-hidden="true">
        <span style={{ width: `${progress * 100}%` }} />
      </div>
      <p className="timer-status">
        {playing
          ? finished
            ? 'Tempo esgotado — marca o vencedor'
              : timer.status === 'paused'
                ? atFullTime
                  ? 'Próxima partida pronta — aperte Começar pra soltar o cronômetro'
                  : onSubstitute && !readOnly
                    ? 'Pausado · toque em Trocar jogador pra substituir'
                    : 'Pausado — escolha fila/sair do racha, depois Entrar (só este jogo ou sai do time)'
              : !onIphone && lockLive.active
                ? 'Partida em andamento — tempo na tela de bloqueio'
                : 'Partida em andamento'
          : readOnly
            ? 'Aguardando o organizador começar'
            : 'Define o tempo e começa quando estiver pronto'}
      </p>

      {showLockBanner ? (
        <div className="timer-lock-banner" role="status">
          <p>Tela de bloqueio pausada pelo celular. Toque para reativar o cronômetro lá fora.</p>
          <button type="button" className="btn btn-accent" onClick={() => void handleReactivateLock()}>
            Reativar
          </button>
        </div>
      ) : null}

      {!readOnly && (!playing || timer.status !== 'running') ? (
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
                  // Silent unlock only — never fetch/play the whistle MP3 here.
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
              onClick={() => onAdjust(CLOCK_ADJUST_SECONDS)}
            >
              +30 s
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => onAdjust(-CLOCK_ADJUST_SECONDS)}
              disabled={timer.remainingSeconds <= 0}
            >
              −30 s
            </button>
            {onSubstitute && timer.status !== 'running' ? (
              <button
                type="button"
                className={`btn btn-ghost btn-substitute ${substituteOpen ? 'is-active' : ''}`}
                aria-expanded={substituteOpen}
                aria-controls="sub-panel"
                onClick={onSubstitute}
              >
                {substituteOpen ? 'Fechar troca' : 'Trocar jogador'}
              </button>
            ) : null}
          </>
        ) : readOnly ? (
          <p className="hint">Só o organizador controla o cronômetro.</p>
        ) : (
          <p className="hint">
            O cronômetro começa ao tocar em “Começar racha”. No fim do tempo, o apito toca.
          </p>
        )}
      </div>
    </div>
  )
})
