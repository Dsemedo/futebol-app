import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Match, MatchGoal, Player } from '../types'
import { MAX_GOALS_PER_MATCH, type ResultKind } from '../lib/goals'
import { createId, teamNameFromCaptain } from '../lib/racha'

const UNKNOWN = '?'

type Props = {
  kind: ResultKind
  match: Match
  players: Player[]
  onSave: (goals: MatchGoal[]) => void
  onSkip: () => void
  onCancel: () => void
}

function initialScore(kind: ResultKind): { a: number; b: number } {
  if (kind === 'A') return { a: 1, b: 0 }
  if (kind === 'B') return { a: 0, b: 1 }
  return { a: 0, b: 0 }
}

export function ScoreSheet({ kind, match, players, onSave, onSkip, onCancel }: Props) {
  const [score, setScore] = useState(() => initialScore(kind))
  const [scorersA, setScorersA] = useState<string[]>([])
  const [scorersB, setScorersB] = useState<string[]>([])
  const sideAName = teamNameFromCaptain(players, match.sideA.playerIds)
  const sideBName = teamNameFromCaptain(players, match.sideB.playerIds)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onCancel])

  const title =
    kind === 'draw' ? 'Empate' : `${kind === 'A' ? sideAName : sideBName} ganhou`
  const warning =
    kind === 'A' && !(score.a > score.b)
      ? `${sideAName} ganhou: o placar dele tem que ser maior.`
      : kind === 'B' && !(score.b > score.a)
        ? `${sideBName} ganhou: o placar dele tem que ser maior.`
        : kind === 'draw' && score.a !== score.b
          ? 'Empate: os dois placares têm que ser iguais.'
          : ''

  function step(side: 'a' | 'b', delta: number) {
    const value = Math.max(0, Math.min(Math.floor(MAX_GOALS_PER_MATCH / 2), score[side] + delta))
    setScore({ ...score, [side]: value })
    if (side === 'a') setScorersA((list) => list.slice(0, value))
    else setScorersB((list) => list.slice(0, value))
  }

  function pick(side: 'A' | 'B', index: number, playerId: string) {
    const setter = side === 'A' ? setScorersA : setScorersB
    setter((list) => {
      const next = [...list]
      next[index] = next[index] === playerId ? '' : playerId
      return next
    })
  }

  function save() {
    if (warning) return
    const build = (side: 'A' | 'B', count: number, chosen: string[]): MatchGoal[] =>
      Array.from({ length: count }, (_, index) => {
        const value = chosen[index]
        return {
          id: createId(),
          side,
          playerId: value && value !== UNKNOWN ? value : null,
        }
      })
    onSave([...build('A', score.a, scorersA), ...build('B', score.b, scorersB)])
  }

  function slots(side: 'A' | 'B') {
    const count = side === 'A' ? score.a : score.b
    const chosen = side === 'A' ? scorersA : scorersB
    const team = side === 'A' ? match.sideA : match.sideB
    const name = side === 'A' ? sideAName : sideBName
    return Array.from({ length: count }, (_, index) => (
      <div className="slot" key={`${side}-${index}`}>
        <p className="slot-label">
          <span className={`goal-dot side-${side === 'A' ? 'a' : 'b'}`} aria-hidden="true" />
          {index + 1}º gol · {name}
        </p>
        <div className="chips">
          {team.playerIds.map((playerId) => (
            <button
              key={playerId}
              type="button"
              className={`chip ${chosen[index] === playerId ? 'is-on' : ''}`}
              aria-pressed={chosen[index] === playerId}
              onClick={() => pick(side, index, playerId)}
            >
              {players.find((player) => player.id === playerId)?.name ?? '?'}
            </button>
          ))}
          <button
            type="button"
            className={`chip is-muted ${chosen[index] === UNKNOWN ? 'is-on' : ''}`}
            aria-pressed={chosen[index] === UNKNOWN}
            onClick={() => pick(side, index, UNKNOWN)}
          >
            não sei
          </button>
        </div>
      </div>
    ))
  }

  return createPortal(
    <div className="sheet-backdrop" onClick={onCancel}>
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={`${title} — placar`}
        onClick={(event) => event.stopPropagation()}
      >
        <h3 className="sheet-title">{title}</h3>
        <p className="sheet-sub">Quanto ficou? Quem fez os gols é opcional.</p>
        <div className="score-edit">
          <div className="score-edit-side side-a">
            <span>{sideAName}</span>
            <div className="score-stepper">
              <button type="button" onClick={() => step('a', -1)} aria-label={`Menos um gol para ${sideAName}`}>−</button>
              <b>{score.a}</b>
              <button type="button" onClick={() => step('a', 1)} aria-label={`Mais um gol para ${sideAName}`}>+</button>
            </div>
          </div>
          <span className="score-edit-x">×</span>
          <div className="score-edit-side side-b">
            <span>{sideBName}</span>
            <div className="score-stepper">
              <button type="button" onClick={() => step('b', -1)} aria-label={`Menos um gol para ${sideBName}`}>−</button>
              <b>{score.b}</b>
              <button type="button" onClick={() => step('b', 1)} aria-label={`Mais um gol para ${sideBName}`}>+</button>
            </div>
          </div>
        </div>
        <p className="sheet-warning" role="status">{warning}</p>
        {slots('A')}
        {slots('B')}
        <div className="sheet-actions">
          <button type="button" className="btn btn-primary btn-lg" onClick={save} disabled={Boolean(warning)}>
            Salvar resultado
          </button>
          <button type="button" className="btn btn-ghost" onClick={onSkip}>
            Só o resultado, sem placar
          </button>
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            Voltar pro jogo
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
