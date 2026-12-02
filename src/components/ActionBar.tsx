import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Match, MatchGoal, Player, RachaPhase } from '../types'
import { fieldSideLabel, type TeamFormMode } from '../lib/racha'
import {
  scoreMatchesResult,
  scoreOf,
  suggestedResult,
  type ResultGoals,
  type ResultKind,
} from '../lib/goals'
import { unlockAudio } from '../lib/whistle'
import { ConfirmSheet } from './ConfirmSheet'
import { ScoreSheet } from './ScoreSheet'

type Props = {
  desk: 'live' | 'prepare'
  phase: RachaPhase
  match: Match | null
  players: Player[]
  canDraw: boolean
  live: boolean
  playersPerTeam: number
  /** Goals recorded live for the match on the field. */
  goals?: MatchGoal[]
  onDrawTeams: (mode: TeamFormMode) => void
  onStart: () => void
  onWinner: (side: 'A' | 'B', goals?: ResultGoals) => void
  onDraw: (nextFirst: 'A' | 'B', goals?: ResultGoals) => void
  /** Fixed to the bottom of the screen; otherwise flows with the page content. */
  docked?: boolean
}

function TeamButton({
  side,
  name,
  verb,
  emphasis = '',
  onClick,
}: {
  side: 'a' | 'b'
  name: string
  verb: string
  emphasis?: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      className={`btn btn-win btn-win-${side} ${emphasis}`}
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
  goals = [],
  onDrawTeams,
  onStart,
  onWinner,
  onDraw,
  docked = true,
}: Props) {
  const [pickingNext, setPickingNext] = useState(false)
  const [drawGoals, setDrawGoals] = useState<ResultGoals>(undefined)
  const [sheetKind, setSheetKind] = useState<ResultKind | null>(null)
  const [mismatch, setMismatch] = useState<{ kind: ResultKind; label: string } | null>(null)
  const barRef = useRef<HTMLDivElement>(null)
  const matchKey = match
    ? `${match.sideA.id}:${match.sideA.playerIds.join(',')}|${match.sideB.id}:${match.sideB.playerIds.join(',')}`
    : ''

  useEffect(() => {
    setPickingNext(false)
    setDrawGoals(undefined)
    setSheetKind(null)
    setMismatch(null)
  }, [matchKey])

  function finishResult(kind: ResultKind, resultGoals: ResultGoals) {
    if (kind === 'draw') {
      setDrawGoals(resultGoals)
      setPickingNext(true)
      return
    }
    onWinner(kind, resultGoals)
  }

  function chooseResult(kind: ResultKind, label: string) {
    if (goals.length === 0) {
      setSheetKind(kind)
      return
    }
    if (!scoreMatchesResult(kind, goals)) {
      setMismatch({ kind, label })
      return
    }
    finishResult(kind, undefined)
  }

  let content = null

  if (desk === 'live' && match && phase === 'ready') {
    content = (
      <>
        <button
          type="button"
          className="btn btn-cta btn-lg"
          data-tour="start-match"
          onClick={() => {
            void unlockAudio()
            onStart()
          }}
        >
          Iniciar partida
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
    const sideAName = fieldSideLabel('A')
    const sideBName = fieldSideLabel('B')
    const suggestion = suggestedResult(goals)
    const { a, b } = scoreOf(goals)
    const emphasis = (kind: ResultKind) =>
      suggestion === null ? '' : suggestion === kind ? 'is-suggested' : 'is-dimmed'
    const leader =
      suggestion === 'A' ? `${sideAName} ganhando` : suggestion === 'B' ? `${sideBName} ganhando` : 'empate'
    content = pickingNext ? (
      <>
        <div className="bar-copy">
          <p className="bar-title">Empate — quem é o próximo?</p>
          <p className="bar-hint">Os dois saem; escolha quem tem prioridade na volta.</p>
        </div>
        <div className="bar-pair">
          <TeamButton
            side="a"
            name={sideAName}
            verb="próximo"
            onClick={() => {
              setPickingNext(false)
              onDraw('A', drawGoals)
            }}
          />
          <TeamButton
            side="b"
            name={sideBName}
            verb="próximo"
            onClick={() => {
              setPickingNext(false)
              onDraw('B', drawGoals)
            }}
          />
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => {
            setPickingNext(false)
            setDrawGoals(undefined)
          }}
        >
          Voltar
        </button>
      </>
    ) : (
      <>
        {suggestion ? (
          <p className="bar-score-note">
            Placar <b>{a} × {b}</b> · {leader}
          </p>
        ) : null}
        <div className="bar-results" data-tour="result-bar">
          <TeamButton
            side="a"
            name={sideAName}
            verb="ganhou"
            emphasis={emphasis('A')}
            onClick={() => chooseResult('A', `${sideAName} ganhou`)}
          />
          <button
            type="button"
            className={`btn btn-draw ${emphasis('draw')}`}
            onClick={() => chooseResult('draw', 'Empate')}
          >
            Empate
          </button>
          <TeamButton
            side="b"
            name={sideBName}
            verb="ganhou"
            emphasis={emphasis('B')}
            onClick={() => chooseResult('B', `${sideBName} ganhou`)}
          />
        </div>
      </>
    )
  } else if (desk === 'prepare' && phase !== 'playing') {
    const needed = playersPerTeam * 2
    const remaining = Math.max(0, needed - players.length)
    content = (
      <div className="draw-actions-wrap" data-tour="draw-teams">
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
          <p className="bar-hint">
            {players.length === 0
              ? `Precisa de ${needed} nomes na lista pra montar Time A e Time B.`
              : `Falta${remaining === 1 ? '' : 'm'} ${remaining} nome${remaining === 1 ? '' : 's'} na lista (${players.length}/${needed}) pra liberar o sorteio.`}
          </p>
        ) : null}
      </div>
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

  const sheetKindNow = sheetKind
  const scoreSheet =
    sheetKindNow && match && phase === 'playing' ? (
      <ScoreSheet
        kind={sheetKindNow}
        match={match}
        players={players}
        onSave={(sheetGoals) => {
          setSheetKind(null)
          finishResult(sheetKindNow, sheetGoals)
        }}
        onSkip={() => {
          setSheetKind(null)
          finishResult(sheetKindNow, null)
        }}
        onCancel={() => setSheetKind(null)}
      />
    ) : null

  const mismatchScore = scoreOf(goals)
  const mismatchSheet =
    mismatch && match && phase === 'playing' ? (
      <ConfirmSheet
        title="Placar diferente do resultado"
        description={`O placar anotado está ${mismatchScore.a} × ${mismatchScore.b} e não bate com "${mismatch.label}". Salvar esse resultado sem o placar?`}
        confirmLabel="Salvar sem placar"
        danger={false}
        onConfirm={() => {
          const kind = mismatch.kind
          setMismatch(null)
          finishResult(kind, null)
        }}
        onCancel={() => setMismatch(null)}
      />
    ) : null

  // Portal to <body>: inside .screen the bar shares its stacking context and later content paints over it.
  return (
    <>
      {createPortal(
        <div ref={barRef} className="action-bar" role="region" aria-label="Ação do momento">
          <div className="action-bar-inner">{content}</div>
        </div>,
        document.body,
      )}
      {scoreSheet}
      {mismatchSheet}
    </>
  )
}
