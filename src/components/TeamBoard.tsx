import type { Player, Team } from '../types'
import { playerNames } from '../lib/pelada'

type Props = {
  team: Team
  players: Player[]
  tone?: 'a' | 'b' | 'queue'
  badge?: string
}

export function TeamBoard({ team, players, tone = 'queue', badge }: Props) {
  const names = playerNames(players, team.playerIds)

  return (
    <article className={`team-board tone-${tone}`}>
      <header>
        <h3>{team.name}</h3>
        {badge ? <span className="badge">{badge}</span> : null}
      </header>
      <ul>
        {names.map((name) => (
          <li key={`${team.id}-${name}`}>{name}</li>
        ))}
      </ul>
    </article>
  )
}
