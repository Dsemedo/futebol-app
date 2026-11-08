import type { ReactNode } from 'react'
import type { Match, MatchClock, MatchGoal, Player, Team } from '../types'
import type { TimerStatus } from '../hooks/useMatchTimer'
import { TeamBoard } from './TeamBoard'
import { MatchTimer } from './MatchTimer'
import { GoalPanel } from './GoalPanel'
import { currentStintMatchNumber, teamNameFromCaptain } from '../lib/racha'
import { goalCountsByPlayer, scoreOf } from '../lib/goals'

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
  onClockPause: () => void
  onClockResume: () => void
  onClockReset: () => void
  onClockAdjust: (deltaSeconds: number) => void
  onReorderQueuePlayers?: (fromIndex: number, toIndex: number) => void
  onTimerStatusChange?: (status: TimerStatus) => void
  /** Rendered right below the two field teams. */
  afterTeams?: ReactNode
  onSubstitute?: () => void
  substituteOpen?: boolean
  goals?: MatchGoal[]
  onAddGoal?: (side: 'A' | 'B', playerId: string | null, ownGoal?: boolean) => void
  onRemoveGoal?: (id: string) => void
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
  onClockPause,
  onClockResume,
  onClockReset,
  onClockAdjust,
  onReorderQueuePlayers,
  onTimerStatusChange,
  afterTeams,
  onSubstitute,
  substituteOpen,
  goals = [],
  onAddGoal,
  onRemoveGoal,
}: Props) {
  const playing = phase === 'playing'
  const score = scoreOf(goals)
  const goalCounts = goalCountsByPlayer(goals)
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

  const nextTeam = queue[0] ?? null
  const waitingTeams = queue.slice(1)

  function scoreSide(team: Team, name: string, goalsFor: number) {
    return (
      <>
        <span className="score-side-name">{name}</span>
        {playing ? (
          <span className="score-side-goals" aria-label={`${goalsFor} gol${goalsFor === 1 ? '' : 's'}`}>
            {goalsFor}
          </span>
        ) : null}
        {team.stintGames >= 1 ? (
          <span className="score-side-meta">{currentStintMatchNumber(team)}ª partida</span>
        ) : null}
      </>
    )
  }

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
        sideA={scoreSide(match.sideA, sideAName, score.a)}
        sideB={scoreSide(match.sideB, sideBName, score.b)}
        onDurationChange={onDurationChange}
        onPause={onClockPause}
        onResume={onClockResume}
        onReset={onClockReset}
        onAdjust={onClockAdjust}
        onStatusChange={onTimerStatusChange}
        onSubstitute={onSubstitute}
        substituteOpen={substituteOpen}
      />

      {playing ? (
        <GoalPanel
          match={match}
          players={players}
          goals={goals}
          readOnly={readOnly}
          onAddGoal={onAddGoal}
          onRemoveGoal={onRemoveGoal}
        />
      ) : null}

      <div className="pitch">
        <div className="team-columns">
          <TeamBoard team={match.sideA} players={players} tone="a" goalCounts={goalCounts} />
          <TeamBoard team={match.sideB} players={players} tone="b" goalCounts={goalCounts} />
        </div>
      </div>

      {afterTeams}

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
