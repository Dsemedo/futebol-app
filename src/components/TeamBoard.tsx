import { useState } from 'react'
import type { Player, Team } from '../types'
import { playerNames, teamNameFromCaptain } from '../lib/racha'

type Props = {
  team: Team
  players: Player[]
  /** Overrides the captain-based name (e.g. "Time A" on the field). */
  label?: string
  tone?: 'a' | 'b' | 'queue'
  badge?: string
  showStreak?: boolean
  /** Goals per player in the current match (field teams). */
  goalCounts?: Map<string, number>
  /** Field teams: tapping a player opens the swap sheet (clock paused). */
  onPlayerTap?: (playerId: string) => void
  /** Field teams playing short: offer to complete them. */
  onFill?: () => void
  /** Players on a "só nesta partida" swap. */
  tempPlayerIds?: Set<string>
  /** When set, tapping a player reveals ↑ ↓ / Próximo controls (queue editing). */
  editablePlayers?: {
    flatOffset: number
    totalOutside: number
    onMove: (fromIndex: number, toIndex: number) => void
  }
}

export function TeamBoard({
  team,
  players,
  label,
  tone = 'queue',
  badge,
  showStreak = false,
  goalCounts,
  onPlayerTap,
  onFill,
  tempPlayerIds,
  editablePlayers,
}: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const names = playerNames(players, team.playerIds)
  const displayName = label ?? teamNameFromCaptain(players, team.playerIds)
  const selectedIndex = selectedId ? team.playerIds.indexOf(selectedId) : -1
  const selectedName = selectedIndex >= 0 ? names[selectedIndex] : null
  const selectedFlat =
    editablePlayers && selectedIndex >= 0 ? editablePlayers.flatOffset + selectedIndex : -1

  return (
    <article className={`team-board tone-${tone}`}>
      <header>
        <h3>{displayName}</h3>
        {badge ? <span className="badge">{badge}</span> : null}
      </header>
      {showStreak && team.stintGames >= 1 ? (
        <p className="streak">{team.stintGames + 1}ª partida</p>
      ) : null}
      {tone === 'queue' ? (
        <>
          <ul className="team-chips">
            {names.map((name, index) => {
              const playerId = team.playerIds[index]
              const key = `${team.id}-${playerId ?? name}`
              if (!editablePlayers || !playerId) {
                return (
                  <li key={key}>
                    <span className="team-chip">{name}</span>
                  </li>
                )
              }
              const selected = playerId === selectedId
              return (
                <li key={key}>
                  <button
                    type="button"
                    className={`team-chip is-button ${selected ? 'is-selected' : ''}`}
                    aria-pressed={selected}
                    onClick={() => setSelectedId(selected ? null : playerId)}
                  >
                    {name}
                  </button>
                </li>
              )
            })}
          </ul>
          {editablePlayers && selectedName && selectedFlat >= 0 ? (
            <div className="chip-controls" role="group" aria-label={`Mover ${selectedName}`}>
              <span className="chip-controls-name">{selectedName}</span>
              <button
                type="button"
                className="btn btn-icon"
                disabled={selectedFlat <= 0}
                onClick={() => editablePlayers.onMove(selectedFlat, selectedFlat - 1)}
                aria-label={`Subir ${selectedName}`}
                title="Subir"
              >
                ↑
              </button>
              <button
                type="button"
                className="btn btn-icon"
                disabled={selectedFlat >= editablePlayers.totalOutside - 1}
                onClick={() => editablePlayers.onMove(selectedFlat, selectedFlat + 1)}
                aria-label={`Descer ${selectedName}`}
                title="Descer"
              >
                ↓
              </button>
              {selectedFlat > 0 ? (
                <button
                  type="button"
                  className="btn btn-ghost btn-queue-next"
                  onClick={() => editablePlayers.onMove(selectedFlat, 0)}
                  aria-label={`Colocar ${selectedName} como próximo`}
                >
                  Próximo
                </button>
              ) : null}
            </div>
          ) : null}
        </>
      ) : (
        <>
          <ul>
            {names.map((name, index) => {
              const playerId = team.playerIds[index] ?? ''
              const goals = goalCounts?.get(playerId) ?? 0
              const extras = (
                <>
                  {tempPlayerIds?.has(playerId) ? <span className="tag-temp">só nesta</span> : null}
                  {goals > 0 ? (
                    <span className="team-player-goals" aria-label={`${goals} gol${goals === 1 ? '' : 's'}`}>
                      ⚽{goals > 1 ? ` ${goals}` : ''}
                    </span>
                  ) : null}
                </>
              )
              return (
                <li key={`${team.id}-${playerId || name}`}>
                  {onPlayerTap && playerId ? (
                    <button
                      type="button"
                      className="team-player-btn"
                      onClick={() => onPlayerTap(playerId)}
                      aria-label={`Trocar ${name}`}
                    >
                      <span className="team-player-name">{name}</span>
                      {extras}
                    </button>
                  ) : (
                    <>
                      <span className="team-player-name">{name}</span>
                      {extras}
                    </>
                  )}
                </li>
              )
            })}
          </ul>
          {onFill ? (
            <button type="button" className="btn btn-ghost btn-fill" onClick={onFill}>
              + Completar time
            </button>
          ) : null}
        </>
      )}
    </article>
  )
}
