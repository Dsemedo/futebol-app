import type { Match, Player, Team } from '../types'
import { TeamBoard } from './TeamBoard'
import { MatchTimer } from './MatchTimer'

type DrawPreview = {
  leaving: Team
  staying: Team
  reason: 'third-game' | 'played-less' | 'came-in-later'
}

type Props = {
  match: Match
  queue: Team[]
  players: Player[]
  phase: 'ready' | 'playing'
  roundId: string | null
  matchDurationMinutes: number
  drawPreview: DrawPreview | null
  onDurationChange: (minutes: number) => void
  onStart: () => void
  onWinner: (side: 'A' | 'B') => void
  onDraw: () => void
  onRedraw: () => void
}

export function MatchArena({
  match,
  queue,
  players,
  phase,
  roundId,
  matchDurationMinutes,
  drawPreview,
  onDurationChange,
  onStart,
  onWinner,
  onDraw,
  onRedraw,
}: Props) {
  const drawHint = drawPreview
    ? drawPreview.reason === 'third-game'
      ? `${drawPreview.leaving.name} no 3º jogo — sai pro fim`
      : `${drawPreview.leaving.name} jogou menos — sai no empate`
    : null

  return (
    <section className="arena" aria-labelledby="arena-title">
      <div className="panel-head">
        <h2 id="arena-title">{phase === 'playing' ? 'Em campo' : 'Times sorteados'}</h2>
        <p>
          {phase === 'playing'
            ? 'Empate: sai quem jogou menos. 3 vitórias seguidas: o time sai (próximo se ganhar a 3ª; fim da fila se empatar/perder).'
            : 'Confere os times e manda o apito.'}
        </p>
      </div>

      <MatchTimer
        durationMinutes={matchDurationMinutes}
        roundId={roundId}
        playing={phase === 'playing'}
        onDurationChange={onDurationChange}
      />

      <div className="pitch">
        <div className="pitch-glow" aria-hidden="true" />
        <div className="pitch-grid">
          <TeamBoard
            team={match.sideA}
            players={players}
            tone="a"
            badge="Campo"
            showStreak={phase === 'playing'}
          />
          <div className="vs" aria-hidden="true">
            <span>VS</span>
          </div>
          <TeamBoard
            team={match.sideB}
            players={players}
            tone="b"
            badge="Campo"
            showStreak={phase === 'playing'}
          />
        </div>

        {phase === 'ready' ? (
          <div className="arena-actions">
            <button type="button" className="btn btn-primary btn-lg" onClick={onStart}>
              Começar pelada
            </button>
            <button type="button" className="btn btn-ghost" onClick={onRedraw}>
              Sortear de novo
            </button>
          </div>
        ) : (
          <div className="result-actions">
            <div className="winner-actions">
              <button
                type="button"
                className="btn btn-win btn-win-a"
                onClick={() => onWinner('A')}
              >
                {match.sideA.name} ganhou
                {match.sideA.consecutiveWins === 2 ? ' (3ª → sai)' : ''}
              </button>
              <button
                type="button"
                className="btn btn-win btn-win-b"
                onClick={() => onWinner('B')}
              >
                {match.sideB.name} ganhou
                {match.sideB.consecutiveWins === 2 ? ' (3ª → sai)' : ''}
              </button>
            </div>
            <button type="button" className="btn btn-draw" onClick={onDraw}>
              Empate
              {drawPreview ? ` — ${drawPreview.leaving.name} sai` : ''}
            </button>
            {drawHint ? <p className="hint">{drawHint}</p> : null}
          </div>
        )}
      </div>

      <div className="queue-block">
        <div className="panel-head compact">
          <h3>Fila</h3>
          <p>
            O 1º da fila é o próximo. Quem faz 3 vitórias e ganha a terceira volta pra cá na
            frente.
          </p>
        </div>
        {queue.length === 0 ? (
          <p className="empty">
            Sem times na espera. Adiciona participantes pra abrir o próximo time.
          </p>
        ) : (
          <ol className="queue-list">
            {queue.map((team, index) => (
              <li key={team.id}>
                <span className="queue-pos">{index === 0 ? 'Próximo' : `${index + 1}º`}</span>
                <TeamBoard
                  team={team}
                  players={players}
                  tone="queue"
                  badge={index === 0 ? 'Na porta' : undefined}
                />
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  )
}
