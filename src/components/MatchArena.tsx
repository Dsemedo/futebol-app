import { useEffect, useState } from 'react'
import type { Match, MatchClock, Player, Team } from '../types'
import type { TimerStatus } from '../hooks/useMatchTimer'
import { TeamBoard } from './TeamBoard'
import { MatchTimer } from './MatchTimer'
import { teamNameFromCaptain } from '../lib/pelada'
import { unlockAudio } from '../lib/whistle'

type Props = {
  match: Match
  queue: Team[]
  players: Player[]
  phase: 'ready' | 'playing'
  clock: MatchClock | null
  matchDurationMinutes: number
  readOnly?: boolean
  onDurationChange: (minutes: number) => void
  onStart: () => void
  onWinner: (side: 'A' | 'B') => void
  onDraw: (nextFirst: 'A' | 'B') => void
  onRedraw: () => void
  onClockPause: () => void
  onClockResume: () => void
  onClockReset: () => void
  onClockAdjust: (deltaSeconds: number) => void
  onTimerStatusChange?: (status: TimerStatus) => void
}

export function MatchArena({
  match,
  queue,
  players,
  phase,
  clock,
  matchDurationMinutes,
  readOnly = false,
  onDurationChange,
  onStart,
  onWinner,
  onDraw,
  onRedraw,
  onClockPause,
  onClockResume,
  onClockReset,
  onClockAdjust,
  onTimerStatusChange,
}: Props) {
  const [pickingNext, setPickingNext] = useState(false)
  const matchKey = `${match.sideA.id}:${match.sideA.playerIds.join(',')}|${match.sideB.id}:${match.sideB.playerIds.join(',')}`
  const sideAName = teamNameFromCaptain(players, match.sideA.playerIds)
  const sideBName = teamNameFromCaptain(players, match.sideB.playerIds)

  useEffect(() => {
    setPickingNext(false)
  }, [matchKey])

  return (
    <section className="arena" aria-labelledby="arena-title">
      <div className="panel-head">
        <h2 id="arena-title">{phase === 'playing' ? 'Em campo' : 'Times sorteados'}</h2>
        <p>
          {readOnly
            ? 'Atualiza em tempo real com o organizador.'
            : phase === 'playing'
              ? 'No empate, os dois saem; você define a ordem. Times completos de fora sobem; incompleto completa com essa ordem.'
              : 'Confere os times e manda o apito.'}
        </p>
      </div>

      <MatchTimer
        durationMinutes={matchDurationMinutes}
        clock={clock}
        playing={phase === 'playing'}
        readOnly={readOnly}
        onDurationChange={onDurationChange}
        onPause={onClockPause}
        onResume={onClockResume}
        onReset={onClockReset}
        onAdjust={onClockAdjust}
        onStatusChange={onTimerStatusChange}
      />

      <div className="pitch">
        <div className="pitch-glow" aria-hidden="true" />
        <div className="pitch-grid">
          <TeamBoard
            team={match.sideA}
            players={players}
            tone="a"
            badge="Campo"
            showStreak={phase === 'playing'}
          />
          <div className="vs" aria-hidden="true">
            <span>VS</span>
          </div>
          <TeamBoard
            team={match.sideB}
            players={players}
            tone="b"
            badge="Campo"
            showStreak={phase === 'playing'}
          />
        </div>

        {!readOnly && phase === 'ready' ? (
          <div className="arena-actions">
            <button
              type="button"
              className="btn btn-primary btn-lg"
              onClick={() => {
                void unlockAudio()
                onStart()
              }}
            >
              Começar pelada
            </button>
            <button type="button" className="btn btn-ghost" onClick={onRedraw}>
              Sortear de novo (mesmos primeiros)
            </button>
          </div>
        ) : null}

        {!readOnly && phase === 'playing' && !pickingNext ? (
          <div className="result-actions">
            <div className="winner-actions">
              <button
                type="button"
                className="btn btn-win btn-win-a"
                onClick={() => onWinner('A')}
              >
                {sideAName} ganhou
                {match.sideA.consecutiveWins === 2 ? ' (3ª → sai)' : ''}
              </button>
              <button
                type="button"
                className="btn btn-win btn-win-b"
                onClick={() => onWinner('B')}
              >
                {sideBName} ganhou
                {match.sideB.consecutiveWins === 2 ? ' (3ª → sai)' : ''}
              </button>
            </div>
            <button
              type="button"
              className="btn btn-draw"
              onClick={() => setPickingNext(true)}
            >
              Empate
            </button>
            <p className="hint">Empate: os dois saem — depois você escolhe o próximo da fila.</p>
          </div>
        ) : null}

        {!readOnly && phase === 'playing' && pickingNext ? (
          <div className="result-actions draw-pick">
            <div className="panel-head compact">
              <h3>Empate — quem é o próximo?</h3>
              <p>
                Escolhe quem entra primeiro na ordem de preenchimento. Times completos de
                fora sobem intactos; o incompleto completa com o 1º, e o que sobrar + o 2º
                formam o outro lado.
              </p>
            </div>
            <div className="winner-actions">
              <button
                type="button"
                className="btn btn-win btn-win-a"
                onClick={() => {
                  setPickingNext(false)
                  onDraw('A')
                }}
              >
                {sideAName} próximo
              </button>
              <button
                type="button"
                className="btn btn-win btn-win-b"
                onClick={() => {
                  setPickingNext(false)
                  onDraw('B')
                }}
              >
                {sideBName} próximo
              </button>
            </div>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setPickingNext(false)}
            >
              Voltar
            </button>
          </div>
        ) : null}
      </div>

      <div className="queue-block">
        <div className="panel-head compact">
          <h3>Fila</h3>
          <p>
            Completo de fora sobe inteiro. Incompleto: jogadores de fora primeiro, depois o
            time escolhido como 1º, depois o 2º.
          </p>
        </div>
        {queue.length === 0 ? (
          <p className="empty">
            Sem times na espera. Adiciona participantes pra abrir o próximo time.
          </p>
        ) : (
          <ol className="queue-list">
            {queue.map((team, index) => (
              <li key={team.id}>
                <span className="queue-pos">{index === 0 ? 'Próximo' : `${index + 1}º`}</span>
                <TeamBoard
                  team={team}
                  players={players}
                  tone="queue"
                  badge={index === 0 ? 'Na porta' : undefined}
                />
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  )
}
