import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Match, Player, RachaPhase } from '../types'
import { teamNameFromCaptain, type TeamFormMode } from '../lib/racha'
import { unlockAudio } from '../lib/whistle'

type Props = {
  desk: 'live' | 'prepare'
  phase: RachaPhase
  match: Match | null
  players: Player[]
  canDraw: boolean
  live: boolean
  playersPerTeam: number
  onDrawTeams: (mode: TeamFormMode) => void
  onStart: () => void
  onWinner: (side: 'A' | 'B') => void
  onDraw: (nextFirst: 'A' | 'B') => void
  /** Fixed to the bottom of the screen; otherwise flows with the page content. */
  docked?: boolean
}

function TeamButton({
  side,
  name,
  verb,
  onClick,
}: {
  side: 'a' | 'b'
  name: string
  verb: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      className={`btn btn-win btn-win-${side}`}
      aria-label={`${name} ${verb}`}
      title={`${name} ${verb}`}
      onClick={onClick}
    >
      <span className="btn-win-name">{name}</span>
      <span className="btn-win-verb">{verb}</span>
    </button>
  )
}

export function ActionBar({
  desk,
  phase,
  match,
  players,
  canDraw,
  live,
  playersPerTeam,
  onDrawTeams,
  onStart,
  onWinner,
  onDraw,
  docked = true,
}: Props) {
  const [pickingNext, setPickingNext] = useState(false)
  const barRef = useRef<HTMLDivElement>(null)
  const matchKey = match
    ? `${match.sideA.id}:${match.sideA.playerIds.join(',')}|${match.sideB.id}:${match.sideB.playerIds.join(',')}`
    : ''

  useEffect(() => {
    setPickingNext(false)
  }, [matchKey])

  let content = null

  if (desk === 'live' && match && phase === 'ready') {
    content = (
      <>
        <button
          type="button"
          className="btn btn-cta btn-lg"
          onClick={() => {
            void unlockAudio()
            onStart()
          }}
        >
          Começar racha
        </button>
        <div className="bar-secondary">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onDrawTeams('random')}>
            Sortear de novo
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onDrawTeams('alternate')}>
            Alternar de novo
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onDrawTeams('arrival')}>
            Chegada de novo
          </button>
        </div>
      </>
    )
  } else if (desk === 'live' && match && phase === 'playing') {
    const sideAName = teamNameFromCaptain(players, match.sideA.playerIds)
    const sideBName = teamNameFromCaptain(players, match.sideB.playerIds)
    content = pickingNext ? (
      <>
        <div className="bar-copy">
          <p className="bar-title">Empate — quem é o próximo?</p>
          <p className="bar-hint">Os dois saem; escolhe quem tem prioridade na volta.</p>
        </div>
        <div className="bar-pair">
          <TeamButton
            side="a"
            name={sideAName}
            verb="próximo"
            onClick={() => {
              setPickingNext(false)
              onDraw('A')
            }}
          />
          <TeamButton
            side="b"
            name={sideBName}
            verb="próximo"
            onClick={() => {
              setPickingNext(false)
              onDraw('B')
            }}
          />
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPickingNext(false)}>
          Voltar
        </button>
      </>
    ) : (
      <div className="bar-results">
        <TeamButton side="a" name={sideAName} verb="ganhou" onClick={() => onWinner('A')} />
        <button type="button" className="btn btn-draw" onClick={() => setPickingNext(true)}>
          Empate
        </button>
        <TeamButton side="b" name={sideBName} verb="ganhou" onClick={() => onWinner('B')} />
      </div>
    )
  } else if (desk === 'prepare' && phase !== 'playing') {
    content = (
      <>
        <button
          type="button"
          className="btn btn-cta btn-lg"
          onClick={() => onDrawTeams('random')}
          disabled={!canDraw}
        >
          {live ? 'Sortear de novo' : 'Sortear times'}
        </button>
        <div className="bar-secondary">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => onDrawTeams('alternate')}
            disabled={!canDraw}
          >
            {live ? 'Alternar de novo' : 'Ordem alternada'}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => onDrawTeams('arrival')}
            disabled={!canDraw}
          >
            {live ? 'Chegada de novo' : 'Ordem de chegada'}
          </button>
        </div>
        {!canDraw ? (
          <p className="bar-hint">Precisa de {playersPerTeam * 2} nomes na lista pra montar.</p>
        ) : null}
      </>
    )
  }

  const hasContent = content !== null

  useEffect(() => {
    const bar = barRef.current
    const root = document.documentElement
    const clear = () => {
      root.style.removeProperty('--action-bar-h')
      root.style.removeProperty('--action-bar-space')
    }
    if (!docked || !hasContent || !bar) {
      clear()
      return undefined
    }
    const update = () => {
      root.style.setProperty('--action-bar-h', `${bar.offsetHeight}px`)
      root.style.setProperty('--action-bar-space', `${bar.offsetHeight + 20}px`)
    }
    update()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update)
    observer?.observe(bar)
    return () => {
      observer?.disconnect()
      clear()
    }
  }, [docked, hasContent])

  if (!content) return null

  if (!docked) {
    return (
      <div className="action-bar is-inline" role="region" aria-label="Ação do momento">
        <div className="action-bar-inner">{content}</div>
      </div>
    )
  }

  // Portal to <body>: inside .screen the bar shares its stacking context and the footer paints over it.
  return createPortal(
    <div ref={barRef} className="action-bar" role="region" aria-label="Ação do momento">
      <div className="action-bar-inner">{content}</div>
    </div>,
    document.body,
  )
}
