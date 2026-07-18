import type { Match, Player, Team } from '../types'
import { TeamBoard } from './TeamBoard'
import { MatchTimer } from './MatchTimer'

type Props = {
  match: Match
  queue: Team[]
  players: Player[]
  phase: 'ready' | 'playing'
  roundId: string | null
  matchDurationMinutes: number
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
  onDurationChange,
  onStart,
  onWinner,
  onDraw,
  onRedraw,
}: Props) {
  return (
    <section className="arena" aria-labelledby="arena-title">
      <div className="panel-head">
        <h2 id="arena-title">{phase === 'playing' ? 'Em campo' : 'Times sorteados'}</h2>
        <p>
          {phase === 'playing'
            ? 'Marca o resultado. No empate, o Time A sai primeiro e o próximo sobe.'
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
          <TeamBoard team={match.sideA} players={players} tone="a" badge="Campo" />
          <div className="vs" aria-hidden="true">
            <span>VS</span>
          </div>
          <TeamBoard team={match.sideB} players={players} tone="b" badge="Campo" />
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
              </button>
              <button
                type="button"
                className="btn btn-win btn-win-b"
                onClick={() => onWinner('B')}
              >
                {match.sideB.name} ganhou
              </button>
            </div>
            <button type="button" className="btn btn-draw" onClick={onDraw}>
              Empate — {match.sideA.name} sai primeiro
            </button>
          </div>
        )}
      </div>

      <div className="queue-block">
        <div className="panel-head compact">
          <h3>Fila</h3>
          <p>
            Sem time completo do lado de fora, os de fora somam com o próximo time da fila
            (ou com quem estiver saindo) pra subir.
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
