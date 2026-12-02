import type { ReactNode } from 'react'
import type { Match, MatchClock, MatchGoal, Player, Team } from '../types'
import type { TimerStatus } from '../hooks/useMatchTimer'
import { TeamBoard } from './TeamBoard'
import { MatchTimer } from './MatchTimer'
import { GoalPanel, type GoalUpdater } from './GoalPanel'
import { currentStintMatchNumber, fieldSideLabel } from '../lib/racha'
import { goalCountsByPlayer, scoreOf } from '../lib/goals'

type Props = {
  match: Match
  queue: Team[]
  players: Player[]
  phase: 'ready' | 'playing'
  clock: MatchClock | null
  matchDurationMinutes: number
  readOnly?: boolean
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
  /** Clock paused and organizer: field players open the swap sheet. */
  onFieldPlayerTap?: (playerId: string) => void
  onFillSide?: (side: 'A' | 'B') => void
  playersPerTeam: number
  tempPlayerIds?: Set<string>
  goals?: MatchGoal[]
  onAddGoal?: (
    side: 'A' | 'B',
    playerId: string | null,
    ownGoal?: boolean,
    assistPlayerId?: string | null,
  ) => void
  onUpdateGoal?: GoalUpdater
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
  onDurationChange,
  onClockPause,
  onClockResume,
  onClockReset,
  onClockAdjust,
  onReorderQueuePlayers,
  onTimerStatusChange,
  afterTeams,
  onSubstitute,
  onFieldPlayerTap,
  onFillSide,
  playersPerTeam,
  tempPlayerIds,
  goals = [],
  onAddGoal,
  onUpdateGoal,
  onRemoveGoal,
}: Props) {
  const playing = phase === 'playing'
  const score = scoreOf(goals)
  const goalCounts = goalCountsByPlayer(goals)
  const sideAName = fieldSideLabel('A')
  const sideBName = fieldSideLabel('B')
  const stintSide =
    match.sideA.stintGames >= match.sideB.stintGames ? match.sideA : match.sideB
  const stintSideLabel = stintSide === match.sideA ? sideAName : sideBName
  const stintLabel =
    stintSide.stintGames >= 1
      ? `${currentStintMatchNumber(stintSide)}ª partida · ${stintSideLabel}`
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
    <section className="arena arena-live-focus" aria-labelledby="arena-title">
      <h2 id="arena-title" className="sr-only">
        {phase === 'playing' ? 'Em campo' : 'Times sorteados'}
      </h2>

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
      />

      {playing ? (
        <GoalPanel
          match={match}
          players={players}
          goals={goals}
          readOnly={readOnly}
          onAddGoal={onAddGoal}
          onUpdateGoal={onUpdateGoal}
          onRemoveGoal={onRemoveGoal}
        />
      ) : null}

      <div className="pitch">
        <div className="team-columns">
          {(['A', 'B'] as const).map((side) => {
            const team = side === 'A' ? match.sideA : match.sideB
            const short = team.playerIds.length < playersPerTeam && queue.length > 0
            return (
              <TeamBoard
                key={side}
                team={team}
                label={fieldSideLabel(side)}
                players={players}
                tone={side === 'A' ? 'a' : 'b'}
                goalCounts={goalCounts}
                tempPlayerIds={tempPlayerIds}
                onPlayerTap={onFieldPlayerTap}
                onFill={short && onFillSide ? () => onFillSide(side) : undefined}
              />
            )
          })}
        </div>
      </div>

      {afterTeams}

      <div className="queue-block">
        {nextTeam ? (
          <div className="next-door">
            <div className="panel-head compact">
              <h3>Próximo na porta</h3>
              {canEditQueue ? <p>Toque num nome pra mudar a ordem.</p> : null}
            </div>
            <TeamBoard
              team={nextTeam}
              players={players}
              label="Próximo time"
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
          </div>
        )}

        {queue.length === 0 ? (
          <p className="empty">
            Sem times na espera. Adicione participantes pra abrir o próximo time.
          </p>
        ) : waitingTeams.length > 0 ? (
          <details className="queue-more">
            <summary>Mais {waitingTeams.length} na fila</summary>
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
                      label="Time da fila"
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
        ) : null}
      </div>
    </section>
  )
}
