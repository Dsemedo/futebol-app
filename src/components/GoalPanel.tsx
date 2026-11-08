import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Match, MatchGoal, Player } from '../types'
import { goalMinute, goalScorerName } from '../lib/goals'
import { teamNameFromCaptain } from '../lib/racha'

type Props = {
  match: Match
  players: Player[]
  goals: MatchGoal[]
  readOnly?: boolean
  onAddGoal?: (side: 'A' | 'B', playerId: string | null, ownGoal?: boolean) => void
  onRemoveGoal?: (id: string) => void
}

export function GoalPanel({ match, players, goals, readOnly = false, onAddGoal, onRemoveGoal }: Props) {
  const [pickingSide, setPickingSide] = useState<'A' | 'B' | null>(null)
  const [pickingOwnGoal, setPickingOwnGoal] = useState(false)
  const canEdit = !readOnly && Boolean(onAddGoal)
  const sideAName = teamNameFromCaptain(players, match.sideA.playerIds)
  const sideBName = teamNameFromCaptain(players, match.sideB.playerIds)

  useEffect(() => {
    if (!pickingSide) return undefined
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [pickingSide])

  if (!canEdit && goals.length === 0) return null

  const pickName = pickingSide === 'A' ? sideAName : sideBName
  const rivalName = pickingSide === 'A' ? sideBName : sideAName
  const pickTeam = !pickingSide
    ? null
    : (pickingSide === 'A') !== pickingOwnGoal
      ? match.sideA
      : match.sideB

  function open(side: 'A' | 'B') {
    setPickingOwnGoal(false)
    setPickingSide(side)
  }

  function close() {
    setPickingSide(null)
    setPickingOwnGoal(false)
  }

  function record(playerId: string | null) {
    if (!pickingSide || !onAddGoal) return
    onAddGoal(pickingSide, playerId, pickingOwnGoal)
    close()
  }

  return (
    <section className="goal-panel" aria-label="Gols da partida">
      {canEdit ? (
        <div className="goal-buttons">
          <button
            type="button"
            className="btn btn-goal side-a"
            aria-label={`Gol do ${sideAName}`}
            onClick={() => open('A')}
          >
            <span className="btn-goal-verb">⚽ Gol</span>
            <span className="btn-goal-name">{sideAName}</span>
          </button>
          <button
            type="button"
            className="btn btn-goal side-b"
            aria-label={`Gol do ${sideBName}`}
            onClick={() => open('B')}
          >
            <span className="btn-goal-verb">⚽ Gol</span>
            <span className="btn-goal-name">{sideBName}</span>
          </button>
        </div>
      ) : null}

      {goals.length > 0 ? (
        <ol className="goal-timeline">
          {goals.map((goal) => {
            const minute = goalMinute(goal)
            const teamName = goal.side === 'A' ? sideAName : sideBName
            return (
              <li key={goal.id}>
                <span className="goal-minute">{minute ?? ''}</span>
                <span className="goal-who">
                  <span className={`goal-dot side-${goal.side === 'A' ? 'a' : 'b'}`} aria-hidden="true" />
                  {goalScorerName(goal, players)}
                  <span className="goal-team"> · {teamName}</span>
                </span>
                {canEdit && onRemoveGoal ? (
                  <button
                    type="button"
                    className="goal-remove"
                    onClick={() => onRemoveGoal(goal.id)}
                    aria-label={`Remover gol de ${goalScorerName(goal, players)}`}
                  >
                    ×
                  </button>
                ) : null}
              </li>
            )
          })}
        </ol>
      ) : canEdit ? (
        <p className="goal-empty">Gols são opcionais. Anote aqui se quiser placar e artilharia.</p>
      ) : null}

      {pickTeam
        ? createPortal(
            <div className="sheet-backdrop" onClick={close}>
              <div
                className="sheet"
                role="dialog"
                aria-modal="true"
                aria-label={`Gol do ${pickName}`}
                onClick={(event) => event.stopPropagation()}
              >
                <h3 className="sheet-title">Gol do {pickName}</h3>
                <p className="sheet-sub">
                  {pickingOwnGoal ? `Gol contra: quem do ${rivalName} fez?` : 'Quem fez?'}
                </p>
                <div className="pick-grid">
                  {pickTeam.playerIds.map((playerId) => (
                    <button
                      key={playerId}
                      type="button"
                      className={`pick ${pickingOwnGoal ? 'is-own-goal' : ''}`}
                      onClick={() => record(playerId)}
                    >
                      {players.find((player) => player.id === playerId)?.name ?? '?'}
                    </button>
                  ))}
                  <button type="button" className="pick pick-wide" onClick={() => record(null)}>
                    Não sei quem fez
                  </button>
                  {pickingOwnGoal ? (
                    <button type="button" className="pick pick-wide" onClick={() => setPickingOwnGoal(false)}>
                      ← Voltar pro {pickName}
                    </button>
                  ) : (
                    <button type="button" className="pick pick-wide" onClick={() => setPickingOwnGoal(true)}>
                      Gol contra (alguém do {rivalName})
                    </button>
                  )}
                </div>
                <button type="button" className="btn btn-ghost sheet-cancel" onClick={close}>
                  Cancelar
                </button>
              </div>
            </div>,
            document.body,
          )
        : null}
    </section>
  )
}
