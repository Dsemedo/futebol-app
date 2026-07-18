import type { Match, Player, Team } from '../types'
import { TeamBoard } from './TeamBoard'
import { MatchTimer } from './MatchTimer'
import { unlockAudio } from '../lib/whistle'

type DrawPreview = {
  lessPlayed: Team
  other: Team
  bothLeave: boolean
}

type Props = {
  match: Match
  queue: Team[]
  players: Player[]
  phase: 'ready' | 'playing'
  roundId: string | null
  matchDurationMinutes: number
  drawPreview: DrawPreview | null
  readOnly?: boolean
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
  readOnly = false,
  onDurationChange,
  onStart,
  onWinner,
  onDraw,
  onRedraw,
}: Props) {
  const drawHint = drawPreview
    ? drawPreview.bothLeave
      ? `${drawPreview.lessPlayed.name} → próximo na fila · ${drawPreview.other.name} → fim da fila`
      : `${drawPreview.lessPlayed.name} jogou menos → próximo na fila`
    : null

  return (
    <section className="arena" aria-labelledby="arena-title">
      <div className="panel-head">
        <h2 id="arena-title">{phase === 'playing' ? 'Em campo' : 'Times sorteados'}</h2>
        <p>
          {readOnly
            ? 'Atualiza em tempo real com o organizador.'
            : phase === 'playing'
              ? 'Empate: quem jogou menos vira o próximo. Se um time já tinha ganhado e empatou, ele vai pro fim — os dois saem.'
              : 'Confere os times e manda o apito.'}
        </p>
      </div>

      <MatchTimer
        durationMinutes={matchDurationMinutes}
        roundId={roundId}
        playing={phase === 'playing'}
        readOnly={readOnly}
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

        {!readOnly && phase === 'ready' ? (
          <div className="arena-actions">
            <button
              type="button"
              className="btn btn-primary btn-lg"
              onClick={() => {
                void unlockAudio()
                onStart()
              }}
            >
              Começar pelada
            </button>
            <button type="button" className="btn btn-ghost" onClick={onRedraw}>
              Sortear de novo (mesmos primeiros)
            </button>
          </div>
        ) : null}

        {!readOnly && phase === 'playing' ? (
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
              {drawPreview
                ? drawPreview.bothLeave
                  ? ` — ${drawPreview.lessPlayed.name} próximo / ${drawPreview.other.name} fim`
                  : ` — ${drawPreview.lessPlayed.name} vira próximo`
                : ''}
            </button>
            {drawHint ? <p className="hint">{drawHint}</p> : null}
          </div>
        ) : null}
      </div>

      <div className="queue-block">
        <div className="panel-head compact">
          <h3>Fila</h3>
          <p>
            O 1º da fila é o próximo. No empate, quem jogou menos entra na frente; quem já
            tinha ganhado e empatou vai pro fim.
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
