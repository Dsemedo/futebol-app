import type { Player, Team } from '../types'
import { playerNames, teamNameFromCaptain } from '../lib/pelada'

type Props = {
  team: Team
  players: Player[]
  tone?: 'a' | 'b' | 'queue'
  badge?: string
  showStreak?: boolean
  /** When set, each player gets ↑ ↓ / Próximo controls (queue editing). */
  editablePlayers?: {
    flatOffset: number
    totalOutside: number
    onMove: (fromIndex: number, toIndex: number) => void
  }
}

export function TeamBoard({
  team,
  players,
  tone = 'queue',
  badge,
  showStreak = false,
  editablePlayers,
}: Props) {
  const names = playerNames(players, team.playerIds)
  const displayName = teamNameFromCaptain(players, team.playerIds)

  return (
    <article className={`team-board tone-${tone}`}>
      <header>
        <h3>{displayName}</h3>
        {badge ? <span className="badge">{badge}</span> : null}
      </header>
      {showStreak && team.consecutiveWins > 0 ? (
        <p className="streak">
          {team.consecutiveWins}/3 vitória{team.consecutiveWins === 1 ? '' : 's'}
        </p>
      ) : null}
      <ul className={editablePlayers ? 'is-editable' : undefined}>
        {names.map((name, index) => {
          const playerId = team.playerIds[index]
          const flatIndex = editablePlayers ? editablePlayers.flatOffset + index : -1
          const canEdit = Boolean(editablePlayers && playerId)
          return (
            <li key={`${team.id}-${playerId ?? name}`}>
              <span className="team-player-name">{name}</span>
              {canEdit && editablePlayers ? (
                <span className="queue-player-order">
                  <button
                    type="button"
                    className="btn btn-icon"
                    disabled={flatIndex <= 0}
                    onClick={() => editablePlayers.onMove(flatIndex, flatIndex - 1)}
                    aria-label={`Subir ${name}`}
                    title="Subir"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="btn btn-icon"
                    disabled={flatIndex >= editablePlayers.totalOutside - 1}
                    onClick={() => editablePlayers.onMove(flatIndex, flatIndex + 1)}
                    aria-label={`Descer ${name}`}
                    title="Descer"
                  >
                    ↓
                  </button>
                  {flatIndex > 0 ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-queue-next"
                      onClick={() => editablePlayers.onMove(flatIndex, 0)}
                      aria-label={`Colocar ${name} como próximo`}
                    >
                      Próximo
                    </button>
                  ) : null}
                </span>
              ) : null}
            </li>
          )
        })}
      </ul>
    </article>
  )
}
