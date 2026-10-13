import { useEffect, useState } from 'react'
import type { Match, MatchClock, Player, Team } from '../types'
import type { TimerStatus } from '../hooks/useMatchTimer'
import { TeamBoard } from './TeamBoard'
import { MatchTimer } from './MatchTimer'
import {
  currentStintMatchNumber,
  teamNameFromCaptain,
  type TeamFormMode,
} from '../lib/racha'
import { unlockAudio } from '../lib/whistle'

type Props = {
  match: Match
  queue: Team[]
  players: Player[]
  phase: 'ready' | 'playing'
  clock: MatchClock | null
  matchDurationMinutes: number
  readOnly?: boolean
  /** Compact desk focused on clock, sides, and next team. */
  liveFocus?: boolean
  onDurationChange: (minutes: number) => void
  onStart: () => void
  onWinner: (side: 'A' | 'B') => void
  onDraw: (nextFirst: 'A' | 'B') => void
  onRedraw: (mode: TeamFormMode) => void
  onClockPause: () => void
  onClockResume: () => void
  onClockReset: () => void
  onClockAdjust: (deltaSeconds: number) => void
  onReorderQueuePlayers?: (fromIndex: number, toIndex: number) => void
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
  liveFocus = false,
  onDurationChange,
  onStart,
  onWinner,
  onDraw,
  onRedraw,
  onClockPause,
  onClockResume,
  onClockReset,
  onClockAdjust,
  onReorderQueuePlayers,
  onTimerStatusChange,
}: Props) {
  const [pickingNext, setPickingNext] = useState(false)
  const matchKey = `${match.sideA.id}:${match.sideA.playerIds.join(',')}|${match.sideB.id}:${match.sideB.playerIds.join(',')}`
  const sideAName = teamNameFromCaptain(players, match.sideA.playerIds)
  const sideBName = teamNameFromCaptain(players, match.sideB.playerIds)
  const stintSide =
    match.sideA.stintGames >= match.sideB.stintGames ? match.sideA : match.sideB
  const stintLabel =
    stintSide.stintGames >= 1
      ? `${currentStintMatchNumber(stintSide)}ª partida · ${teamNameFromCaptain(players, stintSide.playerIds)}`
      : 'Meu Racha'
  const canEditQueue = !readOnly && Boolean(onReorderQueuePlayers)
  const totalOutside = queue.reduce((sum, team) => sum + team.playerIds.length, 0)

  useEffect(() => {
    setPickingNext(false)
  }, [matchKey])

  const nextTeam = queue[0] ?? null
  const waitingTeams = queue.slice(1)

  return (
    <section
      className={`arena ${liveFocus ? 'arena-live-focus' : ''}`}
      aria-labelledby="arena-title"
    >
      {!liveFocus ? (
        <div className="panel-head">
          <h2 id="arena-title">{phase === 'playing' ? 'Em campo' : 'Times sorteados'}</h2>
          <p>
            {readOnly
              ? 'Atualiza em tempo real com o organizador.'
              : phase === 'playing'
                ? 'No fim, marca quem ganhou — ou empate.'
                : 'Confere os times e manda o apito.'}
          </p>
        </div>
      ) : (
        <h2 id="arena-title" className="sr-only">
          {phase === 'playing' ? 'Em campo' : 'Times sorteados'}
        </h2>
      )}

      <MatchTimer
        durationMinutes={matchDurationMinutes}
        clock={clock}
        playing={phase === 'playing'}
        readOnly={readOnly}
        matchLabel={`${sideAName} × ${sideBName}`}
        matchDetail={stintLabel}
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
              Começar racha
            </button>
            <div className="redraw-actions">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => onRedraw('random')}
              >
                Sortear de novo
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => onRedraw('alternate')}
              >
                Alternar de novo
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => onRedraw('arrival')}
              >
                Chegada de novo
              </button>
            </div>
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
              </button>
              <button
                type="button"
                className="btn btn-win btn-win-b"
                onClick={() => onWinner('B')}
              >
                {sideBName} ganhou
              </button>
            </div>
            <button
              type="button"
              className="btn btn-draw"
              onClick={() => setPickingNext(true)}
            >
              Empate
            </button>
          </div>
        ) : null}

        {!readOnly && phase === 'playing' && pickingNext ? (
          <div className="result-actions draw-pick">
            <div className="panel-head compact">
              <h3>Empate — quem é o próximo?</h3>
              <p>Os dois saem; escolhe quem tem prioridade na volta.</p>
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
        {liveFocus && nextTeam ? (
          <div className="next-door">
            <div className="panel-head compact">
              <h3>Próximo na porta</h3>
              <p>
                {canEditQueue
                  ? 'Quem entra depois do resultado. Arraste a ordem se precisar.'
                  : 'Próximo time a entrar.'}
              </p>
            </div>
            <TeamBoard
              team={nextTeam}
              players={players}
              tone="queue"
              badge="Na porta"
              editablePlayers={
                canEditQueue && onReorderQueuePlayers
                  ? {
                      flatOffset: 0,
                      totalOutside,
                      onMove: onReorderQueuePlayers,
                    }
                  : undefined
              }
            />
          </div>
        ) : (
          <div className="panel-head compact">
            <h3>Fila</h3>
            <p>
              {canEditQueue
                ? 'Ordem dos jogadores de fora. Use ↑ ↓ ou “Próximo” pra quem chegou atrasado subir.'
                : 'Ordem de entrada pro próximo jogo.'}
            </p>
          </div>
        )}

        {queue.length === 0 ? (
          <p className="empty">
            Sem times na espera. Adiciona participantes pra abrir o próximo time.
          </p>
        ) : liveFocus ? (
          waitingTeams.length > 0 ? (
            <details className="queue-more">
              <summary>
                Mais {waitingTeams.length} na fila
              </summary>
              <ol className="queue-list">
                {waitingTeams.map((team, index) => {
                  const queueIndex = index + 1
                  const flatOffset = queue
                    .slice(0, queueIndex)
                    .reduce((sum, item) => sum + item.playerIds.length, 0)
                  return (
                    <li key={team.id}>
                      <span className="queue-pos">{queueIndex + 1}º</span>
                      <TeamBoard
                        team={team}
                        players={players}
                        tone="queue"
                        editablePlayers={
                          canEditQueue && onReorderQueuePlayers
                            ? {
                                flatOffset,
                                totalOutside,
                                onMove: onReorderQueuePlayers,
                              }
                            : undefined
                        }
                      />
                    </li>
                  )
                })}
              </ol>
            </details>
          ) : null
        ) : (
          <ol className="queue-list">
            {queue.map((team, index) => {
              const flatOffset = queue
                .slice(0, index)
                .reduce((sum, item) => sum + item.playerIds.length, 0)
              return (
                <li key={team.id}>
                  <span className="queue-pos">{index === 0 ? 'Próximo' : `${index + 1}º`}</span>
                  <TeamBoard
                    team={team}
                    players={players}
                    tone="queue"
                    badge={index === 0 ? 'Na porta' : undefined}
                    editablePlayers={
                      canEditQueue && onReorderQueuePlayers
                        ? {
                            flatOffset,
                            totalOutside,
                            onMove: onReorderQueuePlayers,
                          }
                        : undefined
                    }
                  />
                </li>
              )
            })}
          </ol>
        )}
      </div>
    </section>
  )
}
