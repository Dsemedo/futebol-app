import { useEffect, useId, useRef, useState } from 'react'
import type { HistoryEntry, HistoryTeamSnapshot } from '../types'
import { validScore, validScorers } from '../lib/goals'

type Props = {
  history: HistoryEntry[]
}

function TeamNameButton({
  team,
  fallbackName,
  emphasize = false,
}: {
  team?: HistoryTeamSnapshot
  fallbackName: string
  emphasize?: boolean
}) {
  const name = team?.name ?? fallbackName
  const players = team?.players ?? []
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLSpanElement>(null)
  const popoverId = useId()

  useEffect(() => {
    if (!open) return undefined

    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }

    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  if (players.length === 0) {
    return emphasize ? <strong>{name}</strong> : <>{name}</>
  }

  return (
    <span className={`history-team ${open ? 'is-open' : ''}`} ref={rootRef}>
      <button
        type="button"
        className={`history-team-btn ${emphasize ? 'is-strong' : ''}`}
        aria-expanded={open}
        aria-controls={popoverId}
        onClick={() => setOpen((value) => !value)}
      >
        {name}
      </button>
      {open ? (
        <span className="history-team-popover" id={popoverId} role="dialog" aria-label={`Elenco de ${name}`}>
          <span className="history-team-popover-title">{name}</span>
          <ul>
            {players.map((player) => (
              <li key={player}>{player}</li>
            ))}
          </ul>
        </span>
      ) : null}
    </span>
  )
}

const VISIBLE = 2

export function HistoryStrip({ history }: Props) {
  const [expanded, setExpanded] = useState(false)
  const listId = useId()
  if (history.length === 0) return null

  const hidden = history.length - VISIBLE
  const shown = expanded ? history : history.slice(0, VISIBLE)

  return (
    <section className="history" aria-labelledby="history-title">
      <h2 id="history-title">Últimos resultados</h2>
      <p className="history-hint">Toque no nome do time pra ver quem jogou.</p>
      <ul id={listId}>
        {shown.map((entry) => {
          const score = validScore(entry.score)
          const scorers = validScorers(entry.scorers)
          const hasScorers = Boolean(scorers && (scorers[0].length > 0 || scorers[1].length > 0))
          return (
            <li key={entry.id}>
              {entry.isDraw ? (
                <>
                  <strong>Empate{score ? ` ${score[0]} × ${score[1]}` : ''}</strong> —{' '}
                  {entry.drawTeams && entry.drawTeams.length >= 2 ? (
                    <>
                      <TeamNameButton team={entry.drawTeams[0]} fallbackName={entry.drawTeams[0].name} />
                      {' / '}
                      <TeamNameButton team={entry.drawTeams[1]} fallbackName={entry.drawTeams[1].name} />
                    </>
                  ) : (
                    entry.loserName
                  )}
                </>
              ) : (
                <>
                  <TeamNameButton
                    team={entry.winnerTeam}
                    fallbackName={entry.winnerName}
                    emphasize
                  />{' '}
                  {score ? <strong className="history-score">{score[0]} × {score[1]}</strong> : 'venceu'}{' '}
                  <TeamNameButton team={entry.loserTeam} fallbackName={entry.loserName} />
                </>
              )}
              {entry.nextName ? <> · {entry.nextName} subiu</> : null}
              {scorers && hasScorers ? (
                <span className="history-scorers">
                  <span>⚽ {scorers[0].length > 0 ? scorers[0].join(', ') : '—'}</span>
                  <span>{scorers[1].length > 0 ? scorers[1].join(', ') : '—'} ⚽</span>
                </span>
              ) : null}
            </li>
          )
        })}
      </ul>
      {hidden > 0 ? (
        <button
          type="button"
          className="btn btn-ghost btn-sm history-more"
          aria-expanded={expanded}
          aria-controls={listId}
          onClick={() => setExpanded((open) => !open)}
        >
          {expanded ? 'Ver menos' : `Ver mais (${hidden})`}
        </button>
      ) : null}
    </section>
  )
}
