import { useState } from 'react'
import type { Match, Player, Team } from '../types'
import { TeamBoard } from './TeamBoard'
import { MatchTimer } from './MatchTimer'
import { unlockAudio } from '../lib/whistle'

type Props = {
  match: Match
  queue: Team[]
  players: Player[]
  phase: 'ready' | 'playing'
  roundId: string | null
  matchDurationMinutes: number
  readOnly?: boolean
  onDurationChange: (minutes: number) => void
  onStart: () => void
  onWinner: (side: 'A' | 'B') => void
  onDraw: (nextFirst: 'A' | 'B') => void
  onRedraw: () => void
}

export function MatchArena({
  match,
  queue,
  players,
  phase,
  roundId,
  matchDurationMinutes,
  readOnly = false,
  onDurationChange,
  onStart,
  onWinner,
  onDraw,
  onRedraw,
}: Props) {
  const [pickingNext, setPickingNext] = useState(false)

  return (
    <section className="arena" aria-labelledby="arena-title">
      <div className="panel-head">
        <h2 id="arena-title">{phase === 'playing' ? 'Em campo' : 'Times sorteados'}</h2>
        <p>
          {readOnly
            ? 'Atualiza em tempo real com o organizador.'
            : phase === 'playing'
              ? 'No empate, os dois saem e você escolhe quem fica como próximo na fila.'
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

        {!readOnly && phase === 'playing' && !pickingNext ? (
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
            <button
              type="button"
              className="btn btn-draw"
              onClick={() => setPickingNext(true)}
            >
              Empate
            </button>
            <p className="hint">Empate: os dois saem — depois você escolhe o próximo da fila.</p>
          </div>
        ) : null}

        {!readOnly && phase === 'playing' && pickingNext ? (
          <div className="result-actions draw-pick">
            <div className="panel-head compact">
              <h3>Empate — quem é o próximo?</h3>
              <p>
                Escolhe qual time fica em 1º na fila. O outro vai pro fim. Se o time de
                fora estiver incompleto, os de fora ficam na frente e completam com esse
                time na ordem da lista.
              </p>
            </div>
            <div className="winner-actions">
              <button
                type="button"
                className="btn btn-win btn-win-a"
                onClick={() => {
                  setPickingNext(false)
                  onDraw('A')
                }}
              >
                {match.sideA.name} próximo
              </button>
              <button
                type="button"
                className="btn btn-win btn-win-b"
                onClick={() => {
                  setPickingNext(false)
                  onDraw('B')
                }}
              >
                {match.sideB.name} próximo
              </button>
            </div>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setPickingNext(false)}
            >
              Voltar
            </button>
          </div>
        ) : null}
      </div>

      <div className="queue-block">
        <div className="panel-head compact">
          <h3>Fila</h3>
          <p>
            O 1º da fila é o próximo a subir. Time incompleto de fora + quem foi pra frente
            (nessa ordem) formam o próximo time.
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
