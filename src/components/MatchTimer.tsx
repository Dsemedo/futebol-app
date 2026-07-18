import { memo, useEffect } from 'react'
import {
  DEFAULT_MATCH_MINUTES,
  MAX_MATCH_MINUTES,
  MIN_MATCH_MINUTES,
  formatClock,
} from '../lib/pelada'
import { useMatchTimer, type TimerStatus } from '../hooks/useMatchTimer'
import { unlockAudio } from '../lib/whistle'
import type { MatchClock } from '../types'

type Props = {
  durationMinutes: number
  clock: MatchClock | null
  playing: boolean
  readOnly?: boolean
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

  useEffect(() => {
    onStatusChange?.(timer.status)
  }, [timer.status, onStatusChange])

  const urgent = timer.remainingSeconds <= 30
  const finished = timer.status === 'finished'
  const atFullTime = timer.remainingSeconds === durationMinutes * 60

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
                : 'Partida em andamento'
            : readOnly
              ? 'Aguardando o organizador começar'
              : 'Define o tempo e começa quando estiver pronto'}
        </p>
      </div>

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
          <p className="hint">Só o organizador controla o cronômetro.</p>
        ) : (
          <p className="hint">
            O cronômetro começa ao tocar em “Começar pelada”. No fim do tempo, o apito toca.
          </p>
        )}
      </div>
    </div>
  )
})
