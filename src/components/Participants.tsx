import { useState, type FormEvent } from 'react'
import type { Player } from '../types'

type Props = {
  players: Player[]
  playersPerTeam: number
  drawn: boolean
  fieldPlayerIds: Set<string>
  readOnly?: boolean
  /** Playing + clock paused/finished — can replace someone on the field. */
  canSubstitute?: boolean
  onAdd: (name: string) => void
  onRemove: (id: string) => void
  onReplaceFieldPlayer: (outId: string, inId: string) => void
  onPlayersPerTeam: (value: number) => void
}

export function Participants({
  players,
  playersPerTeam,
  drawn,
  fieldPlayerIds,
  readOnly = false,
  canSubstitute = false,
  onAdd,
  onRemove,
  onReplaceFieldPlayer,
  onPlayersPerTeam,
}: Props) {
  const [name, setName] = useState('')
  const [replacingId, setReplacingId] = useState<string | null>(null)

  const bench = players.filter((player) => !fieldPlayerIds.has(player.id))
  const replacing = replacingId
    ? players.find((player) => player.id === replacingId) ?? null
    : null

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (readOnly) return
    onAdd(name)
    setName('')
  }

  function cancelReplace() {
    setReplacingId(null)
  }

  return (
    <section className="panel" aria-labelledby="participants-title">
      <div className="panel-head">
        <h2 id="participants-title">Participantes</h2>
        <p>
          {readOnly
            ? 'Lista ao vivo do racha.'
            : canSubstitute
              ? 'Cronômetro pausado: toque em Substituir num jogador em campo e escolha quem entra.'
              : drawn
                ? 'Durante o jogo, pause o cronômetro pra substituir quem está em campo.'
                : `Ordem de chegada importa: o sorteio usa só os primeiros ${playersPerTeam * 2}.`}
        </p>
      </div>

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

      {replacing && canSubstitute ? (
        <div className="substitute-panel">
          <div className="panel-head compact">
            <h3>Substituir {replacing.name}</h3>
            <p>Escolhe quem está fora de campo pra entrar no lugar. {replacing.name} sai da lista.</p>
          </div>
          {bench.length === 0 ? (
            <p className="empty">Ninguém fora de campo pra entrar. Adiciona alguém na fila primeiro.</p>
          ) : (
            <ul className="player-list substitute-list">
              {bench.map((player) => (
                <li key={player.id}>
                  <span className="player-name">{player.name}</span>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      onReplaceFieldPlayer(replacing.id, player.id)
                      setReplacingId(null)
                    }}
                  >
                    Entrar
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button type="button" className="btn btn-ghost" onClick={cancelReplace}>
            Cancelar
          </button>
        </div>
      ) : null}

      {players.length === 0 ? (
        <p className="empty">
          {readOnly ? 'Aguardando o organizador…' : 'Ninguém na lista ainda. Começa pelo primeiro nome.'}
        </p>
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
                {!readOnly ? (
                  onField ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sub"
                      disabled={!canSubstitute}
                      onClick={() => setReplacingId(player.id)}
                      aria-label={`Substituir ${player.name}`}
                      title={
                        canSubstitute
                          ? 'Substituir'
                          : 'Pause o cronômetro pra substituir'
                      }
                    >
                      Sub
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-icon"
                      onClick={() => onRemove(player.id)}
                      aria-label={`Remover ${player.name}`}
                    >
                      ×
                    </button>
                  )
                ) : null}
              </li>
            )
          })}
        </ul>
      )}

      <p className="meta">
        {players.length} jogador{players.length === 1 ? '' : 'es'} · times de {playersPerTeam}
        {drawn ? ' · atrasados vão pra fila' : ''}
        {canSubstitute ? ' · substituições liberadas' : ''}
      </p>
    </section>
  )
}
