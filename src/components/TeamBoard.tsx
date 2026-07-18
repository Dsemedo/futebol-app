import type { Player, Team } from '../types'
import { playerNames, teamNameFromCaptain } from '../lib/pelada'

type Props = {
  team: Team
  players: Player[]
  tone?: 'a' | 'b' | 'queue'
  badge?: string
  showStreak?: boolean
}

export function TeamBoard({
  team,
  players,
  tone = 'queue',
  badge,
  showStreak = false,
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
      <ul>
        {names.map((name) => (
          <li key={`${team.id}-${name}`}>{name}</li>
        ))}
      </ul>
    </article>
  )
}
