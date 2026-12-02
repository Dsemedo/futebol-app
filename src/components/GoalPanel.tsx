import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Match, MatchGoal, Player } from '../types'
import { goalAssistName, goalMinute, goalScorerName } from '../lib/goals'
import { fieldSideLabel } from '../lib/racha'

export type GoalUpdater = (
  id: string,
  playerId: string | null,
  ownGoal?: boolean,
  assistPlayerId?: string | null,
) => void

type Props = {
  match: Match
  players: Player[]
  goals: MatchGoal[]
  readOnly?: boolean
  onAddGoal?: (
    side: 'A' | 'B',
    playerId: string | null,
    ownGoal?: boolean,
    assistPlayerId?: string | null,
  ) => void
  /** Fills in who scored / assisted a goal that was registered with a single tap. */
  onUpdateGoal?: GoalUpdater
  onRemoveGoal?: (id: string) => void
}

export function GoalPanel({
  match,
  players,
  goals,
  readOnly = false,
  onAddGoal,
  onUpdateGoal,
  onRemoveGoal,
}: Props) {
  const [pickingSide, setPickingSide] = useState<'A' | 'B' | null>(null)
  const [pickingOwnGoal, setPickingOwnGoal] = useState(false)
  const [pickedScorerId, setPickedScorerId] = useState<string | null>(null)
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null)
  const canEdit = !readOnly && Boolean(onAddGoal)
  const sideAName = fieldSideLabel('A')
  const sideBName = fieldSideLabel('B')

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

  function playerName(playerId: string) {
    return players.find((player) => player.id === playerId)?.name ?? '?'
  }

  /** One tap = the score goes up right away; scorer and assist come later (optional). */
  function quickGoal(side: 'A' | 'B') {
    onAddGoal?.(side, null)
  }

  function editGoal(goal: MatchGoal) {
    setEditingGoalId(goal.id)
    setPickingOwnGoal(false)
    setPickedScorerId(null)
    setPickingSide(goal.side)
  }

  function close() {
    setPickingSide(null)
    setPickingOwnGoal(false)
    setPickedScorerId(null)
    setEditingGoalId(null)
  }

  function record(playerId: string | null, assistPlayerId: string | null = null) {
    if (!pickingSide) return
    if (editingGoalId) {
      // "Não sei" keeps the goal exactly as it was registered.
      if (playerId !== null || pickingOwnGoal) {
        onUpdateGoal?.(editingGoalId, playerId, pickingOwnGoal, assistPlayerId)
      }
    } else {
      onAddGoal?.(pickingSide, playerId, pickingOwnGoal, assistPlayerId)
    }
    close()
  }

  function chooseScorer(playerId: string) {
    if (!pickTeam) return
    const teammates = pickTeam.playerIds.filter((id) => id !== playerId)
    if (pickingOwnGoal || teammates.length === 0) {
      record(playerId, null)
      return
    }
    setPickedScorerId(playerId)
  }

  const assistCandidates =
    pickTeam && pickedScorerId
      ? pickTeam.playerIds.filter((id) => id !== pickedScorerId)
      : []

  return (
    <section className="goal-panel" aria-label="Gols da partida">
      {canEdit ? (
        <>
          <div className="goal-buttons" data-tour="goal-buttons">
            <button
              type="button"
              className="btn btn-goal side-a"
              aria-label={`Gol do ${sideAName}`}
              onClick={() => quickGoal('A')}
            >
              <span className="btn-goal-verb">⚽ +1 Gol</span>
              <span className="btn-goal-name">{sideAName}</span>
            </button>
            <button
              type="button"
              className="btn btn-goal side-b"
              aria-label={`Gol do ${sideBName}`}
              onClick={() => quickGoal('B')}
            >
              <span className="btn-goal-verb">⚽ +1 Gol</span>
              <span className="btn-goal-name">{sideBName}</span>
            </button>
          </div>
          {goals.length === 0 ? (
            <p className="goal-quick-hint">
              1 toque soma no placar · autor e assistência ficam opcionais depois
            </p>
          ) : null}
        </>
      ) : null}

      {goals.length > 0 ? (
        <ol className="goal-timeline">
          {goals.map((goal) => {
            const minute = goalMinute(goal)
            const teamName = goal.side === 'A' ? sideAName : sideBName
            const assistName = goalAssistName(goal, players)
            return (
              <li key={goal.id}>
                <span className="goal-minute">{minute ?? ''}</span>
                <span className="goal-who">
                  <span className={`goal-dot side-${goal.side === 'A' ? 'a' : 'b'}`} aria-hidden="true" />
                  {!goal.playerId && !goal.ownGoal ? 'Gol' : goalScorerName(goal, players)}
                  {assistName ? <span className="goal-assist"> · passe de {assistName}</span> : null}
                  <span className="goal-team"> · {teamName}</span>
                </span>
                <span className="goal-actions">
                  {canEdit && onUpdateGoal && !goal.playerId && !goal.ownGoal ? (
                    <button type="button" className="goal-who-btn" onClick={() => editGoal(goal)}>
                      Quem fez?
                    </button>
                  ) : null}
                  {canEdit && onRemoveGoal ? (
                    <button
                      type="button"
                      className="goal-remove"
                      onClick={() => onRemoveGoal(goal.id)}
                      aria-label={`Remover gol: ${goalScorerName(goal, players)} (${teamName})`}
                    >
                      ×
                    </button>
                  ) : null}
                </span>
              </li>
            )
          })}
        </ol>
      ) : null}

      {pickTeam
        ? createPortal(
            <div className="sheet-backdrop" onClick={close}>
              <div
                className="sheet"
                role="dialog"
                aria-modal="true"
                aria-label={pickedScorerId ? `Gol de ${playerName(pickedScorerId)}` : `Gol do ${pickName}`}
                onClick={(event) => event.stopPropagation()}
              >
                {pickedScorerId ? (
                  <>
                    <h3 className="sheet-title">Gol de {playerName(pickedScorerId)}</h3>
                    <p className="sheet-sub">Assistência de quem? (opcional)</p>
                    <div className="pick-grid">
                      <button
                        type="button"
                        className="pick pick-wide is-suggested"
                        onClick={() => record(pickedScorerId, null)}
                      >
                        Sem assistência
                      </button>
                      {assistCandidates.map((playerId) => (
                        <button
                          key={playerId}
                          type="button"
                          className="pick"
                          onClick={() => record(pickedScorerId, playerId)}
                        >
                          {playerName(playerId)}
                        </button>
                      ))}
                      <button
                        type="button"
                        className="pick pick-wide"
                        onClick={() => setPickedScorerId(null)}
                      >
                        ← Trocar autor do gol
                      </button>
                    </div>
                  </>
                ) : (
                  <>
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
                          onClick={() => chooseScorer(playerId)}
                        >
                          {playerName(playerId)}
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
                  </>
                )}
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
