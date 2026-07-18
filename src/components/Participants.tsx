import { useState, type FormEvent } from 'react'
import type { FieldEnterMode, FieldExitDestination, Player } from '../types'

type Props = {
  players: Player[]
  playersPerTeam: number
  drawn: boolean
  fieldPlayerIds: Set<string>
  loanPlayerIds?: Set<string>
  readOnly?: boolean
  /** Playing + clock paused/finished. */
  canSubstitute?: boolean
  /** There is an open slot on a field team. */
  hasFieldVacancy?: boolean
  onAdd: (name: string) => void
  onRemove: (id: string) => void
  onRemoveFieldPlayer: (id: string, destination: FieldExitDestination) => void
  onEnterField: (id: string, mode: FieldEnterMode) => void
  onPlayersPerTeam: (value: number) => void
}

export function Participants({
  players,
  playersPerTeam,
  drawn,
  fieldPlayerIds,
  loanPlayerIds,
  readOnly = false,
  canSubstitute = false,
  hasFieldVacancy = false,
  onAdd,
  onRemove,
  onRemoveFieldPlayer,
  onEnterField,
  onPlayersPerTeam,
}: Props) {
  const [name, setName] = useState('')
  const [leavingId, setLeavingId] = useState<string | null>(null)
  const [enteringId, setEnteringId] = useState<string | null>(null)

  const leaving = leavingId ? players.find((p) => p.id === leavingId) : null
  const entering = enteringId ? players.find((p) => p.id === enteringId) : null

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
        <p>
          {readOnly
            ? 'Lista ao vivo do racha.'
            : canSubstitute
              ? 'Pause OK: tire alguém de campo (fila ou sair do racha) e depois Entrar em quem vem de fora.'
              : drawn
                ? 'Durante o jogo, pause o cronômetro pra tirar alguém de campo e pôr outro no lugar.'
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

      {leaving && canSubstitute ? (
        <div className="substitute-panel">
          <div className="panel-head compact">
            <h3>{leaving.name} sai de campo</h3>
            <p>É saída temporária (volta pra fila) ou sai do racha de hoje?</p>
          </div>
          <div className="winner-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                onRemoveFieldPlayer(leaving.id, 'queue')
                setLeavingId(null)
              }}
            >
              Vai pra fila de fora
            </button>
            <button
              type="button"
              className="btn btn-ghost danger"
              onClick={() => {
                onRemoveFieldPlayer(leaving.id, 'leave')
                setLeavingId(null)
              }}
            >
              Sai do racha
            </button>
          </div>
          <button type="button" className="btn btn-ghost" onClick={() => setLeavingId(null)}>
            Cancelar
          </button>
        </div>
      ) : null}

      {entering && canSubstitute ? (
        <div className="substitute-panel">
          <div className="panel-head compact">
            <h3>{entering.name} entra em campo</h3>
            <p>
              Sai do time de fora de vez, ou só joga este tempo e continua no time de fora pro
              próximo?
            </p>
          </div>
          <div className="winner-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                onEnterField(entering.id, 'transfer')
                setEnteringId(null)
              }}
            >
              Sai do time de fora
            </button>
            <button
              type="button"
              className="btn btn-accent"
              onClick={() => {
                onEnterField(entering.id, 'loan')
                setEnteringId(null)
              }}
            >
              Só este jogo
            </button>
          </div>
          <button type="button" className="btn btn-ghost" onClick={() => setEnteringId(null)}>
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
            const onLoan = loanPlayerIds?.has(player.id)
            return (
              <li key={player.id} style={{ animationDelay: `${index * 40}ms` }}>
                <span className="player-index">{String(index + 1).padStart(2, '0')}</span>
                <span className="player-name">
                  {player.name}
                  {onField ? (
                    <em className="tag-field">{onLoan ? ' em campo (só este jogo)' : ' em campo'}</em>
                  ) : null}
                </span>
                {!readOnly ? (
                  onField ? (
                    <button
                      type="button"
                      className="btn btn-icon"
                      disabled={!canSubstitute}
                      onClick={() => {
                        setEnteringId(null)
                        setLeavingId(player.id)
                      }}
                      aria-label={`Tirar ${player.name} de campo`}
                      title={
                        canSubstitute
                          ? 'Tirar de campo'
                          : 'Pause o cronômetro pra tirar de campo'
                      }
                    >
                      ×
                    </button>
                  ) : canSubstitute && hasFieldVacancy ? (
                    <button
                      type="button"
                      className="btn btn-primary btn-sub"
                      onClick={() => {
                        setLeavingId(null)
                        setEnteringId(player.id)
                      }}
                      aria-label={`${player.name} entrar em campo`}
                    >
                      Entrar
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
        {canSubstitute && hasFieldVacancy ? ' · vaga em campo' : ''}
      </p>
    </section>
  )
}
