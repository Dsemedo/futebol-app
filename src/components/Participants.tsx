import { useState, type FormEvent } from 'react'
import type { Player } from '../types'

type Props = {
  players: Player[]
  playersPerTeam: number
  drawn: boolean
  fieldPlayerIds: Set<string>
  onAdd: (name: string) => void
  onRemove: (id: string) => void
  onPlayersPerTeam: (value: number) => void
}

export function Participants({
  players,
  playersPerTeam,
  drawn,
  fieldPlayerIds,
  onAdd,
  onRemove,
  onPlayersPerTeam,
}: Props) {
  const [name, setName] = useState('')

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    onAdd(name)
    setName('')
  }

  return (
    <section className="panel" aria-labelledby="participants-title">
      <div className="panel-head">
        <h2 id="participants-title">Participantes</h2>
        <p>
          {drawn
            ? 'Depois do sorteio, quem chegar entra no próximo time da fila.'
            : 'Coloca o pessoal que vai jogar hoje.'}
        </p>
      </div>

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

      <div className="field-row">
        <label htmlFor="per-team">Jogadores por time</label>
        <div className="stepper">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => onPlayersPerTeam(playersPerTeam - 1)}
            disabled={drawn || playersPerTeam <= 1}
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
            disabled={drawn}
            onChange={(event) => onPlayersPerTeam(Number(event.target.value) || 1)}
          />
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => onPlayersPerTeam(playersPerTeam + 1)}
            disabled={drawn || playersPerTeam >= 11}
            aria-label="Aumentar"
          >
            +
          </button>
        </div>
      </div>

      {players.length === 0 ? (
        <p className="empty">Ninguém na lista ainda. Começa pelo primeiro nome.</p>
      ) : (
        <ul className="player-list">
          {players.map((player, index) => {
            const onField = fieldPlayerIds.has(player.id)
            return (
              <li key={player.id} style={{ animationDelay: `${index * 40}ms` }}>
                <span className="player-index">{String(index + 1).padStart(2, '0')}</span>
                <span className="player-name">
                  {player.name}
                  {onField ? <em className="tag-field"> em campo</em> : null}
                </span>
                <button
                  type="button"
                  className="btn btn-icon"
                  onClick={() => onRemove(player.id)}
                  disabled={onField}
                  aria-label={`Remover ${player.name}`}
                >
                  ×
                </button>
              </li>
            )
          })}
        </ul>
      )}

      <p className="meta">
        {players.length} jogador{players.length === 1 ? '' : 'es'} · times de {playersPerTeam}
        {drawn ? ' · atrasados vão pra fila' : ''}
      </p>
    </section>
  )
}
