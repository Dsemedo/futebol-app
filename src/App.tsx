import { Participants } from './components/Participants'
import { MatchArena } from './components/MatchArena'
import { HistoryStrip } from './components/HistoryStrip'
import { usePelada } from './hooks/usePelada'
import './App.css'

export default function App() {
  const pelada = usePelada()
  const inMatch = pelada.phase === 'ready' || pelada.phase === 'playing'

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
          Lista o pessoal, sorteia os times e sobe o próximo automático quando alguém ganha.
        </p>
      </header>

      {pelada.lastMessage ? (
        <div className="toast" role="status">
          {pelada.lastMessage}
        </div>
      ) : null}

      <main className="layout">
        <Participants
          players={pelada.players}
          playersPerTeam={pelada.playersPerTeam}
          locked={pelada.phase === 'playing'}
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
              disabled={!pelada.canDraw}
            >
              Sortear times
            </button>
            {!pelada.canDraw ? (
              <p className="hint">
                Faltam jogadores: precisa de pelo menos {pelada.playersPerTeam * 2} pra
                formar 2 times.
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
            </div>
          </div>
        </section>

        {pelada.match && (pelada.phase === 'ready' || pelada.phase === 'playing') ? (
          <MatchArena
            match={pelada.match}
            queue={pelada.queue}
            players={pelada.players}
            phase={pelada.phase}
            onStart={pelada.startMatch}
            onWinner={pelada.declareWinner}
            onRedraw={pelada.drawTeams}
          />
        ) : null}

        <HistoryStrip history={pelada.history} />
      </main>

      <footer className="footer">
        <p>Vencedor fica · perdedor vai pro fim da fila · próximo sobe.</p>
      </footer>
    </div>
  )
}
