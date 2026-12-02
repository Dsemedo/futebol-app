import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Match, Player, Team } from '../types'
import type { SwapScope } from '../hooks/useRacha'
import { fieldSideLabel } from '../lib/racha'

export type SwapTarget =
  | { mode: 'pick' }
  | { mode: 'swap'; outId: string }
  | { mode: 'fill'; side: 'A' | 'B' }

type Props = {
  target: SwapTarget
  match: Match
  queue: Team[]
  players: Player[]
  onPickOut: (outId: string) => void
  onSwap: (outId: string, inId: string, scope: SwapScope) => void
  onLeave: (outId: string, replacementId: string | null) => void
  onFill: (side: 'A' | 'B', inId: string) => void
  onClose: () => void
}

type Group = { key: string; label: string; ids: string[]; suggestFirst?: boolean }

function queueLabel(_team: Team, index: number): string {
  return index === 0 ? 'Próximo time (na porta)' : `${index + 1}º time da fila`
}

export function SwapSheet({
  target,
  match,
  queue,
  players,
  onPickOut,
  onSwap,
  onLeave,
  onFill,
  onClose,
}: Props) {
  const [scope, setScope] = useState<SwapScope>('all')
  const [leaving, setLeaving] = useState(false)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const nameOf = (id: string) => players.find((player) => player.id === id)?.name ?? '?'
  const outsideGroups: Group[] = queue.map((team, index) => ({
    key: team.id,
    label: queueLabel(team, index),
    ids: team.playerIds,
    suggestFirst: index === 0,
  }))
  const outsideIds = queue.flatMap((team) => team.playerIds)

  function renderGroups(groups: Group[], onPick: (id: string) => void) {
    return groups
      .filter((group) => group.ids.length > 0)
      .map((group) => (
        <div key={group.key} className="swap-group">
          <p className="swap-group-label">{group.label}</p>
          <div className="pick-grid">
            {group.ids.map((id, index) => (
              <button
                key={id}
                type="button"
                className={`pick ${group.suggestFirst && index === 0 ? 'is-suggested' : ''}`}
                onClick={() => onPick(id)}
              >
                {nameOf(id)}
              </button>
            ))}
          </div>
        </div>
      ))
  }

  let title = ''
  let sub = ''
  let body = null
  let footer = (
    <button type="button" className="btn btn-ghost sheet-cancel" onClick={onClose}>
      Cancelar
    </button>
  )

  if (target.mode === 'pick') {
    title = 'Trocar jogador'
    sub = 'Quem sai?'
    body = renderGroups(
      [
        { key: 'A', label: fieldSideLabel('A'), ids: match.sideA.playerIds },
        { key: 'B', label: fieldSideLabel('B'), ids: match.sideB.playerIds },
      ],
      onPickOut,
    )
  } else if (target.mode === 'fill') {
    const sideLabel = fieldSideLabel(target.side)
    title = `Completar ${sideLabel}`
    sub = outsideIds.length > 0 ? 'Quem entra?' : 'Não tem ninguém de fora agora.'
    body = renderGroups(outsideGroups, (id) => onFill(target.side, id))
  } else {
    const outId = target.outId
    const onA = match.sideA.playerIds.includes(outId)
    const team = onA ? match.sideA : match.sideB
    const other = onA ? match.sideB : match.sideA
    const teamLabel = fieldSideLabel(onA ? 'A' : 'B')
    const otherLabel = fieldSideLabel(onA ? 'B' : 'A')
    const outName = nameOf(outId)

    if (leaving) {
      title = `${outName} sai do racha`
      sub = `Quem entra no lugar no ${teamLabel}?`
      body = (
        <div className="pick-grid">
          {outsideIds.map((id, index) => (
            <button
              key={id}
              type="button"
              className={`pick ${index === 0 ? 'is-suggested' : ''}`}
              onClick={() => onLeave(outId, id)}
            >
              {nameOf(id)}
            </button>
          ))}
          <button type="button" className="pick pick-wide" onClick={() => onLeave(outId, null)}>
            Ninguém · o time joga com {team.playerIds.length - 1}
          </button>
        </div>
      )
      footer = (
        <button type="button" className="btn btn-ghost sheet-cancel" onClick={() => setLeaving(false)}>
          ← Voltar
        </button>
      )
    } else {
      title = `Trocar ${outName}`
      sub = `${teamLabel} · em campo`
      body = (
        <>
          <div className="swap-scope" role="group" aria-label="Duração da troca">
            <button
              type="button"
              className={scope === 'all' ? 'is-on' : ''}
              aria-pressed={scope === 'all'}
              onClick={() => setScope('all')}
            >
              Até o fim
            </button>
            <button
              type="button"
              className={scope === 'match' ? 'is-on' : ''}
              aria-pressed={scope === 'match'}
              onClick={() => setScope('match')}
            >
              Só nesta partida
            </button>
          </div>
          <p className="swap-ask">Quem entra?</p>
          {renderGroups(
            [...outsideGroups, { key: 'other', label: `Outro time em campo · ${otherLabel}`, ids: other.playerIds }],
            (inId) => onSwap(outId, inId, scope),
          )}
        </>
      )
      footer = (
        <div className="swap-foot">
          <button type="button" className="swap-leave" onClick={() => setLeaving(true)}>
            {outName} sai do racha
          </button>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancelar
          </button>
        </div>
      )
    }
  }

  return createPortal(
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
      >
        <h3 className="sheet-title">{title}</h3>
        <p className="sheet-sub">{sub}</p>
        {body}
        {footer}
      </div>
    </div>,
    document.body,
  )
}
