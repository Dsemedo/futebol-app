import { useCallback, useRef, useState } from 'react'
import { Participants } from './components/Participants'
import { MatchArena } from './components/MatchArena'
import { HistoryStrip } from './components/HistoryStrip'
import { AccountShare } from './components/AccountShare'
import { usePelada } from './hooks/usePelada'
import { useRachaSync } from './hooks/useRachaSync'
import { getUser } from './lib/session'
import type { PersistedPeladaState } from './lib/storage'
import './App.css'

export default function App() {
  const pelada = usePelada()
  const [loggedIn, setLoggedIn] = useState(() => Boolean(getUser()))
  const hydrateRef = useRef(pelada.hydrate)
  hydrateRef.current = pelada.hydrate
  const onRemoteState = useCallback((state: PersistedPeladaState) => {
    hydrateRef.current(state)
  }, [])

  const sync = useRachaSync({
    snapshot: pelada.snapshot,
    onRemoteState,
    loggedIn,
  })

  const inMatch = pelada.phase === 'ready' || pelada.phase === 'playing'
  const fieldPlayerIds = new Set(
    pelada.match
      ? [...pelada.match.sideA.playerIds, ...pelada.match.sideB.playerIds]
      : [],
  )

  return (
    <div className="app">
      <div className="atmosphere" aria-hidden="true">
        <div className="turf" />
        <div className="floodlight floodlight-left" />
        <div className="floodlight floodlight-right" />
        <div className="noise" />
      </div>

      <header className="hero">
        <p className="brand">Pelada</p>
        <h1>Organiza o racha sem briga de time.</h1>
        <p className="lede">
          Crie conta, compartilhe o racha e organize times, tempo e resultados com a
          galera no mesmo link.
        </p>
        {sync.code ? (
          <p className="live-pill">
            Ao vivo · {sync.code}
            {sync.peers > 0 ? ` · ${sync.peers} online` : ''}
          </p>
        ) : null}
      </header>

      {pelada.lastMessage ? (
        <div className="toast" role="status">
          {pelada.lastMessage}
        </div>
      ) : null}

      <main className="layout">
        <AccountShare sync={sync} onAuthChange={setLoggedIn} />

        <Participants
          players={pelada.players}
          playersPerTeam={pelada.playersPerTeam}
          drawn={pelada.drawn}
          fieldPlayerIds={fieldPlayerIds}
          onAdd={pelada.addPlayer}
          onRemove={pelada.removePlayer}
          onPlayersPerTeam={pelada.setPlayersPerTeam}
        />

        <section className="panel actions-panel">
          <div className="panel-head">
            <h2>Sorteio</h2>
            <p>Embaralha todo mundo e monta os times.</p>
          </div>

          <div className="action-stack">
            <button
              type="button"
              className="btn btn-accent btn-lg"
              onClick={pelada.drawTeams}
              disabled={!pelada.canDraw || pelada.phase === 'playing'}
            >
              Sortear times
            </button>
            {!pelada.canDraw ? (
              <p className="hint">
                Faltam jogadores: precisa de pelo menos {pelada.playersPerTeam * 2} pra
                formar 2 times.
              </p>
            ) : pelada.drawn ? (
              <p className="hint">
                Times já sorteados. Novos nomes entram na fila (próximo time, depois o
                seguinte…).
              </p>
            ) : (
              <p className="hint">
                Com {pelada.players.length} jogadores em times de {pelada.playersPerTeam},
                saem cerca de {Math.ceil(pelada.players.length / pelada.playersPerTeam)}{' '}
                times.
              </p>
            )}

            <div className="secondary-actions">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={pelada.resetMatch}
                disabled={!inMatch}
              >
                Limpar times
              </button>
              <button type="button" className="btn btn-ghost danger" onClick={pelada.fullReset}>
                Zerar tudo
              </button>
              <p className="hint">
                {sync.code
                  ? 'Este racha está sincronizado no link compartilhado.'
                  : 'Os nomes ficam salvos neste celular. Só apagam com “Zerar tudo”.'}
              </p>
            </div>
          </div>
        </section>

        {pelada.match && (pelada.phase === 'ready' || pelada.phase === 'playing') ? (
          <MatchArena
            match={pelada.match}
            queue={pelada.queue}
            players={pelada.players}
            phase={pelada.phase}
            roundId={pelada.roundId}
            matchDurationMinutes={pelada.matchDurationMinutes}
            onDurationChange={pelada.setMatchDuration}
            onStart={pelada.startMatch}
            onWinner={pelada.declareWinner}
            onDraw={pelada.declareDraw}
            onRedraw={pelada.drawTeams}
            drawPreview={pelada.drawPreview}
          />
        ) : null}

        <HistoryStrip history={pelada.history} />
      </main>

      <footer className="footer">
        <p>
          Vencedor fica · empate: quem jogou menos → próximo; quem já tinha ganhado → fim ·{' '}
          {pelada.matchDurationMinutes} min · 3 vitórias sai.
        </p>
      </footer>
    </div>
  )
}
