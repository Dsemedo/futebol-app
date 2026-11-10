import { useState, type FormEvent } from 'react'
import type { Player } from '../types'

type Props = {
  players: Player[]
  playersPerTeam: number
  drawn: boolean
  fieldPlayerIds: Set<string>
  readOnly?: boolean
  onAdd: (name: string) => void
  onRemove: (id: string) => void
  onReorder: (fromIndex: number, toIndex: number) => void
  onPlayersPerTeam: (value: number) => void
}

export function Participants({
  players,
  playersPerTeam,
  drawn,
  fieldPlayerIds,
  readOnly = false,
  onAdd,
  onRemove,
  onReorder,
  onPlayersPerTeam,
}: Props) {
  const [name, setName] = useState('')

  const needed = playersPerTeam * 2
  const entries = players.map((player, index) => ({ player, index }))
  const onFieldEntries = entries.filter(({ player }) => fieldPlayerIds.has(player.id))
  const outsideEntries = entries.filter(({ player }) => !fieldPlayerIds.has(player.id))
  const groups = (
    drawn
      ? [
          { key: 'field', label: 'Em campo', count: String(onFieldEntries.length), entries: onFieldEntries },
          { key: 'outside', label: 'Fora', count: String(outsideEntries.length), entries: outsideEntries },
        ]
      : [
          {
            key: 'first',
            label: 'Jogam o 1º jogo',
            count: `${Math.min(players.length, needed)}/${needed}`,
            entries: entries.slice(0, needed),
          },
          {
            key: 'waiting',
            label: 'Fila por chegada',
            count: String(Math.max(0, players.length - needed)),
            entries: entries.slice(needed),
          },
        ]
  ).filter((group) => group.entries.length > 0)

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (readOnly) return
    onAdd(name)
    setName('')
  }

  return (
    <section className="panel" aria-labelledby="participants-title">
      <div className="panel-head">
        <h2 id="participants-title">Participantes</h2>
      </div>

      <p className="meta meta-top">
        {players.length} jogador{players.length === 1 ? '' : 'es'} · times de {playersPerTeam}
        {drawn ? ' · atrasados vão pra fila' : ''}
      </p>

      {!readOnly ? (
        <form className="add-form" onSubmit={handleSubmit}>
          <label className="sr-only" htmlFor="player-name">
            Nome do jogador
          </label>
          <input
            id="player-name"
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={drawn ? 'Chegou agora? Digite o nome' : 'Nome do jogador'}
            autoComplete="off"
            maxLength={40}
          />
          <button type="submit" className="btn btn-primary" disabled={!name.trim()}>
            Adicionar
          </button>
        </form>
      ) : null}

      <div className="field-row">
        <label htmlFor="per-team">Jogadores por time</label>
        <div className="stepper">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => onPlayersPerTeam(playersPerTeam - 1)}
            disabled={readOnly || drawn || playersPerTeam <= 1}
            aria-label="Diminuir"
          >
            −
          </button>
          <input
            id="per-team"
            type="number"
            min={1}
            max={11}
            value={playersPerTeam}
            disabled={readOnly || drawn}
            onChange={(event) => onPlayersPerTeam(Number(event.target.value) || 1)}
          />
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => onPlayersPerTeam(playersPerTeam + 1)}
            disabled={readOnly || drawn || playersPerTeam >= 11}
            aria-label="Aumentar"
          >
            +
          </button>
        </div>
      </div>

      {players.length === 0 ? (
        <p className="empty">
          {readOnly ? 'Aguardando o organizador…' : 'Ninguém na lista ainda. Comece pelo primeiro nome.'}
        </p>
      ) : (
        groups.map((group) => (
          <div key={group.key} className="list-group">
            <div className="list-group-head">
              <span>{group.label}</span>
              <span>{group.count}</span>
            </div>
            <ul className={`player-list ${!readOnly && !drawn ? 'is-reorderable' : ''}`}>
              {group.entries.map(({ player, index }) => renderPlayer(player, index))}
            </ul>
          </div>
        ))
      )}
    </section>
  )

  function renderPlayer(player: Player, index: number) {
    const onField = fieldPlayerIds.has(player.id)
    const canReorder = !readOnly && !drawn
    return (
      <li key={player.id} style={{ animationDelay: `${index * 40}ms` }}>
        <span className={`player-index ${!drawn && index >= needed ? 'is-waiting' : ''}`}>
          {String(index + 1).padStart(2, '0')}
        </span>
        <span className="player-name">
          {player.name}
          {onField ? <em className="tag-field"> em campo</em> : null}
        </span>
        {canReorder ? (
          <div className="player-order">
            <button
              type="button"
              className="btn btn-icon"
              disabled={index === 0}
              onClick={() => onReorder(index, index - 1)}
              aria-label={`Subir ${player.name}`}
              title="Subir"
            >
              ↑
            </button>
            <button
              type="button"
              className="btn btn-icon"
              disabled={index === players.length - 1}
              onClick={() => onReorder(index, index + 1)}
              aria-label={`Descer ${player.name}`}
              title="Descer"
            >
              ↓
            </button>
          </div>
        ) : null}
        {!readOnly && !onField ? (
          <button
            type="button"
            className="btn btn-icon"
            onClick={() => onRemove(player.id)}
            aria-label={`Remover ${player.name}`}
          >
            ×
          </button>
        ) : null}
      </li>
    )
  }
}
