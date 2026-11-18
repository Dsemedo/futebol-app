import { useMemo, useState, type FormEvent } from 'react'
import type { MonthlyTally, Player, ScorerTally } from '../types'
import {
  buildAvailableRoster,
  normalizeTextKey,
  validateFullPlayerName,
} from '../lib/roster'

type Props = {
  players: Player[]
  playersPerTeam: number
  drawn: boolean
  fieldPlayerIds: Set<string>
  readOnly?: boolean
  roster?: string[]
  monthlyScorers?: MonthlyTally
  nightScorers?: ScorerTally[]
  onAdd: (name: string) => void
  onRemove: (id: string) => void
  onRemoveFromRoster?: (name: string) => void
  onReorder: (fromIndex: number, toIndex: number) => void
  onPlayersPerTeam: (value: number) => void
}

export function Participants({
  players,
  playersPerTeam,
  drawn,
  fieldPlayerIds,
  readOnly = false,
  roster = [],
  monthlyScorers = {},
  nightScorers = [],
  onAdd,
  onRemove,
  onRemoveFromRoster,
  onReorder,
  onPlayersPerTeam,
}: Props) {
  const [name, setName] = useState('')
  const [nameError, setNameError] = useState<string | null>(null)
  const [showAllRoster, setShowAllRoster] = useState(false)

  const availableRoster = useMemo(
    () =>
      buildAvailableRoster({
        roster,
        players,
        monthlyScorers,
        nightScorers,
      }),
    [roster, players, monthlyScorers, nightScorers],
  )

  const queryKey = normalizeTextKey(name)
  const matchingSuggestions = useMemo(() => {
    if (!queryKey) return []
    return availableRoster
      .filter((candidate) => {
        const key = normalizeTextKey(candidate.name)
        return (
          key.startsWith(queryKey) ||
          key.includes(` ${queryKey}`) ||
          key.includes(queryKey)
        )
      })
      .slice(0, 6)
  }, [availableRoster, queryKey])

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

  function handleSelectFromRoster(candidateName: string) {
    if (readOnly) return
    const validation = validateFullPlayerName(candidateName)
    if (!validation.ok) {
      setName(`${candidateName.replace(/\./g, '').trim()} `)
      setNameError(validation.error)
      return
    }
    setNameError(null)
    onAdd(validation.formatted)
    setName('')
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (readOnly) return

    // If the typed name matches a known player in the roster, use the canonical name
    const exactMatch = availableRoster.find(
      (candidate) => normalizeTextKey(candidate.name) === queryKey,
    )
    if (exactMatch) {
      handleSelectFromRoster(exactMatch.name)
      return
    }

    // If user typed a single word or partial name that uniquely matches 1 person in the roster,
    // point them to the suggestion or validate full name
    const validation = validateFullPlayerName(name)
    if (!validation.ok) {
      if (matchingSuggestions.length > 0) {
        setNameError(
          `${validation.error} Se for alguém do elenco abaixo, basta tocar no nome!`,
        )
      } else {
        setNameError(validation.error)
      }
      return
    }

    setNameError(null)
    onAdd(validation.formatted)
    setName('')
  }

  const quickChips = showAllRoster ? availableRoster : availableRoster.slice(0, 8)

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
        <div className="participants-entry-box">
          <form className="add-form" onSubmit={handleSubmit}>
            <label className="sr-only" htmlFor="player-name">
              Nome e sobrenome do jogador
            </label>
            <input
              id="player-name"
              type="text"
              value={name}
              onChange={(event) => {
                setName(event.target.value)
                if (nameError) setNameError(null)
              }}
              placeholder={
                drawn
                  ? 'Chegou agora? Nome e sobrenome'
                  : 'Nome e sobrenome (ex: Luiz Pelissoni)'
              }
              autoComplete="off"
              maxLength={40}
            />
            <button type="submit" className="btn btn-primary" disabled={!name.trim()}>
              Adicionar
            </button>
          </form>

          {nameError ? (
            <p className="form-error roster-error" role="alert">
              {nameError}
            </p>
          ) : null}

          {queryKey && matchingSuggestions.length > 0 ? (
            <div className="roster-autocomplete" aria-label="Sugestões do elenco">
              <span className="roster-section-label">Já no elenco — toque pra adicionar:</span>
              <div className="roster-chip-list">
                {matchingSuggestions.map((item) => (
                  <button
                    key={item.name}
                    type="button"
                    className="roster-chip is-highlight"
                    onClick={() => handleSelectFromRoster(item.name)}
                  >
                    <span className="roster-chip-plus">+</span>
                    <strong>{item.name}</strong>
                    {item.monthGoals > 0 || item.monthAssists > 0 ? (
                      <small>
                        {item.monthGoals > 0 ? `${item.monthGoals}G` : ''}
                        {item.monthGoals > 0 && item.monthAssists > 0 ? ' · ' : ''}
                        {item.monthAssists > 0 ? `${item.monthAssists}A` : ''}
                      </small>
                    ) : null}
                  </button>
                ))}
              </div>
            </div>
          ) : !queryKey && availableRoster.length > 0 ? (
            <div className="roster-quick-bank" aria-label="Elenco salvo do racha">
              <div className="roster-bank-head">
                <span className="roster-section-label">
                  Elenco do racha ({availableRoster.length}) — 1 toque pra escalar:
                </span>
                {availableRoster.length > 8 ? (
                  <button
                    type="button"
                    className="roster-toggle-btn"
                    onClick={() => setShowAllRoster((v) => !v)}
                  >
                    {showAllRoster ? 'Mostrar menos' : `Ver todos (${availableRoster.length})`}
                  </button>
                ) : null}
              </div>
              <div className="roster-chip-list">
                {quickChips.map((item) => (
                  <div key={item.name} className="roster-chip-wrap">
                    <button
                      type="button"
                      className="roster-chip"
                      onClick={() => handleSelectFromRoster(item.name)}
                    >
                      <span className="roster-chip-plus">+</span>
                      <span>{item.name}</span>
                      {item.monthGoals > 0 ? <small>{item.monthGoals}G</small> : null}
                    </button>
                    {onRemoveFromRoster && showAllRoster ? (
                      <button
                        type="button"
                        className="roster-chip-delete"
                        onClick={() => onRemoveFromRoster(item.name)}
                        aria-label={`Esquecer ${item.name} do elenco`}
                        title="Remover do elenco salvo"
                      >
                        ×
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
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
          {readOnly
            ? 'Aguardando o organizador…'
            : 'Ninguém na lista de hoje ainda. Toque num nome do elenco ou cadastre nome e sobrenome.'}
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
